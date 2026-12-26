# TESTING.md — Verification & Quality Suites

## GitHub Actions CI Stages (`.github/workflows/ci.yml`)
1. **`backend`** — `uv sync --group dev` → `uv run mypy app` → Alembic `upgrade head` & `downgrade base` (temp SQLite DB) → `uv run pytest -v`
2. **`frontend`** — `npm ci` → `npm run build` (`tsc -b && vite build`)
3. **`e2e`** — Seeds temp SQLite DB → starts FastAPI (`:8000`) & Vite preview (`:4173`) with `CORS_ORIGINS` → runs Chromium Playwright E2E suite (`npx playwright test`)

## Commands
```bash
# Backend static types
cd backend && uv run mypy app

# Alembic migration lifecycle
cd backend && DATABASE_URL=sqlite+aiosqlite:///./_tmp.db uv run alembic upgrade head
cd backend && DATABASE_URL=sqlite+aiosqlite:///./_tmp.db uv run alembic downgrade base

# Backend unit, integration, security, concurrency & isolation tests
cd backend && uv run pytest -v

# Live Streamable HTTP hidden MCP trap suite (15 tests)
cd backend && uv run python -m evals.test_hidden_mcp --base-url https://cravely-ai-backend.onrender.com

# Live M6 end-to-end agent evaluation (25 intents)
cd backend && uv run python -m evals.run_evals --base-url http://127.0.0.1:8000 --limit 25

# Frontend typecheck & production build
cd frontend && npm run build

# Playwright E2E smoke & isolation suite (Chromium)
cd frontend && npm run test:e2e
```

## Verified Results
| Suite | Result |
|---|---|
| `uv run mypy app` | `Success: no issues found in 26 source files` |
| `alembic upgrade head` & `downgrade base` | `UPGRADE=0 DOWNGRADE=0` (`0001_initial_schema` → `0002_group_orders`, verified reversible) |
| `uv run pytest -q` (guardrails, API/MCP, concurrency, isolation, expired auth, confirmation replay/expiry, simulator CAS, agent streaming/retry/fast-paths, group orders) | **34 / 34 PASSED (`54.98s`)** |
| `evals/test_hidden_mcp.py` (live production `/mcp` 15 traps on Render) | **15 / 15 PASSED** (`https://cravely-ai-backend.onrender.com/mcp`, `protocolVersion: 2025-11-25`) |
| `evals/run_evals.py` (25 live intents on `gemini-3.5-flash-lite`) | **25 / 25 PASSED (`100.0%`) · 0 violations · avg 2.48 tool calls · avg 24,297 ms · P95 38,382 ms · `$0.03255` (`~$0.0013`/intent)** |
| Playwright E2E suite (`npm run test:e2e`, real Chromium + temp SQLite backend) | **7 / 7 PASSED (`7.2s`)** (landing, auth guard, sandbox → menu → cart → preview → no `Step Sim`, cancelled order refresh persistence, 2-user cache isolation, expired token redirect, MCP token modal) |
| Final Local Browser QA (9 checks on `http://localhost:5173`) | **9 / 9 verified** (0 console errors, 0 React warnings, 145/145 network OK; caught & fixed simulator `CANCELLED` overwrite race via atomic CAS) |
| Production HTTP / SPA Rewrite / CORS Check | **200 OK** (Vercel `/` & `/app/orders`, Render `/health`, exact `Access-Control-Allow-Origin`) |
| `frontend npm run build` | Clean production bundle (`1,611` modules, `393.46 kB` JS / `109.22 kB` gzip, `built in 2.81s`) |
