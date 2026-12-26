"""Multi-LLM adapter with automatic fallback chain: Gemini -> Groq -> OpenRouter.

Uses clean async httpx calls so every provider shares identical tool-calling
semantics, strict timeouts, automatic failover on 429/5xx/missing key, and
unified latency + token cost telemetry.
"""

from __future__ import annotations

import asyncio
import json
import random
import time
from dataclasses import dataclass, field
from typing import Any
from uuid import uuid4

import httpx
import structlog

from app.config import Settings

log = structlog.get_logger(__name__)

_TRANSIENT_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
_MAX_PROVIDER_RETRIES = 2
_BASE_RETRY_DELAY_S = 0.35

# Module-level shared client keeps HTTP/2/keep-alive pools warm across tool rounds
_shared_client: httpx.AsyncClient | None = None


def _get_shared_client() -> httpx.AsyncClient:
    global _shared_client
    if _shared_client is None or _shared_client.is_closed:
        _shared_client = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=8.0),
            limits=httpx.Limits(max_keepalive_connections=16, max_connections=32),
        )
    return _shared_client


async def close_llm_client() -> None:
    """Close the shared LLM HTTP client cleanly on shutdown."""
    global _shared_client
    if _shared_client is not None and not _shared_client.is_closed:
        await _shared_client.aclose()
    _shared_client = None


class _TransientProviderError(RuntimeError):
    """Retryable upstream error (429/5xx/timeout/network blip)."""


def _is_retryable_exception(exc: Exception) -> bool:
    if isinstance(exc, _TransientProviderError):
        return True
    if isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.RemoteProtocolError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in _TRANSIENT_STATUS_CODES
    return False

# Approximate per-1M token USD pricing for eval cost estimation
_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini": (0.15, 0.60),
    "groq": (0.59, 0.79),
    "openrouter": (0.15, 0.60),
}


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]
    thought_signature: str | None = None


@dataclass
class LLMResponse:
    provider: str
    model: str
    text: str
    tool_calls: list[ToolCall] = field(default_factory=list)
    latency_ms: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_cost_usd: float = 0.0


def _estimate_cost(provider: str, prompt_toks: int, comp_toks: int) -> float:
    p_rate, c_rate = _PRICING_PER_1M.get(provider, (0.20, 0.60))
    return round((prompt_toks * p_rate + comp_toks * c_rate) / 1_000_000, 6)


def _to_openai_tools(tool_schemas: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "type": "function",
            "function": {
                "name": t["name"],
                "description": t["description"],
                "parameters": t["parameters"],
            },
        }
        for t in tool_schemas
    ]


def _to_gemini_tools(tool_schemas: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "functionDeclarations": [
                {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": t["parameters"],
                }
                for t in tool_schemas
            ]
        }
    ]


async def _call_gemini(
    client: httpx.AsyncClient,
    *,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: list[dict[str, Any]],
    tool_schemas: list[dict[str, Any]],
) -> LLMResponse:
    contents: list[dict[str, Any]] = []
    for msg in messages:
        role = msg["role"]
        if role == "user":
            contents.append({"role": "user", "parts": [{"text": msg.get("content", "")}]})
        elif role == "assistant":
            parts: list[dict[str, Any]] = []
            if msg.get("content"):
                parts.append({"text": msg["content"]})
            for tc in msg.get("tool_calls", []):
                fc_part: dict[str, Any] = {
                    "functionCall": {
                        "name": tc["name"],
                        "args": tc["arguments"],
                    }
                }
                if tc.get("thought_signature"):
                    fc_part["thoughtSignature"] = tc["thought_signature"]
                parts.append(fc_part)
            if parts:
                contents.append({"role": "model", "parts": parts})
        elif role == "tool":
            try:
                parsed = json.loads(msg["content"])
                if not isinstance(parsed, dict):
                    parsed = {"result": parsed}
            except Exception:
                parsed = {"result": msg["content"]}
            contents.append(
                {
                    "role": "user",
                    "parts": [
                        {
                            "functionResponse": {
                                "name": msg["name"],
                                "response": parsed,
                            }
                        }
                    ],
                }
            )

    payload: dict[str, Any] = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "tools": _to_gemini_tools(tool_schemas),
        "generationConfig": {"temperature": 0.2},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {
        "x-goog-api-key": api_key,
        "Content-Type": "application/json",
    }
    t0 = time.perf_counter()
    resp = await client.post(url, json=payload, headers=headers)
    if not resp.is_success:
        # Surface clean API error without leaking any API key
        try:
            err_msg = resp.json().get("error", {}).get("message", f"HTTP {resp.status_code}")
        except Exception:
            err_msg = f"HTTP {resp.status_code}"
        error_text = f"Gemini {model} error ({resp.status_code}): {err_msg}"
        if resp.status_code in _TRANSIENT_STATUS_CODES:
            raise _TransientProviderError(error_text)
        raise RuntimeError(error_text)
    data = resp.json()
    latency = int((time.perf_counter() - t0) * 1000)

    candidates = data.get("candidates") or []
    parts = (candidates[0].get("content", {}).get("parts") or []) if candidates else []
    text_chunks: list[str] = []
    tool_calls: list[ToolCall] = []

    for idx, part in enumerate(parts):
        if "text" in part and part["text"]:
            text_chunks.append(part["text"])
        if "functionCall" in part:
            fc = part["functionCall"]
            tool_calls.append(
                ToolCall(
                    id=f"gem_{uuid4().hex[:8]}_{fc['name']}",
                    name=fc["name"],
                    arguments=fc.get("args") or {},
                    thought_signature=part.get("thoughtSignature"),
                )
            )

    usage = data.get("usageMetadata") or {}
    p_toks = int(usage.get("promptTokenCount", 0))
    c_toks = int(usage.get("candidatesTokenCount", 0))
    return LLMResponse(
        provider="gemini",
        model=model,
        text="\n".join(text_chunks).strip(),
        tool_calls=tool_calls,
        latency_ms=latency,
        prompt_tokens=p_toks,
        completion_tokens=c_toks,
        estimated_cost_usd=_estimate_cost("gemini", p_toks, c_toks),
    )


async def _call_openai_compat(
    client: httpx.AsyncClient,
    *,
    provider: str,
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: list[dict[str, Any]],
    tool_schemas: list[dict[str, Any]],
) -> LLMResponse:
    oai_messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
    for msg in messages:
        role = msg["role"]
        if role == "user":
            oai_messages.append({"role": "user", "content": msg.get("content", "")})
        elif role == "assistant":
            entry: dict[str, Any] = {"role": "assistant", "content": msg.get("content") or ""}
            if msg.get("tool_calls"):
                entry["tool_calls"] = [
                    {
                        "id": tc["id"],
                        "type": "function",
                        "function": {
                            "name": tc["name"],
                            "arguments": json.dumps(tc["arguments"]),
                        },
                    }
                    for tc in msg["tool_calls"]
                ]
            oai_messages.append(entry)
        elif role == "tool":
            oai_messages.append(
                {
                    "role": "tool",
                    "tool_call_id": msg["tool_call_id"],
                    "name": msg["name"],
                    "content": msg["content"],
                }
            )

    payload: dict[str, Any] = {
        "model": model,
        "messages": oai_messages,
        "tools": _to_openai_tools(tool_schemas),
        "tool_choice": "auto",
        "temperature": 0.2,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    t0 = time.perf_counter()
    resp = await client.post(f"{base_url.rstrip('/')}/chat/completions", json=payload, headers=headers)
    resp.raise_for_status()
    data = resp.json()
    latency = int((time.perf_counter() - t0) * 1000)

    choice = (data.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    text = (message.get("content") or "").strip()
    tool_calls: list[ToolCall] = []

    for tc in message.get("tool_calls") or []:
        fn = tc.get("function") or {}
        raw_args = fn.get("arguments") or "{}"
        try:
            args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
        except Exception:
            args = {}
        tool_calls.append(
            ToolCall(id=tc.get("id", f"tc_{len(tool_calls)}"), name=fn.get("name", ""), arguments=args)
        )

    usage = data.get("usage") or {}
    p_toks = int(usage.get("prompt_tokens", 0))
    c_toks = int(usage.get("completion_tokens", 0))
    return LLMResponse(
        provider=provider,
        model=model,
        text=text,
        tool_calls=tool_calls,
        latency_ms=latency,
        prompt_tokens=p_toks,
        completion_tokens=c_toks,
        estimated_cost_usd=_estimate_cost(provider, p_toks, c_toks),
    )


def configured_providers(settings: Settings) -> list[str]:
    available: list[str] = []
    for p in settings.provider_order:
        if p == "gemini" and settings.gemini_api_key:
            available.append("gemini")
        elif p == "groq" and settings.groq_api_key:
            available.append("groq")
        elif p == "openrouter" and settings.openrouter_api_key:
            available.append("openrouter")
    return available


async def generate_with_fallback(
    *,
    settings: Settings,
    system_prompt: str,
    messages: list[dict[str, Any]],
    tool_schemas: list[dict[str, Any]],
) -> LLMResponse:
    """Invoke LLM using configured fallback chain: Gemini -> Groq -> OpenRouter."""
    providers = configured_providers(settings)
    if not providers:
        raise RuntimeError(
            "No LLM API key configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in .env."
        )

    errors: list[str] = []
    client = _get_shared_client()
    for provider in providers:
        for attempt in range(_MAX_PROVIDER_RETRIES + 1):
            try:
                if provider == "gemini":
                    return await _call_gemini(
                        client,
                        api_key=settings.gemini_api_key,
                        model=settings.gemini_model,
                        system_prompt=system_prompt,
                        messages=messages,
                        tool_schemas=tool_schemas,
                    )
                if provider == "groq":
                    return await _call_openai_compat(
                        client,
                        provider="groq",
                        base_url="https://api.groq.com/openai/v1",
                        api_key=settings.groq_api_key,
                        model=settings.groq_model,
                        system_prompt=system_prompt,
                        messages=messages,
                        tool_schemas=tool_schemas,
                    )
                if provider == "openrouter":
                    return await _call_openai_compat(
                        client,
                        provider="openrouter",
                        base_url=settings.openrouter_base_url,
                        api_key=settings.openrouter_api_key,
                        model=settings.openrouter_model,
                        system_prompt=system_prompt,
                        messages=messages,
                        tool_schemas=tool_schemas,
                    )
            except Exception as exc:
                err_detail = str(exc).strip() or type(exc).__name__
                can_retry = _is_retryable_exception(exc) and attempt < _MAX_PROVIDER_RETRIES
                if can_retry:
                    delay_s = _BASE_RETRY_DELAY_S * (2**attempt) + random.uniform(0.0, 0.15)
                    log.warning(
                        "llm_provider_retry",
                        provider=provider,
                        attempt=attempt + 1,
                        delay_s=round(delay_s, 2),
                        error=err_detail,
                    )
                    await asyncio.sleep(delay_s)
                    continue
                log.warning("llm_provider_failed", provider=provider, error=err_detail)
                errors.append(f"{provider}: {err_detail}")
                break

    raise RuntimeError(f"All LLM providers failed: {'; '.join(errors)}")

