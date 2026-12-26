# CODEBASE_AUDIT.md — Cravely AI Production Hardening Status

> **Updated:** 2026-12-26 · **Branch:** `main` · **Stack:** FastAPI + PostgreSQL (Neon) + SQLAlchemy 2.0 + Alembic + Official `mcp` SDK + React 19 + TypeScript + Vite

---

## 1. Resolved (Verified via Automated Tests & Live Checks)

| Item | Evidence |
|---|---|
| Unauthenticated `POST /api/v1/simulator/tick` | Requires `X-Simulator-Key` (admin) or Bearer token (scoped to caller's orders); anonymous returns `401` (`test_api_and_mcp.py`) |
| Unsafe default `SECRET_KEY` & missing prod validation | `Settings.validate_production_config()` fails fast in `production` (`test_guardrails_and_core.py`) |
| Wildcard CORS methods/headers | Explicit allow-lists in `backend/app/main.py` |
| Long-lived bearer token in SSE URL query string | Frontend uses authenticated `fetch()` SSE with `Authorization: Bearer` header; `?token=` disabled in `production` |
| `/health` config leakage | Returns minimal `{"status": "ok", "mcp_endpoint": "/mcp"}` only |
| Debug/Swagger exposure in production | `debug=(environment == "development")`, `docs_url`/`redoc_url` disabled when `environment == "production"` |
| Unknown/incomplete allergen metadata (`None`) | Blocked with `ALLERGEN_DATA_MISSING` for allergic users (`test_guardrails_and_core.py`) |
| Cross-user conversation lookup error code | Returns `404 NotFoundError` (`routes.py`) |
| Rate limiting on `/api/eval/token` & `/api/v1/auth/*` | Per-IP sliding-window middleware returning `429` |
| Automatic `create_all()` in production startup | Restricted to non-production; `backend/Dockerfile` runs `alembic upgrade head && python -m app.db.seed` |
| Alembic migrations + SQL `CHECK` constraints + `favourites` | `0001_initial_schema.py` verified `UPGRADE=0 DOWNGRADE=0`; `favourites` synced on live Neon |
| `/mcp` double-prefix `404` & `307` redirect | `streamable_http_path="/"` + path middleware verified with **official `mcp` Python SDK `streamablehttp_client`** (`protocol: 2025-11-25`, 10 tools, `search_restaurants`, `get_menu`, `add_to_cart` `DIET_VIOLATION`) |
| Server-side HITL confirmation guard on `place_order` | Blocks same-turn `preview_order` + `place_order` and requires explicit user confirmation word (`genie.py`) |
| Concurrent double-order, double-cancel & `StaleDataError` | Atomic CAS `UPDATE` + `409 CART_MODIFIED` (`test_edge_cases.py`) |
| Silent restaurant switch & duplicate-order loop | `replace_cart_if_different_restaurant` guarded; `LATEST ORDER` context + duplicate-order guard (`genie.py`) |
| Neon Postgres latency bottleneck | 45s SHA-256 token cache + 5-min `last_used_at` throttle + 120s city catalog & menu cache + bounded asyncpg pool (`GET /profile`: `1,199 ms → 37 ms`, `GET /restaurants`: `3,324 ms → 38 ms`) |
| `mypy` type errors (was 20 errors) | `uv run mypy app` → **`Success: no issues found in 26 source files`** |
| Manual food ordering, chat history & profile management | Extracted `BrandMark`, `LandingPage` (`/`), `utils/router.ts` (auth-guarded History API routes: `/`, `/login`, `/signup`, `/sandbox`, `/app/*`), `Sidebar`, `ChatHistoryView` (search/open/delete), `RestaurantsView` (`Home`, `Restaurants`, `Favourites`), `OrdersView`, `LiveOrderCard`, `McpTokenModal`, `ProfileView` (editable name, preferences & Argon2id password change) |
| Customer-facing `Step Sim` controls removed | Removed from `LiveOrderCard.tsx` and `OrdersView.tsx`; orders advance automatically via the backend simulator (`POST /api/v1/simulator/tick` stays available strictly for authorized testing/admin) |
| Deployment configuration blueprints | Added `docker-compose.prod.yml` + `deploy/Caddyfile` (Oracle Cloud Always Free VM), `render.yaml` (backend Docker Blueprint), and `frontend/vercel.json` (SPA rewrites + security headers) |
| Agent quality: streaming latency, transient retry & fast-paths | Word-boundary SSE chunking in `_stream_text_sse()`, shared pooled `httpx.AsyncClient` + exponential-backoff retries on `429`/`5xx`/timeouts in `llm.py`, deterministic `view_cart`/`track_order` fast-paths with real tool traces, `"unavailable"` provider telemetry fallback, and tighter prompt chaining (`test_agent_quality.py`, `31/31` pytest passing) |
| Group orders via shared link | Added `group_orders` + `group_order_items` (`0002_group_orders.py`), public `/group/:code` UI (`GroupOrderPage.tsx`), Live Cart share button, and host-only guardrail-enforced import-to-cart (`test_group_orders.py`, `34/34` pytest passing) |
| Voice ordering & weather suggestions | Added `useVoice.ts` (Web Speech API mic input & TTS playback) and `useWeather.ts` (no-key Open-Meteo city weather chips) in `frontend/src/hooks/` — zero new API keys, zero backend changes, graceful fallback when unsupported/offline (`npm run build` passed, `1,611` modules) |
| Documentation consolidation | All 12 docs organized neatly under `docs/`; `README.md` at repo root |

---

## 2. Partially Resolved

| Item | Status & Notes |
|---|---|
| `frontend/src/App.tsx` modularization | Extracted `Sidebar`, `LandingPage`, `ChatHistoryView`, `RestaurantsView`, `OrdersView`, `LiveOrderCard`, `McpTokenModal`, `ProfileView`, `ApiKeysModal`, `SimpleMarkdown`, `BrandMark`, and custom hooks `useAuth`, `useCart`, `useOrders`, `useChat`, `useVoice`, `useWeather` (`frontend/src/hooks/`). |
| **Playwright** E2E suite in CI | `@playwright/test` installed in `frontend/package.json` (`npm run test:e2e`), specs at `frontend/e2e/app.spec.ts`, and `e2e` job configured in `.github/workflows/ci.yml`. |
| `ruff` formatting & `B008` warnings | Functional issues cleared and `mypy` is `0` errors; cosmetic `E501` line-length & FastAPI `Depends()` `B008` remain non-blocking. |
| Eval telemetry `provider: "unknown"` on intent #1 | Fallback default changed to `"unavailable"` (instead of `"fallback"`), and deterministic fast-paths explicitly label `provider` (`deterministic/view_cart`, `deterministic/track_order`, etc.). |

---

## 3. Unresolved

| Item | Reason |
|---|---|
| Structured Pydantic `outputSchema` on FastMCP tool decorators | Tools return validated JSON payloads; adding strict MCP `outputSchema` annotations is optional for v2. |
| Live re-benchmark after agent latency optimizations | `evals/run_evals.py --limit 25` has not yet been re-run after word-boundary SSE chunking, pooled HTTP client, and transient retry changes (`31/31` unit/integration tests pass). |

---

## 4. Runtime Verification Status

1. **Backend (Render) — VERIFIED LIVE:** `https://cravely-ai-backend.onrender.com`
   - `GET /health` → `200 OK` (`{"status":"ok","mcp_endpoint":"/mcp"}`)
   - Official `mcp` Python SDK `streamablehttp_client` → `protocolVersion: 2025-11-25`, 10 tools discovered and invoked cleanly (after disabling loopback-only DNS-rebinding lock to fix `421 Misdirected Request`)
   - `uv run python -m evals.test_hidden_mcp --base-url https://cravely-ai-backend.onrender.com` → **`15 / 15 PASSED`**
2. **Frontend (Vercel) — LIVE & HTTP/CORS VERIFIED:** `https://cravely-aifrontend.vercel.app/`
   - `GET /` → `200 OK`
   - `GET /app/orders` → `200 OK` (SPA rewrite verified)
   - Render CORS preflight (`OPTIONS /api/eval/token` from `https://cravely-aifrontend.vercel.app`) → `200 OK` with exact `Access-Control-Allow-Origin` header
   - Interactive Chrome visual smoke test optional (Chrome remote debugging was not active during automated check).
