import sqlite3
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace

import pytest

from app.live import brain, screen, windows_queries


def test_completed_downloads_use_local_calendar_day(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    path = tmp_path / "Microsoft/Edge/User Data/Default/History"
    path.parent.mkdir(parents=True)
    day = date(2025, 4, 3)
    midnight = datetime.combine(day, time.min)

    def stamp(dt):
        return int((dt.timestamp() + 11644473600) * 1_000_000)

    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE downloads (state, end_time, target_path)")
        db.executemany(
            "INSERT INTO downloads VALUES (?,?,?)",
            [
                (0, stamp(midnight), "unfinished"),
                (1, stamp(midnight), "report.pdf"),
                (1, stamp(midnight + timedelta(days=1)), "too-late"),
                (1, stamp(midnight) - 1, "too-early"),
            ],
        )
    result = windows_queries.downloads_on(day)
    assert "report.pdf (Edge)" in result
    assert all(name not in result for name in ("unfinished", "too-late", "too-early"))


@pytest.fixture
def assistant(monkeypatch):
    monkeypatch.setattr(brain, "IS_WIN", True)
    instance = brain.Brain()
    instance._sid, instance._tid = "session", "turn"
    return instance


def test_query_examples_skip_vision(assistant, monkeypatch):
    monkeypatch.setattr(windows_queries, "downloads_on", lambda day: day.isoformat())
    monkeypatch.setattr(
        windows_queries, "highest_memory_process", lambda: "editor (PID 42)"
    )
    assert (
        assistant._route("What files did I download yesterday?", None, []).answer
        == (date.today() - timedelta(days=1)).isoformat()
    )
    assert (
        assistant._route(
            "Which process is using the most RAM on my system?", None, []
        ).answer
        == "editor (PID 42)"
    )


def test_file_write_uses_reviewed_powershell_without_capture(assistant, monkeypatch):
    request = r"Write hello to C:\work\sample.txt"

    def plan(goal, *, image):
        assert goal == request and image is None
        return SimpleNamespace(
            blocked=False,
            done=False,
            needs_root=False,
            explanation="Write hello.",
            command="example command",
        )

    monkeypatch.setattr(screen, "plan", plan)
    monkeypatch.setattr(screen, "capture", lambda: pytest.fail("Unexpected capture"))
    monkeypatch.setattr(screen, "run", lambda *_: pytest.fail("Ran without approval"))
    reply = assistant._route(request, None, [])
    assert reply.requires_confirmation
    assert "example command" in reply.answer
    assert assistant._route("no", None, []).kind == "answer"


def test_targeted_ram_questions(assistant, monkeypatch):
    mib = 2**20
    rows = [(120 * mib, 3, "chrome.exe"), (80 * mib, 4, "Code.exe"),
            (75 * mib, 5, "CODE.EXE"), (40 * mib, 6, "CodeHelper.exe")]
    monkeypatch.setattr(windows_queries, "_working_sets", lambda: iter(rows))
    top = assistant._route(
        "Can you find the process which is consuming most amount of RAM on my system?", None, []
    )
    assert "chrome.exe (PID 3)" in top.answer and "120.0 MiB" in top.answer
    for question in (
        "What is how much RAM is consumed by Visual Studio Code on my system?",
        "How much memory is VS Code using?",
        "What is the RAM usage of code.exe?",
    ):
        result = assistant._route(question, None, [])
        assert "155.0 MiB across 2 processes" in result.answer
        assert "Visual Studio Code" in result.spoken_text
        assert result.source_ids == ["system_stats"]
    missing = assistant._route("How much RAM does Firefox use?", None, [])
    assert "couldn't find" in missing.answer


@pytest.mark.parametrize(("browser", "exe", "vendor", "product"), [
    ("Chrome", "chrome.exe", "Google", "Chrome"),
    ("Edge", "msedge.exe", "Microsoft", "Edge"),
])
def test_search_in_named_browser(assistant, monkeypatch, tmp_path, browser, exe, vendor, product):
    binary = tmp_path / vendor / product / "Application" / exe
    binary.parent.mkdir(parents=True)
    binary.touch()
    monkeypatch.setenv("ProgramFiles", str(tmp_path))
    monkeypatch.delenv("ALEXA_BROWSER", raising=False)
    calls = []
    monkeypatch.setattr(brain.subprocess, "Popen", calls.append)
    result = assistant._route(f"Open {browser} and search for cat images.", None, [])
    assert calls == [[str(binary), "https://www.google.com/search?q=cat+images&udm=2"]]
    assert result.kind == "answer" and browser in result.spoken_text
    assert assistant.last_app["session"] == browser.lower()


def test_named_browser_unavailable(assistant, monkeypatch):
    monkeypatch.setattr(brain, "browser_binary", lambda name: None)
    result = assistant._route("Open Microsoft Edge and search for C++ examples.", None, [])
    assert result.error_code == "BROWSER_UNAVAILABLE"


@pytest.mark.parametrize("extension", [True, False])
def test_youtube_compound_routes_to_search_results(assistant, monkeypatch, extension):
    urls = []
    monkeypatch.setattr(assistant, "_use_ext", lambda: extension)
    monkeypatch.setattr(assistant, "_classify", lambda *_: pytest.fail("Unexpected classifier call"))
    if extension:
        monkeypatch.setattr(assistant, "_nav", urls.append)
    else:
        monkeypatch.setattr(screen, "open_url", urls.append)
    result = assistant._route("Open YouTube and search for Mr. Beast.", None, [])
    assert result.kind == "answer"
    assert urls == ["https://www.youtube.com/results?search_query=Mr.+Beast"]


def test_compound_search_on_arbitrary_site_keeps_target(assistant, monkeypatch):
    calls = []
    monkeypatch.setattr(assistant, "_use_ext", lambda: False)
    monkeypatch.setattr(screen, "open_url", calls.append)
    monkeypatch.setattr(screen, "wait_until_settled", lambda: None)
    monkeypatch.setattr(assistant, "_computer", calls.append)
    assistant._route("Launch example.org, then search for cats and dogs", None, [])
    assert calls == ["https://example.org", "search for cats and dogs in example.org"]
