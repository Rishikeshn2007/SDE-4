from types import SimpleNamespace

from app.agent import system_tools
from app.live import brain, desktop_win, screen


def test_live_ram_question_uses_measurements(monkeypatch):
    instance = brain.Brain()
    instance._sid, instance._tid = "session", "turn"
    gib = system_tools.GIB
    sample = system_tools.SystemSnapshot(
        16 * gib,
        6 * gib,
        2.0,
        (
            system_tools.ProcessUsage("editor", gib),
            system_tools.ProcessUsage("editor", gib),
        ),
    )
    monkeypatch.setattr(
        system_tools.PsutilSystemStatsProvider, "snapshot", lambda self: sample
    )

    def unexpected_model_call(*args):
        raise AssertionError("A machine usage question should use the system snapshot")

    monkeypatch.setattr(instance, "_classify", unexpected_model_call)
    result = instance._route("How much RAM am I using?", None, [])
    assert "6.00 GiB in use (37.5%)" in result.answer
    assert "10.00 GiB available" in result.spoken_text
    assert "editor 2.00 GiB" in result.answer


def test_open_exact_explorer_folder(monkeypatch):
    instance = brain.Brain()
    instance._sid, instance._tid = "session", "turn"
    opened = []
    path = r"C:\work\Neural networks"
    monkeypatch.setattr(brain, "IS_WIN", True)
    monkeypatch.setattr(
        desktop_win,
        "visible_folder_paths",
        lambda name: [path] if name == "Neural networks" else [],
    )
    monkeypatch.setattr(brain.os, "startfile", opened.append, raising=False)
    result = instance._route("Open the folder called Neural networks", None, [])
    assert opened == [path]
    assert path in result.answer


def test_double_click_rechecks_target_and_stops_before_repeating(monkeypatch):
    ops = []
    desk = SimpleNamespace(
        sw=1920,
        sh=1080,
        shot=lambda *_: (b"image", 1280, 720),
        close=lambda: None,
        cmd=lambda **cmd: ops.append(cmd) or {"ok": True},
    )
    monkeypatch.setattr(screen, "Desktop", lambda: desk)
    monkeypatch.setattr(screen, "COORDS", "pixel")
    monkeypatch.setattr(screen, "GROUND", False)
    monkeypatch.setattr(screen, "front_window_fact", lambda: "")
    monkeypatch.setattr(screen, "_crawl", lambda *args, **kwargs: None)
    monkeypatch.setattr(screen, "_t_pause", lambda *_: None)
    monkeypatch.setattr(screen, "ground", lambda *_: (640, 360))
    monkeypatch.setattr(
        screen,
        "_vlm",
        lambda *a, **kw: (
            '{"action":"double_click","target":"Neural networks","x":640,"y":410}'
        ),
    )
    message, _, _ = screen.computer_task("open the folder")
    assert ops == [
        {"op": "click", "x": 960, "y": 540, "button": "left", "double": True}
    ]
    assert "stopped" in message.lower()
