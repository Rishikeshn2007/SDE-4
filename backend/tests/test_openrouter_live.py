"""Exercise the production text and screenshot paths without remote inference."""

from unittest.mock import patch

import httpx
import pytest

from app.live import llm, screen


def test_text_and_screen_requests(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    response = httpx.Response(200, json={"choices": [{"message": {"content": " OK "}}]})
    with patch.object(httpx, "post", return_value=response) as post:
        messages = [{"role": "user", "content": "hello"}]
        assert llm.chat(messages) == "OK"
        assert post.call_args.kwargs["json"]["messages"] == messages
        assert screen._vlm("Describe", b"png", json_mode=True) == "OK"
    args, kwargs = post.call_args
    assert args == ("https://openrouter.ai/api/v1/chat/completions",)
    assert kwargs["headers"]["Authorization"] == "Bearer test-key"
    payload = kwargs["json"]
    assert payload["model"] == screen.VLM
    assert payload["response_format"] == {"type": "json_object"}
    assert payload["messages"][0]["content"] == [
        {"type": "text", "text": "Describe"},
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,cG5n"}},
    ]


def test_missing_key(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with (
        patch.object(httpx, "post") as post,
        pytest.raises(llm.LLMError, match="API_KEY"),
    ):
        llm.chat([])
    post.assert_not_called()


@pytest.mark.parametrize("limit,remaining", [(5, 2), (0, 0), (None, None)])
def test_key_usage_only_returns_meter_fields(monkeypatch, limit, remaining):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    data = {"label": "secret-label", "usage": 15, "limit": limit, "limit_remaining": remaining,
            "free_model_daily_requests": {"used": 3, "limit": 50, "remaining": 47}}
    with patch.object(httpx, "get", return_value=httpx.Response(200, json={"data": data})) as get:
        assert llm.key_usage() == {"status": "ok", "usage": 15, "limit": limit, "remaining": remaining,
                                   "free_requests": {"used": 3, "limit": 50}}
    assert get.call_args.kwargs["headers"] == {"Authorization": "Bearer test-key"}


@pytest.mark.parametrize("status,expected", [(401, "invalid_key"), (402, "credit_error"), (429, "rate_limited")])
def test_key_usage_errors(monkeypatch, status, expected):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    with patch.object(httpx, "get", return_value=httpx.Response(status)):
        assert llm.key_usage() == {"status": expected}


@pytest.mark.parametrize("status,body", [(402, {}), (429, {}), (200, {"error": {}})])
def test_provider_failures(monkeypatch, status, body):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    with patch.object(httpx, "post", return_value=httpx.Response(status, json=body)):
        with pytest.raises(llm.LLMError, match="OpenRouter"):
            llm.chat([])
