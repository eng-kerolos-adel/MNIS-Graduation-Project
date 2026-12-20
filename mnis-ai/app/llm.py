"""Client for the locally hosted open model.

Two wire formats are supported so the model can live anywhere we control:
* "ollama"  – an Ollama server (development on a laptop GPU, or a container).
* "openai"  – any OpenAI-compatible server we host ourselves (llama.cpp server, vLLM).
No external AI API is ever called. When the model is off, unreachable or slow,
callers fall back to the rules-based text, so the service never depends on it.
"""

from __future__ import annotations

import logging
import time

import httpx

from .config import settings

log = logging.getLogger("mnis-ai.llm")

_status_cache: tuple[float, dict] | None = None


async def status() -> dict:
    """Whether the model is reachable (cached for 30 seconds)."""
    global _status_cache
    if _status_cache and time.monotonic() - _status_cache[0] < 30:
        return _status_cache[1]
    info = {"provider": settings.llm_provider, "model": settings.llm_model, "available": False}
    if settings.llm_provider != "off":
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                if settings.llm_provider == "ollama":
                    res = await client.get(f"{settings.llm_url}/api/tags")
                    names = [m.get("name", "") for m in res.json().get("models", [])]
                    wanted = settings.llm_model if ":" in settings.llm_model else f"{settings.llm_model}:latest"
                    info["available"] = res.status_code == 200 and wanted in names
                    if res.status_code == 200 and not info["available"]:
                        info["reason"] = "model-not-pulled"
                else:
                    res = await client.get(f"{settings.llm_url}/v1/models")
                    info["available"] = res.status_code == 200
        except Exception as exc:  # noqa: BLE001 - any failure just means "not available"
            info["reason"] = type(exc).__name__
    _status_cache = (time.monotonic(), info)
    return info


async def chat(system: str, user: str, max_tokens: int = 700, temperature: float = 0.2) -> str | None:
    """Returns the model's answer, or None when it is off or fails."""
    if settings.llm_provider == "off":
        return None
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    try:
        async with httpx.AsyncClient(timeout=settings.llm_timeout) as client:
            if settings.llm_provider == "ollama":
                body: dict = {
                    "model": settings.llm_model,
                    "messages": messages,
                    "stream": False,
                    "options": {"temperature": temperature, "num_predict": max_tokens, "num_ctx": 4096},
                }
                if settings.llm_disable_thinking:
                    body["think"] = False
                res = await client.post(f"{settings.llm_url}/api/chat", json=body)
                res.raise_for_status()
                text = res.json().get("message", {}).get("content", "")
            else:
                res = await client.post(
                    f"{settings.llm_url}/v1/chat/completions",
                    json={"model": settings.llm_model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens},
                )
                res.raise_for_status()
                text = res.json()["choices"][0]["message"]["content"]
    except Exception as exc:  # noqa: BLE001
        log.warning("LLM call failed: %s", type(exc).__name__)
        return None
    text = _strip_thinking(text or "").strip()
    return text or None


def _strip_thinking(text: str) -> str:
    # Reasoning models may wrap their scratchpad in <think>...</think>; never show it.
    while "<think>" in text and "</think>" in text:
        start, end = text.index("<think>"), text.index("</think>") + len("</think>")
        text = text[:start] + text[end:]
    return text
