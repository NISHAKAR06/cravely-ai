# Cravely AI · Twiggy Genie

Production-grade food-commerce platform, **remote Streamable HTTP MCP server (`/mcp`)**, and **multi-LLM Genie ordering agent** built with **Python (FastAPI + official `mcp` SDK + SQLAlchemy 2.0)** and **React 19 (TypeScript + Vite + Tailwind CSS v4)**.

## Live Production URLs

- **Web App (Vercel):** https://cravely-aifrontend.vercel.app/
- **Backend API & Health (Render):** https://cravely-ai-backend.onrender.com/health
- **Remote MCP Endpoint (Streamable HTTP):** `https://cravely-ai-backend.onrender.com/mcp`

## Key Features

- **Commerce API (`/api/v1/*`)**: Restaurant search with distance-based ETA (`prep_minutes + travel_minutes`), open/closed enforcement, menus preserving exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), single-restaurant carts, and an order lifecycle FSM (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with background simulator & SSE push updates.
- **Remote MCP Server (`/mcp`)**: Streamable HTTP endpoint with per-user Bearer token authentication exposing all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus 2 cart-editing helpers (`update_cart_item`, `clear_cart`) — 10 tools total.
- **Deterministic Code Guardrails (Zero Trust Toward LLM)**:
  - Hard-blocks allergen overlaps across canonical aliases (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`).
  - Strict diet hierarchy: `jain ⊂ veg ⊂ eggetarian ⊂ nonveg`.
  - Requires explicit second-step acknowledgement (`acknowledge_high_value=true`) above **₹2,000**.
  - Single-use, 5-minute TTL `confirmation_id` bound to a SHA-256 cart hash.
  - Flags & neutralizes all 8 real prompt-injected restaurant descriptions at ingest and read time.
- **Multi-LLM Fallback Chain & Agent Intelligence**: Automatic failover across **Gemini → Groq → OpenRouter** via `LLM_PROVIDER_ORDER` (plus browser-only BYOK headers), **Hinglish** ordering, **time-of-day awareness**, **preference memory** from past orders, and deterministic confirmation guards (blocking silent `clear_cart` and `add_to_cart` doubling on confirmation replies).
- **Security & Reliability**: **Argon2id** password hashing, **SHA-256 hashed revocable tokens**, **atomic CAS** preventing duplicate orders and double-cancels, **Alembic** migrations with SQL `CHECK` constraints, per-IP rate limiting, read-through TTL caching, and **authenticated `fetch()` SSE** (no bearer tokens in URLs).
- **Genie Studio (`frontend/`)**: Modular light-mode web app with a public **Landing Page** (`/`), auth-guarded routing (`/login`, `/signup`, `/sandbox`, `/app/*` with `?next=` preservation), **Genie Chat** (streaming tool-call trace + live order cards), **Chat History** (search, reopen, delete saved threads), **Home / Restaurants / Favourites** (manual ordering), **My Orders**, and **My Profile** (editable name, city, delivery address, diet, allergens, default budget & Argon2id password change).
- **Both Local & Cloud Postgres**: Works with local **Docker Compose PostgreSQL 16** and cloud **Neon / Supabase** via a single `DATABASE_URL`.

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

## Repository Structure

```text
data/              # twiggy_genie_v1 dataset (120 restaurants, 3,000 dishes, 40 intents)
backend/           # Python 3.12 + FastAPI + MCP SDK + SQLAlchemy 2.0 + uv
  app/core/        # Guardrails, prompt-injection sanitizer, ETA, cart hash, FSM
  app/mcp_server/  # Authenticated Streamable HTTP /mcp server (8 typed tools)
  app/agent/       # Genie orchestrator + Gemini/Groq/OpenRouter fallback adapter
  evals/           # End-to-end eval harness (runs intents from data/intents.json)
  tests/           # Unit & integration tests
frontend/          # React 19 + TypeScript + Vite + Tailwind CSS v4 Studio
docs/              # ARCHITECTURE.md, API_DOCUMENTATION.md, SECURITY.md, MCP_INTEGRATION.md, DESIGN.md, TESTING.md, DEPLOYMENT.md, DECISIONS.md, CODEBASE_AUDIT.md
docker-compose.yml # PostgreSQL 16 + backend + frontend
```

## Quick Start

### 1. Environment Setup

```bash
cp .env.example .env
# Add at least one key: GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY
# Use default DATABASE_URL for Docker Postgres, or paste a Neon/Supabase URL.
```

### 2. Run With Docker Compose (Full Stack)

```bash
docker compose up --build
```

- **Web App:** `http://localhost:5173`
- **Backend API & Docs:** `http://localhost:8000/docs`
- **MCP Endpoint:** `http://localhost:8000/mcp`

### 3. Local Dev Without Docker

```bash
cd backend
uv sync --group dev
uv run python -m app.db.seed
uv run uvicorn app.main:app --reload --port 8000
```

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

## Automated Test Token (`POST /api/eval/token`)

Create an isolated user profile and retrieve a usable MCP Bearer token:

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

Response (`201 Created`):

```json
{ "token": "twg_eval_..." }
```

### Connecting Claude Desktop / Cursor / MCP Inspector

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:8000/mcp",
      "headers": {
        "Authorization": "Bearer twg_eval_..."
      }
    }
  }
}
```

## Verification & Evals

Run the backend test suite (guardrails, prompt injections, `/api/eval/token`, `/mcp` auth, confirmation hash invalidation, ₹2,000 gate, IDOR, FSM):

```bash
cd backend
uv run pytest -v
```

Run the end-to-end eval harness against a running server:

```bash
cd backend
uv run python -m evals.run_evals --base-url http://localhost:8000 --limit 25
```

See [`docs/TESTING.md`](docs/TESTING.md) for verified test, security, MCP, and evaluation results.
