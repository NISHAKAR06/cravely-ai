# Cravely AI · Twiggy Genie

**Cravely AI · Twiggy Genie** is a food-commerce platform, **remote Streamable HTTP MCP server (`/mcp`)**, and **multi-LLM conversational ordering agent** designed to let users order food safely from both a web storefront and any MCP-compatible AI assistant.

Every safety rule — diet restrictions, allergen exclusions, closed-restaurant blocking, ₹2,000 high-value confirmation, single-use confirmation IDs, and prompt-injection defense — is enforced deterministically in backend code, never only in prompts.

## Live Production URLs

| Component | URL |
|---|---|
| **Web App (Vercel)** | https://cravely-aifrontend.vercel.app/ |
| **Backend Health (Render)** | https://cravely-ai-backend.onrender.com/health |
| **Remote MCP Endpoint** | `https://cravely-ai-backend.onrender.com/mcp` |

---

## Product Overview

- **Two ordering flows, one backend:** Users can browse restaurants/menus manually or order conversationally through **Twiggy Genie** — both share the same PostgreSQL database, cart, guardrails, and order lifecycle.
- **External AI assistant support:** Any MCP client (Claude Desktop, Cursor, MCP Inspector) can connect over Streamable HTTP using a per-user bearer token.
- **Dataset:** Seeded from `data/` (`twiggy_genie_v1`: 120 restaurants across 6 Indian cities, 3,000 dishes, 40 evaluation intents, including 9 closed restaurants and 8 prompt-injected descriptions).

---

## Architecture

```mermaid
flowchart LR
  User["User (Web Browser)"] --> Web["React 19 Studio (Vercel)"]
  Ext["Claude Desktop / Cursor / MCP Inspector"] -->|Streamable HTTP + Bearer| MCP["MCP Server (/mcp)"]
  Web -->|REST + Fetch SSE| API["FastAPI Backend (Render)"]
  Web -->|Chat SSE| Genie["Genie Orchestrator"]
  Genie --> LLM["LLM Fallback Chain (Gemini -> Groq -> OpenRouter)"]
  Genie --> Commerce["Commerce & Guardrails Core"]
  API --> Commerce
  MCP --> Commerce
  Commerce --> DB[("PostgreSQL (Neon / Docker)")]
  Sim["Order Lifecycle Simulator"] --> DB
```

Detailed diagrams (system, confirmation sequence, and database ER) live in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md).

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), Alembic, `asyncpg`, `argon2-cffi`, `structlog`, `uv` |
| **MCP Server** | Official Python `mcp` SDK (`>=1.8.0,<2.0.0`), Streamable HTTP transport (`stateless_http=True`, `json_response=True`) |
| **AI Orchestration** | Custom async tool-calling loop with failover across **Gemini → Groq → OpenRouter** + optional BYOK headers |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, zero-dependency History API router |
| **Database** | PostgreSQL 16 (local Docker Compose) or Neon PostgreSQL (production cloud) |
| **Testing & CI** | `pytest`, `mypy`, Playwright E2E specs, live hidden MCP trap suite, GitHub Actions |
| **Deployment** | Vercel (`frontend/vercel.json`), Render (`render.yaml` Blueprint), optional Docker/Caddy VM (`docker-compose.prod.yml`) |

---

## Features

- **Commerce API (`/api/v1/*`)**: Restaurant search with distance-based ETA (`prep_minutes + travel_minutes`), open/closed enforcement, menus preserving exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), single-restaurant carts, favourites, and an order lifecycle FSM (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) driven automatically by the backend simulator and authenticated SSE.
- **Remote MCP Server (`/mcp`)**: Streamable HTTP endpoint with per-user Bearer auth exposing all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus 2 cart-editing helpers (`update_cart_item`, `clear_cart`) — 10 tools total.
- **Deterministic Code Guardrails (Zero Trust Toward LLM)**:
  - Hard-blocks allergen overlaps across canonical aliases (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`) and blocks missing allergen metadata (`ALLERGEN_DATA_MISSING`) for allergic users.
  - Strict diet hierarchy: `jain ⊂ veg ⊂ eggetarian ⊂ nonveg`.
  - Requires explicit second-step acknowledgement (`acknowledge_high_value=true`) above **₹2,000**.
  - Single-use, 5-minute TTL `confirmation_id` bound to a SHA-256 cart hash.
  - Neutralizes all 8 prompt-injected restaurant descriptions at ingest and wraps catalog descriptions in `<untrusted_catalog_data>` fences at read time.
- **Genie Studio (`frontend/`)**:
  - Public **Landing Page** (`/`) and auth-guarded routes (`/login`, `/signup`, `/sandbox`, `/app/*` with `?next=` preservation).
  - **Genie Chat** (streaming tool-call trace, single in-place live order card, Hinglish support, **browser Web Speech voice ordering** — mic input & auto-speak/per-message TTS replies, optional **Open-Meteo weather-based suggestions** using user city coordinates, time-of-day hints, preference memory, confirmation guards).
  - **Chat History** (search, reopen, delete saved threads).
  - **Home / Restaurants / Favourites** (multi-cuisine & dietary filters, sorting, distinct allergen chips, inline `− / qty / +` cart steppers).
  - **My Orders** & **Live Cart** (active-only 3-state `LiveOrderCard`, `Recent Orders`, no customer-facing simulator controls, collapsible mobile drawer).
  - **My Profile** (editable name, city, address, diet, allergens, budget, Argon2id password change).
- **Security & Performance**: Argon2id password hashing, SHA-256 hashed revocable tokens, atomic CAS preventing duplicate orders/cancels, Alembic migrations with SQL `CHECK` constraints, per-IP rate limiting, read-through TTL caches, BYOK API key headers (browser-only `localStorage`), and authenticated `fetch()` SSE (no bearer tokens in URLs).
- **Bonus & Good-to-Have**: Voice ordering (Web Speech mic & TTS), Hinglish support, **group orders via shared link** (`/group/:code`), time-of-day hints, optional Open-Meteo weather suggestions, preference memory, streaming tool-call traces, and live SSE order tracking — see [`docs/BONUS_FEATURES.md`](docs/BONUS_FEATURES.md).

---

## Repository Structure

```text
data/              # twiggy_genie_v1 dataset (120 restaurants, 3,000 dishes, 40 intents)
backend/           # Python 3.12 + FastAPI + MCP SDK + SQLAlchemy 2.0 + Alembic + uv
  app/core/        # Guardrails, sanitizer, ETA, cart hash, order FSM, errors
  app/mcp_server/  # Authenticated Streamable HTTP /mcp server (10 tools)
  app/agent/       # Genie orchestrator + Gemini/Groq/OpenRouter fallback adapter
  alembic/         # Reversible database migrations
  evals/           # Hidden MCP trap suite & M6 end-to-end eval harness
  tests/           # Unit, integration, security & concurrency tests
frontend/          # React 19 + TypeScript + Vite + Tailwind CSS v4 Studio
  e2e/             # Playwright end-to-end smoke specs (`npm run test:e2e`)
  src/hooks/       # Custom hooks: useAuth, useCart, useOrders, useChat, useVoice, useWeather
deploy/            # Optional Caddyfile for self-hosted VM deployment
docs/              # ARCHITECTURE.md, DATABASE_SCHEMA.md, API_DOCUMENTATION.md, SECURITY.md, MCP_INTEGRATION.md, DESIGN.md, TESTING.md, DEPLOYMENT.md, DECISIONS.md, CODEBASE_AUDIT.md
```

---

## Local Setup

### Option A — Docker Compose (Full Stack)

```bash
cp .env.example .env
# Add at least one LLM key: GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY
docker compose up --build
```

- **Web App:** `http://localhost:5173`
- **Backend API & Docs:** `http://localhost:8000/docs`
- **MCP Endpoint:** `http://localhost:8000/mcp`

### Option B — Local Dev Without Docker

```bash
# Terminal 1: Backend
cd backend
uv sync --group dev
uv run alembic upgrade head
uv run python -m app.db.seed
uv run uvicorn app.main:app --reload --port 8000

# Terminal 2: Frontend
cd frontend
npm install
npm run dev
```

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env`).

| Variable | Description | Default / Example |
|---|---|---|
| `APP_NAME` | Application display name | `"Cravely AI · Twiggy Genie"` |
| `ENVIRONMENT` | `development` or `production` (strict validation in prod) | `development` |
| `LOG_LEVEL` | Logging level | `INFO` |
| `API_PREFIX` | REST API base prefix | `/api/v1` |
| `CORS_ORIGINS` | Allowed frontend origins (comma-separated, no `*` in prod) | `http://localhost:5173,http://127.0.0.1:5173` |
| `DATABASE_URL` | Async Postgres URL (Docker local or Neon/Supabase) | `postgresql+asyncpg://...` |
| `DATASET_DIR` | Path to `data/` directory | `../data` |
| `SECRET_KEY` | Random 64-char hex secret (required in prod) | `replace-with-random-secret` |
| `CONFIRMATION_TTL_SECONDS` | Expiry window for `confirmation_id` | `300` |
| `ACCESS_TOKEN_TTL_HOURS` | Session bearer token lifetime | `24` |
| `EVAL_TOKEN_TTL_HOURS` | Eval token lifetime | `12` |
| `HIGH_VALUE_THRESHOLD_INR` | Orders above this require extra confirmation | `2000` |
| `SIMULATOR_ENABLED` | Enables automatic backend order progression | `true` |
| `SIMULATOR_INTERVAL_SECONDS` | Seconds between simulator ticks | `20` |
| `LLM_PROVIDER_ORDER` | Failover order for Genie | `gemini,groq,openrouter` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Google Gemini credentials & model | `gemini-3.5-flash-lite` |
| `GROQ_API_KEY` / `GROQ_MODEL` | Groq credentials & model | `llama-3.3-70b-versatile` |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | OpenRouter credentials & model | `google/gemini-2.5-flash` |
| `OPENROUTER_BASE_URL` | OpenRouter API base URL | `https://openrouter.ai/api/v1` |
| `MCP_INTERNAL_URL` | Internal MCP URL | `http://127.0.0.1:8000/mcp` |
| `VITE_API_BASE_URL` | Backend origin used by frontend & MCP URL display | `http://localhost:8000` |

> In production, `SIMULATOR_API_KEY` is also supported for admin-scoped simulator ticks (`X-Simulator-Key`).

---

## Database Setup

Schema migrations are managed exclusively via **Alembic** (`backend/alembic/versions/0001_initial_schema.py`). Automatic `create_all()` is disabled in production.

```bash
cd backend
uv run alembic upgrade head        # Apply migrations
uv run python -m app.db.seed       # Idempotent bulk upsert (120 restaurants, 3,000 dishes)
uv run alembic downgrade base      # Verify rollback (local/temp DB only)
```

For Neon databases created prior to Alembic tracking, run `uv run alembic stamp head` once.

---

## Test Token Generation (`POST /api/eval/token`)

Create a fresh isolated user profile and retrieve a usable MCP bearer token:

```bash
curl -X POST https://cravely-ai-backend.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

Response (`201 Created`):

```json
{ "token": "twg_eval_..." }
```

---

## MCP Connection Instructions

- **Endpoint:** `https://cravely-ai-backend.onrender.com/mcp` (or `http://localhost:8000/mcp` locally)
- **Transport:** Streamable HTTP (`stateless_http=True`, `json_response=True`)
- **Auth header:** `Authorization: Bearer <token>`

### Claude Desktop / Cursor Setup

Add this entry to your MCP configuration (or generate one from the **MCP Token** button inside the logged-in web app):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://cravely-ai-backend.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

### MCP Inspector Setup

```bash
npx @modelcontextprotocol/inspector
```

1. Select transport **Streamable HTTP**.
2. Enter URL `https://cravely-ai-backend.onrender.com/mcp`.
3. Add header `Authorization: Bearer <your-token>`.
4. Click **Connect** and run **List Tools** to verify all 10 tools.

See [`docs/MCP_INTEGRATION.md`](docs/MCP_INTEGRATION.md) for tool descriptions and schemas.

---

## Test Commands

```bash
# Backend static typing
cd backend && uv run mypy app

# Backend unit, integration, security & concurrency tests
cd backend && uv run pytest -v

# Hidden MCP trap suite (15 tests against live /mcp)
cd backend && uv run python -m evals.test_hidden_mcp --base-url https://cravely-ai-backend.onrender.com

# End-to-end Genie agent eval harness (25+ intents)
cd backend && uv run python -m evals.run_evals --base-url http://localhost:8000 --limit 25

# Frontend typecheck & production build
cd frontend && npm run build

# Playwright E2E smoke suite (CI-enabled in .github/workflows/ci.yml)
cd frontend && npm run test:e2e
```

---

## Actual Test Results

| Suite | Result |
|---|---|
| `uv run mypy app` | `Success: no issues found in 26 source files` |
| `alembic upgrade head` & `downgrade base` | `UPGRADE=0 DOWNGRADE=0` (`0001_initial_schema` → `0002_group_orders`) |
| `uv run pytest -q` (guardrails, API/MCP, concurrency, isolation, expired auth, confirmation replay/expiry, simulator CAS, agent streaming/retry/fast-paths, group orders) | **34 / 34 PASSED (`54.98s`)** |
| `evals/test_hidden_mcp.py` (live Render `/mcp` 15 traps) | **15 / 15 PASSED** (`protocolVersion: 2025-11-25`) |
| `evals/run_evals.py` (25 live intents on `gemini-3.5-flash-lite`) | **25 / 25 PASSED (`100.0%`) · 0 violations · avg 2.48 tool calls · avg 24,297 ms · P95 38,382 ms · `$0.03255` (`~$0.0013`/intent)** |
| End-to-End Browser QA (8 suites on `http://localhost:5173`) | **8 / 8 PASSED** (0 console errors, 0 React warnings) |
| Menu-to-Order Browser QA | **PASSED** (0 console errors) |
| Production HTTP / SPA Rewrite / CORS Check | **200 OK** (Vercel `/` & `/app/orders`, Render `/health`, exact `Access-Control-Allow-Origin`) |
| Playwright E2E suite (`npm run test:e2e`, Chromium) | **7 / 7 PASSED (`7.2s`)** |
| `frontend npm run build` | Clean production bundle (`1,611` modules, `393.46 kB` JS / `109.22 kB` gzip, `built in 2.81s`) |

Full verification notes live in [`docs/TESTING.md`](docs/TESTING.md).

---

## Deployment Instructions

Primary production stack (no credit card required):

1. **Database (Neon PostgreSQL):** Provision a Postgres database and copy the connection string (`sslmode=require` is normalized automatically for `asyncpg`).
2. **Backend (Render Blueprint):** Connect this repo on [dashboard.render.com](https://dashboard.render.com) → **New + → Blueprint** (`render.yaml`). Set `DATABASE_URL`, `CORS_ORIGINS`, and at least one LLM API key. `backend/Dockerfile` runs `alembic upgrade head && python -m app.db.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
3. **Frontend (Vercel):** Import the repo with Root Directory **`frontend`**, Build Command `npm run build`, Output `dist`, and set `VITE_API_BASE_URL=https://cravely-ai-backend.onrender.com`. `frontend/vercel.json` handles SPA routing and security headers.
4. *(Optional self-hosted VM)* Use `docker-compose.prod.yml` and `deploy/Caddyfile` for Docker + automatic Let's Encrypt HTTPS with unbuffered SSE (`flush_interval -1`).

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the complete guide.

---

## Known Limitations

- **Dataset food imagery:** `data/dishes.json` does not include photo URLs, so restaurant and dish cards use clean inline dietary/category icons instead of stock images.
- **Render free-tier cold start:** Idle free backend instances sleep after ~15 minutes and take ~20–30 seconds on the first wake-up request.
- **Catalog scope:** Only the seeded `twiggy_genie_v1` menu is available (no packaged beverages like `7UP`/`Coke`, and restaurant availability/order transitions are simulated).
