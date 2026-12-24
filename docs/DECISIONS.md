# DECISIONS.md — Architecture Decision Records (ADRs)

1. **ADR-001: Python (FastAPI) + React 19 (Vite/TS)** — FastAPI provides native async SQLAlchemy 2.0, Pydantic v2 schemas, and first-class official `mcp` Python SDK support; React 19 + Vite delivers fast modular SPA builds.
2. **ADR-002: Preserve Dataset String Primary Keys (`R001`–`R120`, `D0001`–`D3000`)** — Automated evaluators invoke `get_menu("R001")` and `add_to_cart("D0001")` directly.
3. **ADR-003: Pin `mcp>=1.8.0,<2.0.0` with `streamable_http_path="/"`** — Eliminates `mcp 2.x` breaking `FastMCP` renames and prevents double-prefix `/mcp/mcp` `404` when mounted at `/mcp`.
4. **ADR-004: Atomic Compare-and-Swap on `place_order` and `cancel_order`** — Conditional SQL `UPDATE` (`WHERE consumed_at IS NULL` / `WHERE status IN ('PLACED','ACCEPTED')`) guarantees single-execution semantics under concurrent requests without distributed locks.
5. **ADR-005: Server-Issued `confirmation_id` Bound to Cart Hash** — Conversation history is never proof of consent; indirect prompt injections (`R041`, `R096`, `R111`) cannot bypass server-side confirmation checks.
6. **ADR-006: Multi-LLM Fallback (`Gemini → Groq → OpenRouter`) + BYOK Headers** — Provider outages/503s fail over cleanly without exposing secrets or storing user keys in Postgres.
7. **ADR-007: Authenticated `fetch()` SSE Over `EventSource(?token=...)`** — Eliminates long-lived bearer tokens from URL query parameters and proxy logs.
8. **ADR-008: Alembic Migrations + SQL `CHECK` Constraints** — Replaces `create_all()` as the production schema lifecycle with reversible migrations and DB-level integrity checks.
9. **ADR-009: History API Router + `401`-Only Session Clearing** — Zero-dependency URL routing (`/`, `/login`, `/signup`, `/sandbox`, `/app/*`) with `?next=` deep-link preservation, instant `localStorage` profile hydration from login/signup responses, and `ApiError.status === 401` checks so transient reloads never destroy active sessions.
10. **ADR-010: Read-Through TTL Caches + Oracle Cloud Always Free VM** — 45s SHA-256 token cache, 5-min `last_used_at` write throttle, and 120s city catalog & menu caches eliminate cross-region Neon latency spikes; Caddy (`deploy/Caddyfile`) provides automatic HTTPS, `gzip`, and `flush_interval -1` for unbuffered SSE streams.
