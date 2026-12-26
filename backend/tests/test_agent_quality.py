"""Regression tests for Genie agent quality, streaming speed, retries, and fast-paths."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio

from app.agent.genie import (
    _is_track_order_request,
    _is_view_cart_request,
    _stream_text_sse,
    stream_genie_turn,
)
from app.agent.llm import LLMResponse, _TransientProviderError, generate_with_fallback
from app.config import Settings
from app.db.seed import seed_database
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.services.auth import signup_user


def _parse_sse(raw_frames: list[str]) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for frame in raw_frames:
        event_name = ""
        data_line = ""
        for line in frame.strip().splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data_line = line[5:].strip()
        if event_name and data_line:
            events.append((event_name, json.loads(data_line)))
    return events


@pytest.mark.asyncio
async def test_stream_text_sse_word_chunks_preserve_exact_text() -> None:
    sample = "Your order #8C1D06 from Tiffin Express 76 (₹329) is placed and arriving in 36 mins!"
    raw = [frame async for frame in _stream_text_sse(sample, words_per_chunk=3, delay_s=0.0)]
    events = _parse_sse(raw)
    reconstructed = "".join(data["delta"] for name, data in events if name == "text")
    assert reconstructed == sample
    # Word-boundary chunking must emit far fewer frames than 2-char chunking
    assert len(events) < len(sample) // 4


def test_fast_path_intent_matchers() -> None:
    assert _is_view_cart_request("view cart")
    assert _is_view_cart_request("show my cart please!")
    assert _is_view_cart_request("What's in my cart?")
    assert not _is_view_cart_request("add paneer dosa to my cart and show it")
    assert not _is_view_cart_request("clear my cart")

    assert _is_track_order_request("track my order")
    assert _is_track_order_request("where is my food?")
    assert _is_track_order_request("order status")
    assert not _is_track_order_request("cancel my order")
    assert not _is_track_order_request("place an order for biryani")


@pytest_asyncio.fixture
async def db_session(tmp_path: Path):
    db_file = tmp_path / "agent_quality.db"
    engine = init_engine(f"sqlite+aiosqlite:///{db_file}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = get_session_factory()
    async with factory() as session:
        await seed_database(session)
        yield session

    await dispose_engine()


@pytest.mark.asyncio
async def test_deterministic_view_cart_and_track_order_fast_paths(db_session) -> None:
    user, _raw_token = await signup_user(
        db_session,
        email="agent-quality@example.com",
        password="StrongPassword123!",
        name="Agent Tester",
        city="Bengaluru",
        diet="veg",
        allergens=[],
        default_budget_inr=500,
    )

    cart_frames = [
        f
        async for f in stream_genie_turn(
            db_session, user=user, user_message="what's in my cart?"
        )
    ]
    cart_events = _parse_sse(cart_frames)
    assert any(n == "tool_start" and d["name"] == "view_cart" for n, d in cart_events)
    assert any(n == "tool_result" and d["name"] == "view_cart" for n, d in cart_events)
    assert any(n == "cart_updated" for n, _ in cart_events)
    done_cart = next(d for n, d in cart_events if n == "done")
    assert done_cart["provider"] == "deterministic/view_cart"
    assert done_cart["tool_calls_count"] == 1

    track_frames = [
        f
        async for f in stream_genie_turn(
            db_session, user=user, user_message="track my order"
        )
    ]
    track_events = _parse_sse(track_frames)
    assert any(n == "tool_start" and d["name"] == "track_order" for n, d in track_events)
    assert any(n == "tool_result" and d["name"] == "track_order" for n, d in track_events)
    done_track = next(d for n, d in track_events if n == "done")
    assert done_track["provider"] == "deterministic/track_order"
    assert done_track["tool_calls_count"] == 1


@pytest.mark.asyncio
async def test_llm_retries_transient_error_and_succeeds() -> None:
    settings = Settings(
        gemini_api_key="test-key",
        groq_api_key="",
        openrouter_api_key="",
    )
    ok_resp = LLMResponse(provider="gemini", model="gemini-test", text="Hello!", latency_ms=12)
    mock_call = AsyncMock(side_effect=[_TransientProviderError("503 busy"), ok_resp])

    with (
        patch("app.agent.llm._call_gemini", mock_call),
        patch("app.agent.llm.asyncio.sleep", AsyncMock()),
    ):
        resp = await generate_with_fallback(
            settings=settings,
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            tool_schemas=[],
        )

    assert resp.text == "Hello!"
    assert resp.provider == "gemini"
    assert mock_call.call_count == 2


@pytest.mark.asyncio
async def test_llm_fails_over_on_non_retryable_error_without_wasting_retries() -> None:
    settings = Settings(
        gemini_api_key="test-gem-key",
        groq_api_key="test-groq-key",
        openrouter_api_key="",
    )
    mock_gem = AsyncMock(side_effect=RuntimeError("Gemini error (400): bad request"))
    mock_groq = AsyncMock(
        return_value=LLMResponse(provider="groq", model="llama-test", text="From Groq", latency_ms=20)
    )

    with (
        patch("app.agent.llm._call_gemini", mock_gem),
        patch("app.agent.llm._call_openai_compat", mock_groq),
        patch("app.agent.llm.asyncio.sleep", AsyncMock()),
    ):
        resp = await generate_with_fallback(
            settings=settings,
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            tool_schemas=[],
        )

    assert resp.provider == "groq"
    assert resp.text == "From Groq"
    # Non-retryable 400 must fail over immediately (1 attempt, not 3)
    assert mock_gem.call_count == 1
    assert mock_groq.call_count == 1
