"""OpenRouter client for live chat, routing and screenshot understanding."""

from __future__ import annotations

import os
from math import isfinite

import httpx

CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
MODEL = os.getenv("OPENROUTER_MODEL") or "openrouter/free"


class LLMError(RuntimeError):
    pass


def key_usage() -> dict:
    key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not key:
        return {"status": "missing_key"}
    try:
        response = httpx.get(
            "https://openrouter.ai/api/v1/key", headers={"Authorization": f"Bearer {key}"},
            timeout=6, follow_redirects=False,
        )
        if not response.is_success:
            return {"status": {401: "invalid_key", 402: "credit_error", 429: "rate_limited"}
                    .get(response.status_code, "unavailable")}
        data = response.json()["data"]
        usage, limit, remaining = data["usage"], data["limit"], data["limit_remaining"]
        def number(value):
            return type(value) in (int, float) and isfinite(value)
        if not number(usage) or (limit is not None and not (
            number(limit) and limit >= 0 and number(remaining)
        )):
            return {"status": "unavailable"}
        daily = data.get("free_model_daily_requests")
        requests = None
        if isinstance(daily, dict) and all(type(daily.get(k)) is int and daily[k] >= 0 for k in ("used", "limit")):
            requests = {"used": daily["used"], "limit": daily["limit"]}
        return {"status": "ok", "usage": usage, "limit": limit,
                "remaining": remaining if limit is not None else None, "free_requests": requests}
    except (httpx.RequestError, ValueError, KeyError, TypeError, OverflowError):
        return {"status": "unavailable"}


def _to_openai(msg: dict) -> dict:
    images = msg.get("images") or []
    if not images:
        return {"role": msg["role"], "content": msg.get("content", "")}
    parts: list[dict] = [{"type": "text", "text": msg.get("content", "")}]
    for b64 in images:
        parts.append(
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}}
        )
    return {"role": msg["role"], "content": parts}


def chat(
    messages: list[dict],
    *,
    json_mode: bool = False,
    temperature: float = 0.3,
    max_tokens: int = 400,
    timeout: float = 120.0,
    model: str | None = None,
) -> str:
    key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not key:
        raise LLMError("Set OPENROUTER_API_KEY in the backend environment.")
    body: dict = {
        "model": model or MODEL,
        "messages": [_to_openai(m) for m in messages],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    if body["model"] == "openrouter/free":
        # Some routed models spend the desktop agent's short output budget on reasoning.
        body["reasoning"] = {"enabled": False}
        body["max_tokens"] = max(max_tokens, 1024)
    try:
        response = httpx.post(
            CHAT_URL,
            json=body,
            headers={"Authorization": f"Bearer {key}"},
            timeout=timeout,
            follow_redirects=False,
        )
    except httpx.RequestError as exc:
        raise LLMError(
            "Could not reach OpenRouter. Check the backend connection."
        ) from exc
    if not response.is_success:
        hints = {
            401: "Authentication failed. Check OPENROUTER_API_KEY in the backend environment.",
            402: f"OpenRouter declined the credit check for {body['model']}. Check your account balance and key budget.",
            429: "Rate limit reached. Try again later.",
        }
        hint = hints.get(response.status_code, "Check model availability and retry.")
        raise LLMError(f"OpenRouter returned HTTP {response.status_code}. {hint}")
    try:
        choice = response.json()["choices"][0]
        text = choice["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise LLMError("OpenRouter returned an invalid completion.") from exc
    if (
        choice.get("finish_reason") == "error"
        or not isinstance(text, str)
        or not text.strip()
    ):
        raise LLMError("OpenRouter did not return a usable reply.")
    return text.strip()
