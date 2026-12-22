"""FastAPI entrypoint for Cravely AI · Twiggy Genie.

Mounts:
- REST Commerce API + /api/eval/token + SSE streaming
- Authenticated Streamable HTTP MCP server at /mcp
- Background order lifecycle simulator task
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncGenerator

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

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
    engine = init_engine(settings.normalized_database_url)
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
            await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Production food commerce API, remote Streamable HTTP MCP server, and Genie AI ordering agent.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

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
