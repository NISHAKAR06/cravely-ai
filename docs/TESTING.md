# TESTING.md — Verification & Quality Suites

## Commands
```bash
# Backend static types
cd backend && uv run mypy app

# Alembic migration lifecycle
cd backend && DATABASE_URL=sqlite+aiosqlite:///./_tmp.db uv run alembic upgrade head
cd backend && DATABASE_URL=sqlite+aiosqlite:///./_tmp.db uv run alembic downgrade base

# Backend unit, integration, security & concurrency tests
cd backend && uv run pytest -v

# Live Streamable HTTP hidden MCP trap suite (15 tests)
cd backend && uv run python -m evals.test_hidden_mcp --base-url http://127.0.0.1:8000

# Live M6 end-to-end agent evaluation (25 intents)
cd backend && uv run python -m evals.run_evals --base-url http://127.0.0.1:8000 --limit 25

# Frontend typecheck & production build
cd frontend && npm run build
```

## Verified Results
| Suite | Result |
|---|---|
| `mypy app` | `Success: no issues found in 25 source files` |
| `alembic upgrade head` & `downgrade base` | `UPGRADE=0 DOWNGRADE=0` |
| `pytest` (guardrails, API/MCP, concurrency, unknown allergen, prod config) | **23 / 23 PASSED** |
| `evals/test_hidden_mcp.py` (live production `/mcp` 15 traps on Render) | **15 / 15 PASSED** (`https://cravely-ai-backend.onrender.com/mcp`) |
| `evals/run_evals.py` (25 live intents on `gemini-3.5-flash-lite`) | **25 / 25 PASSED (`100.0%`) · 0 violations · avg 2.48 tool calls · avg 24,297 ms · P95 38,382 ms · `$0.03255` (`~$0.0013`/intent)** |
| End-to-End Browser QA (8 suites on `http://localhost:5173`) | **8 / 8 PASSED** (0 JS console errors, 0 React warnings; post-signup `ApiError` race caught & fixed) |
| Final Local Browser QA (9 checks on `http://localhost:5173`) | **9 / 9 verified** (0 console errors, 0 React warnings, 145/145 network OK; caught & fixed simulator `CANCELLED` overwrite race via atomic CAS) |
| Playwright E2E smoke suite (`npm run test:e2e`, Chromium) | **4 / 4 PASSED (`4.7s`)** (landing, auth guard, sandbox → menu → cart → preview → no `Step Sim`, MCP token modal) |
| `frontend npm run build` | Clean production bundle |

## Remaining Automated Coverage Opportunity
- Playwright E2E scripts in `frontend/` are recommended as the next QA addition once cloud deployment URLs are live.
