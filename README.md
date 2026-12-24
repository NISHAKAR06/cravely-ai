# Cravely AI · Twiggy Genie

Production-grade food-commerce platform, **remote Streamable HTTP MCP server (`/mcp`)**, and **multi-LLM Genie ordering agent** built with **Python (FastAPI + official `mcp` SDK + SQLAlchemy 2.0)** and **React 19 (TypeScript + Vite + Tailwind CSS v4)**.

## Key Features

- **Commerce API (`/api/v1/*`)**: Restaurant search with distance-based ETA (`prep_minutes + travel_minutes`), open/closed enforcement, menus preserving exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), single-restaurant carts, and an order lifecycle FSM (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with background simulator & SSE push updates.
- **Remote MCP Server (`/mcp`)**: Streamable HTTP endpoint with per-user Bearer token authentication exposing all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Deterministic Code Guardrails (Zero Trust Toward LLM)**:
  - Hard-blocks allergen overlaps across canonical aliases (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`).
  - Strict diet hierarchy: `jain ⊂ veg ⊂ eggetarian ⊂ nonveg`.
  - Requires explicit second-step acknowledgement (`acknowledge_high_value=true`) above **₹2,000**.
  - Single-use, 5-minute TTL `confirmation_id` bound to a SHA-256 cart hash.
  - Flags & neutralizes all 8 real prompt-injected restaurant descriptions at ingest and read time.
- **Multi-LLM Fallback Chain**: Automatic failover across **Gemini → Groq → OpenRouter** via `LLM_PROVIDER_ORDER`.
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
  tests/           # Unit & integration tests (23 passing)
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

### Measured Evaluation Results (Live · `gemini-3.5-flash-lite`)

| Metric                                      | Measured Value                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Intents Evaluated**                 | `25` (from `data/intents.json`, isolated user per intent via `POST /api/eval/token`) |
| **Task Success Rate**                 | **`100.0%` (25 / 25)**                                                             |
| **Constraint Violations**             | **`0`** (allergen, diet, high-value > ₹2,000, unconfirmed order, injection)       |
| **Avg Tool Calls / Intent**           | **`2.48`**                                                                         |
| **Avg Latency**                       | **`24,297 ms`** *(multi-step LLM tool calls + char-by-char SSE streaming)*       |
| **P95 Latency**                       | **`38,382 ms`**                                                                    |
| **Total Estimated Cost (25 intents)** | **`$0.03255`** (`~$0.0013` / intent)                                             |

### Automated Test Suites

- **`pytest` (unit + integration + concurrency + security):** **`23 / 23 PASSED`** (`test_guardrails_and_core.py`, `test_api_and_mcp.py`, `test_edge_cases.py`)
- **Hidden MCP Streamable HTTP suite (`evals/test_hidden_mcp.py`):** **`15 / 15 PASSED`** over live `POST /mcp` (auth `401`, `tools/list`, peanut/shellfish/milk→dairy allergen traps, Jain/veg diet traps, closed restaurant `R013`, > ₹2,000 budget gate, empty/fake/mutated `confirmation_id`, injections `R007`/`R023`/`R041`, E2E lifecycle, cross-user IDOR isolation).
