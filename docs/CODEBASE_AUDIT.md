# CODEBASE_AUDIT.md — Cravely AI Production Hardening Status

> **Updated:** 2026-12-24 · **Branch:** `main` · **Stack:** FastAPI + PostgreSQL (Neon) + SQLAlchemy 2.0 + Alembic + Official `mcp` SDK + React 19 + TypeScript + Vite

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
| `mypy` type errors (was 20 errors) | `uv run mypy app` → **`Success: no issues found in 25 source files`** |
| Manual food ordering, chat history & profile management | Extracted `BrandMark`, `LandingPage` (`/`), `utils/router.ts` (auth-guarded History API routes: `/`, `/login`, `/signup`, `/sandbox`, `/app/*`), `Sidebar`, `ChatHistoryView` (search/open/delete), `RestaurantsView` (`Home`, `Restaurants`, `Favourites`), `OrdersView`, `ProfileView` (editable name, preferences & Argon2id password change) |
| Deployment configuration blueprints | Added `docker-compose.prod.yml` + `deploy/Caddyfile` (Oracle Cloud Always Free VM), `render.yaml` (backend Docker Blueprint), and `frontend/vercel.json` (SPA rewrites + security headers) |
| Documentation consolidation | All 10 docs organized neatly under `docs/`; `README.md` at repo root |

---

## 2. Partially Resolved

| Item | Status & Notes |
|---|---|
| `frontend/src/App.tsx` modularization | Major views extracted (`Sidebar`, `ChatHistoryView`, `RestaurantsView`, `OrdersView`, `ProfileView`, `ApiKeysModal`, `SimpleMarkdown`, `BrandMark`); `useAuth` / `useChat` / `useCart` hooks can be extracted incrementally in a follow-up without churn. |
| `ruff` formatting & `B008` warnings | Functional issues cleared and `mypy` is `0` errors; cosmetic `E501` line-length & FastAPI `Depends()` `B008` remain non-blocking. |
| Eval telemetry `provider: "unknown"` on intent #1 | Occurred when `MAX_TOOL_ROUNDS` fallback emitted text before updating `used_provider`; deterministic fast-paths now explicitly label `provider`. |

---

## 3. Unresolved

| Item | Reason |
|---|---|
| Automated **Playwright** E2E suite in CI | Not yet added as a Node/CI dependency; end-to-end browser QA passes (8 suites) were executed interactively against `http://localhost:5173`. |
| Structured Pydantic `outputSchema` on FastMCP tool decorators | Tools return validated JSON payloads; adding strict MCP `outputSchema` annotations is optional for v2. |

---

## 4. Runtime Verification Required (External User Accounts)

No cloud deployment CLI (`vercel`, `render`, `railway`) is installed/authenticated in this local environment. Complete these manual dashboard steps using the committed configs:

1. **Backend (Render):** Connect `https://github.com/NISHAKAR06/cravely-ai` → **Blueprint** (`render.yaml`) → enter `DATABASE_URL` (Neon), `CORS_ORIGINS` (your Vercel URL), and LLM key (`GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`).
2. **Frontend (Vercel):** Import same repo with Root Directory **`frontend`**, Build Command `npm run build`, Output `dist`, and set `VITE_API_BASE_URL` to your live Render backend URL (`vercel.json` already handles SPA routing & security headers).
3. **Post-deploy live checks:** Hit `https://<render>/health`, run `uv run python -m evals.test_hidden_mcp --base-url https://<render>`, and test login, discovery, cart, Genie chat, and order tracking on `https://<vercel>`.
