"""Desktop turn contracts across the session API and hosted vision adapter."""

import httpx
import pytest
from fastapi.testclient import TestClient

from app.live import llm, screen, speech
from app.main import app


def test_desktop_screen_turn_and_event(monkeypatch):
    monkeypatch.setenv("ALEXA_LIVE", "1")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test")
    monkeypatch.setattr(screen, "capture", lambda: b"fixture")
    monkeypatch.setattr(screen, "front_window_fact", lambda: "")
    monkeypatch.setattr(speech, "speak", lambda *_: pytest.fail("duplicate playback"))
    requests = []

    def completion(url, *, json, **kwargs):
        requests.append(json)
        text = '{"intent": "screen_question"}' if len(requests) == 1 else "A calendar."
        return httpx.Response(200, json={"choices": [{"message": {"content": text}}]})

    monkeypatch.setattr(llm.httpx, "post", completion)
    with TestClient(app) as client:
        sid = client.post("/api/sessions", json={"initial_state": "active"}).json()[
            "session_id"
        ]
        path = f"/api/sessions/{sid}"
        reply = client.post(
            path + "/turns",
            headers={"X-Correlation-ID": "desktop-test"},
            json={"text": "Describe what is on my screen.", "speak_reply": False},
        )
        assert reply.status_code == 201
        assert reply.json()["answer"] == "A calendar."
        assert reply.json()["source_ids"] == ["screen:vlm"]
        assert requests[-1]["messages"][0]["content"][1]["type"] == "image_url"
        events = client.get(path + "/events").json()["events"]
        assert events[-1]["correlation_id"] == "desktop-test"
        assert events[-1]["payload"]["turn_id"] == reply.json()["turn_id"]
