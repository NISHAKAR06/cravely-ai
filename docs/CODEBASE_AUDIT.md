---
noteId: "9cad06a0feef11f1a715c3d43e2daea2"
tags: []

---

# CODEBASE_AUDIT.md — Cravely AI (Phase 1 Audit)

> **Audit Date:** 2026-12-23 · **Branch:** `main` (`bbd72dc`) · **Status:** Phase 1 Complete (no code refactored, nothing pushed)
> **Repository:** `https://github.com/NISHAKAR06/cravely-ai`

---

## 1. Existing Architecture Overview

```text
cravely-ai/
├── data/                        # Official twiggy_genie_v1 dataset (120 restaurants, 3,000 dishes, 40 intents)
├── backend/                     # Python 3.12+ / FastAPI / SQLAlchemy 2.0 async / official mcp SDK (<2.0)
│   ├── app/config.py            # Pydantic Settings (Neon/Supabase SSL URL normalization)
│   ├── app/main.py              # FastAPI lifespan, CORS, DomainError handler, /mcp mount, simulator loop
│   ├── app/schemas.py           # Pydantic v2 REST request/response models
│   ├── app/db/                  # session.py, models.py (13 tables), seed.py (bulk upsert)
│   ├── app/core/                # errors, guardrails, sanitizer, eta, confirmation, fsm
│   ├── app/services/            # auth.py (Argon2id + SHA-256 tokens), commerce.py (983 lines)
│   ├── app/api/routes.py        # Auth, profile, /api/eval/token, commerce, SSE, chat (492 lines)
│   ├── app/mcp_server/server.py # Streamable HTTP /mcp with ContextVar Bearer auth (10 tools)
│   ├── app/agent/               # llm.py (Gemini -> Groq -> OpenRouter), genie.py (552 lines)
│   ├── evals/                   # run_evals.py (25/25 live), test_hidden_mcp.py (15/15 live)
│   └── tests/                   # 21 pytest tests (unit, API/MCP, concurrency/edge cases)
├── frontend/                    # React 19 / TypeScript / Vite / Tailwind CSS v4
│   └── src/                     # App.tsx (1,521 lines!), api.ts, types.ts, ApiKeysModal, SimpleMarkdown
├── docs/ARCHITECTURE.md
├── DESIGN.md
├── README.md
├── docker-compose.yml
└── .github/workflows/ci.yml
```

**Recent Git History:**
- `bbd72dc` `chore: ignore tsbuildinfo cache and update DESIGN.md`
- `859afd7` `test,docs: add 21 pytest tests, 15 hidden MCP tests, M6 eval results, CI, and docs`
- `e019b55` `fix(agent,commerce): prevent duplicate orders, silent shop switches, and stale cart races`
- `162d88b` `Merge pull request #1 from NISHAKAR06/feat/frontend-studio`
- `908b44f` `feat(web): add Cravely AI · Twiggy Genie ordering studio`
- `f073041` → `5a1d10a` Core backend, MCP, data, and infra bootstrap commits.

---

## 2. Working Features (Verified)

| Capability | Evidence |
|---|---|
| Argon2id signup/login & SHA-256 revocable bearer tokens | `backend/app/services/auth.py` + `tests/test_api_and_mcp.py` |
| `POST /api/eval/token` isolated test user contract | `routes.py:67` + `test_hidden_mcp.py` |
| Dataset seeding (120 restaurants, 3,000 dishes, 8 flagged injections) | `seed.py` bulk upsert verified on live Neon PostgreSQL |
| Diet hierarchy (`jain ⊂ veg ⊂ eggetarian ⊂ nonveg`) & allergen alias blocking | `guardrails.py` + `test_guardrails_and_core.py` |
| Closed-restaurant blocking (`RESTAURANT_CLOSED`) | `guardrails.py` + `test_hidden_mcp.py #08` |
| Prompt-injection sanitization & `<untrusted_catalog_data>` XML fencing | All 8 real dataset injections (`R007..R118`) verified |
| Single-use, 5-min TTL, SHA-256 cart-hash `confirmation_id` | `confirmation.py` + `commerce.py` + `test_hidden_mcp.py #11-12` |
| High-value `> ₹2,000` explicit acknowledgement gate | `test_api_and_mcp.py` + `test_hidden_mcp.py #09-10` |
| Atomic compare-and-swap on `place_order` & `cancel_order` + `StaleDataError` handling | `test_edge_cases.py` (21/21 pytest passing) |
| Live Streamable HTTP `/mcp` server (8 mandatory + 2 edit tools) | `test_hidden_mcp.py` (**15/15 passing**) |
| Multi-LLM fallback (`Gemini → Groq → OpenRouter`) + BYOK headers | `agent/llm.py` + `ApiKeysModal.tsx` |
| Live agent evaluations on `gemini-3.5-flash-lite` | `eval_results.json` (**25/25 passing, 0 violations, $0.03255**) |
| Duplicate-order & silent-restaurant-switch guards | `agent/genie.py` (`e019b55`) |
| Dynamic production MCP URL (`getMcpEndpointUrl()`) | `frontend/src/api.ts` |
| Instant `localStorage` chat memory & vector order status cards | `frontend/src/App.tsx` |

---

## 3. Security Vulnerabilities (Prioritized)

| Severity | Issue | Location | Risk & Required Fix |
|---|---|---|---|
| **CRITICAL** | **Unauthenticated `POST /api/v1/simulator/tick`** | `backend/app/api/routes.py:390` | Any anonymous caller can advance every user's active orders through the FSM. Require authenticated admin/authorized simulator token (or scope strictly to caller's own orders in test mode / `X-Simulator-Key`). |
| **HIGH** | **Unsafe default `SECRET_KEY` & no production config validation** | `backend/app/config.py:29` | App boots in `production` with a hardcoded dev fallback secret and default localhost CORS. Add startup validator raising `RuntimeError` in `production` if secret is default/weak or DB/CORS are unsafe. |
| **HIGH** | **Long-lived bearer token passed in SSE URL query string** | `backend/app/api/routes.py:356`, `frontend/src/api.ts` | `EventSource(...?token=<twg_...>)` leaks bearer credentials into proxy/server logs, browser history, and Referer headers. Replace with authenticated `fetch()` SSE using `Authorization: Bearer` header (or short-lived scoped stream tokens). |
| **MEDIUM** | **Wildcard CORS methods & headers with `allow_credentials=True`** | `backend/app/main.py:77` | Replace `allow_methods=["*"]` and `allow_headers=["*"]` with explicit allow-lists including BYOK headers (`X-Gemini-Api-Key`, `X-Groq-Api-Key`, `X-OpenRouter-Api-Key`, `X-LLM-Provider-Order`). |
| **MEDIUM** | **No rate limiting on `POST /api/eval/token` or `/api/v1/auth/*`** | `backend/app/api/routes.py:67,103,127` | Allows unbounded DB user/token creation or credential brute-forcing. Add lightweight rate limiting middleware. |
| **MEDIUM** | **Incomplete/unknown allergen metadata treated as empty/safe** | `backend/app/core/guardrails.py:74,104` | When a user has active allergen exclusions and `dish_allergens` is `None` (unknown/missing, not explicitly `[]`), code currently treats it as `[]` (safe). Treat `None` as `ALLERGEN_DATA_MISSING` block for allergic users. |
| **LOW** | **Cross-user conversation lookup returns `401` instead of `404`** | `backend/app/api/routes.py:471` | Inconsistent with `orders` (`404`); return `404 NotFoundError` for missing/cross-user conversations. |
| **LOW** | **Eval log shows `provider: "unknown"` on intent #1** | `backend/eval_results.json:17` | Inspect why `done` metadata reported `unknown` when cost was `0.0` (deterministic fast-path or exception path). |

---

## 4. Defects & Technical Debt (Verified via Tooling)

| Category | Finding | Exact Count / Location |
|---|---|---|
| **Frontend monolith** | `frontend/src/App.tsx` mixes layout, auth, chat, cart, orders, modals, and state | **1,521 lines (70 KB)** |
| **Backend monoliths** | `commerce.py` combines 6 domains; `genie.py` combines prompt, guards, execution, persistence, SSE | **983 lines** / **552 lines** |
| **Missing migrations** | `alembic` is in `pyproject.toml`, but no `alembic/` folder exists; startup uses `create_all()` | `backend/app/main.py:48` |
| **Missing DB check constraints** | No SQL `CHECK` constraints on `quantity > 0`, `price >= 0`, `rating BETWEEN 0 AND 5`, `spice_level BETWEEN 1 AND 5` | `backend/app/db/models.py` |
| **Ruff lint failures** | `uv run ruff check app tests evals --statistics` | **148 errors** (`104 E501`, `40 B008`, `2 F401`, `1 B007`, `1 F841`) |
| **Mypy type errors** | `uv run mypy app` | **20 errors in 4 files** (`confirmation.py`, `seed.py`, `commerce.py`, `genie.py`) |
| **MCP structured outputs** | Tools return JSON-encoded strings (`-> str`) without typed Pydantic `outputSchema` | `backend/app/mcp_server/server.py` |
| **Hardcoded canned reply** | `_GRATITUDE_RE` returns a hardcoded string instead of letting LLM reply naturally | `backend/app/agent/genie.py` |
| **CI coverage gaps** | `.github/workflows/ci.yml` omits `ruff`, `mypy`, `tsc`, Alembic checks, and Playwright E2E | `.github/workflows/ci.yml` |
| **Stray temp folder** | Unrelated `.notebook/tmp/drawIOAppForChrome.html` present on disk | `.notebook/tmp/` |

---

## 5. Missing Product Functionality (vs. Full Target Spec)

1. **Manual Food Ordering UI:** No dedicated **Home discovery**, **Restaurants list/filter/details**, **Menu browsing**, **Order History**, **Favourites**, **Profile/Dietary Preferences editor**, or **Settings** pages.
2. **Responsive App Shell:** Missing left navigation sidebar (desktop) + collapsible mobile drawer + mobile cart bottom sheet.
3. **Profile Editing UI:** Backend supports `PATCH /api/v1/profile`, but frontend only sets profile during sandbox launch / signup.
4. **Favourites:** No backend model/endpoint or UI view for saving favourite restaurants/dishes.
5. **Playwright E2E Suite:** No automated browser regression tests in `frontend/`.
6. **Complete Documentation Set:** Missing `DECISIONS.md`, `SECURITY.md`, `TESTING.md`, `API_DOCUMENTATION.md`, `MCP_INTEGRATION.md`, `DEPLOYMENT.md`, and `AI_USAGE_LOG.md`.
7. **Cloud Deployment:** Live Render (backend) + Vercel (frontend) URLs not yet provisioned.

---

## 6. Refactoring Opportunities

1. **Frontend modularization:** Split `App.tsx` (1,521 lines) into `hooks/` (`useAuth`, `useCart`, `useChat`, `useOrders`), `services/` (`api`, `auth`, `chat`, `restaurants`, `orders`), `components/layout/`, `components/chat/`, `components/restaurants/`, `components/menu/`, `components/cart/`, `components/orders/`, `components/profile/`.
2. **Backend service decomposition:** Keep `commerce.py` public facade intact while extracting cohesive internal modules (`services/restaurants.py`, `services/cart.py`, `services/orders.py`, `services/preferences.py`).
3. **Repository/DB quality:** Add Alembic migrations (`0001_initial`), SQL `CHECK` constraints, and `Decimal` / validated integer consistency.
4. **Static quality zero-error baseline:** Fix all 20 `mypy` errors and `ruff` errors so CI gates enforce cleanliness.

---

## 7. Prioritized Implementation Plan (Phases 2–11)

| Phase | Scope | Priority | Acceptance Gate |
|---|---|---|---|
| **Phase 2** | **Critical Backend Security Fixes**: Protect `POST /api/v1/simulator/tick`, production `Settings` validation (fail-fast on weak secret/bad CORS), explicit CORS allow-list, unknown allergen `None` guard, `404` conversation isolation, rate limiter on `/api/eval/token` & auth, fix `ruff`/`mypy` errors | **P0** | All security tests + `pytest` + `ruff` + `mypy` pass |
| **Phase 3** | **MCP Contract Verification & Structured Outputs**: Review 8 mandatory tools (+ document 2 helper edit tools), add typed Pydantic return models (`outputSchema`), verify tool discovery & invocation cleanly via MCP Inspector / Streamable HTTP client | **P0** | `test_hidden_mcp.py` 15/15 + schema validation green |
| **Phase 4** | **Database Migrations & Data Integrity**: Initialize Alembic (`alembic/`), generate `0001_initial` migration matching current schema, add SQL `CHECK` constraints (`0002_constraints`), document migration/rollback process | **P0** | `alembic upgrade head` & rollback verified on clean DB |
| **Phase 5** | **Frontend Modular Refactoring**: Extract `services/`, `hooks/`, `components/layout`, `chat`, `cart`, `orders`, `profile` from 1,521-line `App.tsx` with warm cream + charcoal + orange/coral design tokens | **P1** | Zero regressions, clean `tsc -b && vite build`, responsive mobile + desktop |
| **Phase 6** | **Manual Food Ordering & Discovery**: Build working Home, Restaurants (all filters), Restaurant Details, Menu browsing, Order History, Favourites, Profile & Dietary Preferences, Settings pages backed by real APIs | **P1** | Complete manual ordering flow works end-to-end |
| **Phase 7** | **Genie Experience Polish**: Multi-conversation sidebar switcher, message timestamps, streaming indicator, tool status timeline, seamless cart sync between manual & AI flows, remove hardcoded `_GRATITUDE_RE` canned reply | **P1** | Multi-turn AI + manual hybrid ordering verified |
| **Phase 8** | **SSE & Real-Time Hardening**: Replace `EventSource(?token=...)` with authenticated `fetch()` SSE using `Authorization` header (zero tokens in URLs), reconnect/backoff + deduplication | **P1** | Live order updates work with zero tokens in query strings |
| **Phase 9** | **Comprehensive Testing (Backend + MCP + Playwright)**: Expand pytest security/constraint coverage + Playwright E2E covering signup, discovery, menu, cart, Genie chat, preview/confirm, tracking | **P1** | All pytest + MCP + Playwright suites green |
| **Phase 10** | **CI/CD, Deployment & Full Docs**: Upgrade `.github/workflows/ci.yml` (`ruff`, `mypy`, `pytest`, `tsc`, `vite build`, Alembic check), finalize Render/Vercel/Neon deployment guide, author `DECISIONS.md`, `SECURITY.md`, `TESTING.md`, `API_DOCUMENTATION.md`, `MCP_INTEGRATION.md`, `DEPLOYMENT.md`, `AI_USAGE_LOG.md` | **P2** | CI green, docs accurate |
| **Phase 11** | **Full End-to-End Regression & Eval Re-Run**: Re-run 25+ intents live and publish final honest metrics | **P2** | All 20 acceptance criteria verified |

