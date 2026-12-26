"""FastAPI entrypoint for Cravely AI · Twiggy Genie.

Mounts:
- REST Commerce API + /api/eval/token + SSE streaming
- Authenticated Streamable HTTP MCP server at /mcp
- Background order lifecycle simulator task
"""

from __future__ import annotations

import asyncio
import contextlib
import time
from collections import defaultdict, deque
from collections.abc import AsyncGenerator

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agent.llm import close_llm_client
from app.api.routes import router
from app.config import get_settings
from app.core.errors import DomainError
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.mcp_server.server import build_mcp_asgi_app, mcp
from app.services.commerce import advance_active_orders

log = structlog.get_logger(__name__)


async def _order_simulator_loop(interval_seconds: int) -> None:
    while True:
        await asyncio.sleep(max(5, interval_seconds))
        try:
            factory = get_session_factory()
            async with factory() as session:
                advanced = await advance_active_orders(session)
                if advanced:
                    log.info("order_simulator_tick", advanced_count=len(advanced), events=advanced)
        except asyncio.CancelledError:
            break
        except Exception as exc:
            log.warning("order_simulator_error", error=str(exc))


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    settings = get_settings()
    settings.validate_production_config()
    engine = init_engine(settings.normalized_database_url)
    # In production, Alembic migrations are the sole schema lifecycle mechanism.
    # Auto create_all() is restricted to local development/test convenience only.
    if settings.environment != "production":
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    sim_task: asyncio.Task[None] | None = None
    if settings.simulator_enabled and settings.environment != "test":
        sim_task = asyncio.create_task(_order_simulator_loop(settings.simulator_interval_seconds))

    async with mcp.session_manager.run():
        log.info("startup_complete", app=settings.app_name, mcp_path="/mcp")
        try:
            yield
        finally:
            if sim_task is not None:
                sim_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await sim_task
            await close_llm_client()
            await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Production food commerce API, remote Streamable HTTP MCP server, and Genie AI ordering agent.",
        lifespan=lifespan,
        debug=(settings.environment == "development"),
        docs_url=None if settings.environment == "production" else "/docs",
        redoc_url=None if settings.environment == "production" else "/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Accept",
            "X-Simulator-Key",
            "X-Gemini-Api-Key",
            "X-Groq-Api-Key",
            "X-OpenRouter-Api-Key",
            "X-LLM-Provider-Order",
            "Mcp-Session-Id",
        ],
    )

    # Lightweight per-IP sliding-window rate limiter on token & auth creation endpoints
    _buckets: dict[str, deque[float]] = defaultdict(deque)

    @app.middleware("http")
    async def rate_limit_auth_and_eval(request: Request, call_next):
        if settings.environment != "test" and request.method == "POST":
            path = request.url.path
            limit = 0
            if path == "/api/eval/token":
                limit = settings.eval_rate_limit_per_min
            elif path in {"/api/v1/auth/login", "/api/v1/auth/signup"}:
                limit = settings.auth_rate_limit_per_min
            if limit > 0:
                ip = request.client.host if request.client else "unknown"
                key = f"{ip}:{path}"
                now = time.monotonic()
                q = _buckets[key]
                while q and now - q[0] > 60.0:
                    q.popleft()
                if len(q) >= limit:
                    return JSONResponse(
                        status_code=429,
                        content={
                            "error": "RATE_LIMITED",
                            "message": "Too many requests. Please wait a minute and try again.",
                            "details": {"limit_per_min": limit},
                        },
                    )
                q.append(now)
        return await call_next(request)

    @app.exception_handler(DomainError)
    async def domain_error_handler(_request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content=exc.to_dict())

    app.include_router(router)
    app.mount("/mcp", build_mcp_asgi_app())

    # Prevent Starlette 307 redirect on POST /mcp (without trailing slash) so
    # strict MCP clients & automated evaluators hit the handler directly.
    @app.middleware("http")
    async def normalize_mcp_path(request: Request, call_next):
        if request.scope.get("path") == "/mcp":
            request.scope["path"] = "/mcp/"
        return await call_next(request)

    return app


app = create_app()
