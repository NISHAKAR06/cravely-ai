---
noteId: "a4f37810fed311f1a715c3d43e2daea2"
tags: []

---

# AI_USAGE_LOG.md — Engineering & AI Collaboration Log

This log records how AI coding assistance was used across Cravely AI while keeping all architecture, security invariants, and verification decisions explicitly reviewed by the developer:

- **Architecture & Audit:** Produced `CODEBASE_AUDIT.md`, verified line counts, `ruff`, `mypy`, and real security gaps (`simulator/tick` auth, default `SECRET_KEY`, SSE query token, unknown allergen `None`, missing Alembic migrations).
- **Real Bugs Caught & Verified via Live Testing:**
  1. Starlette `307` redirect on `POST /mcp` → fixed via path-normalizing middleware.
  2. `FastMCP` double-prefix `/mcp/mcp` `404` → fixed with `streamable_http_path="/"`.
  3. SQLAlchemy stale identity-map cache in `add_to_cart` → fixed with `session.expire_all()`.
  4. Row-by-row `merge()` slow seeding on Neon → replaced with bulk `INSERT ... ON CONFLICT DO UPDATE`.
  5. Gemini 3.x `404` on `gemini-2.5-flash` & missing `thoughtSignature` → upgraded to `gemini-3.5-flash-lite` + header auth (`x-goog-api-key`) + signature round-tripping.
  6. Concurrent double-cancel & `StaleDataError` race conditions → fixed with atomic CAS SQL `UPDATE` + `409 CART_MODIFIED`.
  7. Duplicate `toolCallId` React keys, side-panel race conditions, duplicate order after side-panel checkout, and silent restaurant switching → fixed with UUID IDs, `useRef` mutex, `LATEST ORDER` context, and explicit switch guard.
- **Metrics Integrity:** All test counts (`23/23` pytest, `15/15` hidden MCP, `25/25` live evals) come exclusively from real executions in this repository.
