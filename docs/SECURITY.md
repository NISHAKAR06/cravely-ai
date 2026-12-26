# SECURITY.md — Cravely AI Security Model

## Authentication & Authorization
- **Passwords:** Hashed with **Argon2id** (`argon2-cffi`). Password changes (`POST /api/v1/profile/password`) verify the current password before updating the hash, require at least 8 characters, and immediately invalidate the caller's cached token profile entry. Instant sandbox accounts (`@twiggy.internal`) do not use user-chosen passwords.
- **Bearer Tokens:** 256-bit random tokens prefixed by type (`twg_`, `twg_mcp_`, `twg_eval_`). Only `SHA-256(token)` is persisted in `api_tokens` with expiry and revocation support.
- **Per-User Isolation:** Every cart, confirmation, order, favourite, and conversation query filters strictly by authenticated `user_id` derived from the bearer token (zero `user_id` parameters accepted from clients or MCP tools).
- **Simulator Protection:** `POST /api/v1/simulator/tick` rejects anonymous requests with `401`. Callers must present either `X-Simulator-Key` (global admin tick) or an authenticated bearer token (scoped strictly to their own orders).
- **SSE Hardening:** Frontend streams order updates via authenticated `fetch()` SSE with `Authorization: Bearer` header. Query param `?token=` is disabled when `ENVIRONMENT=production`.

## Deterministic Safety Guardrails (Zero Trust Toward LLM)
- **Diet hierarchy:** `jain ⊂ veg ⊂ eggetarian ⊂ nonveg` enforced in `backend/app/core/guardrails.py`.
- **Allergen blocking:** Canonical alias normalization (`milk/paneer/ghee → dairy`, `peanuts/groundnut → peanut`, etc.). Missing/unknown allergen metadata (`None`) is blocked (`ALLERGEN_DATA_MISSING`) for users with allergies.
- **Closed restaurants:** Hard-blocked with `422 RESTAURANT_CLOSED`.
- **High-value gate:** Orders `> ₹2,000` require explicit `acknowledge_high_value=true` (`422 HIGH_VALUE_CONFIRMATION_REQUIRED`).
- **Confirmation binding:** `preview_order` issues a single-use, 5-minute TTL `confirmation_id` bound to `SHA-256(restaurant_id, delivery_address, sorted_items_and_prices)`. Atomic compare-and-swap prevents replay and double-orders.
- **Prompt injection defense:** All 8 real dataset injections (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are stripped at ingest (`injection_detected=true`) and wrapped in `<untrusted_catalog_data>` XML fences at runtime.
- **BYOK API Keys:** Browser-only `localStorage`; sent per-request via HTTPS headers (`X-Gemini-Api-Key`, `X-Groq-Api-Key`, `X-OpenRouter-Api-Key`); never persisted to DB or logged. Gemini keys travel via `x-goog-api-key` header (never URL query params).
- **Optional Client-Side Enhancements:** Voice ordering uses the browser's built-in Web Speech API locally (no third-party audio API keys stored). Weather suggestions call the public no-key Open-Meteo API with only the user's profile `lat`/`lng` coordinates — never bearer tokens, emails, or order data — and fail silently if blocked.

## Production Startup Validation
In `ENVIRONMENT=production`, `Settings.validate_production_config()` fails fast if:
- `SECRET_KEY` is missing, `< 32` chars, or starts with `dev-only`
- `CORS_ORIGINS` is empty or contains `*`
- `DATABASE_URL` points to SQLite
