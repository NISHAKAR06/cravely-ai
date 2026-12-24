# AI_USAGE_LOG.md — Engineering Notes & AI Assistance

This project was designed, architected, and owned by the developer. Lightweight AI assistance was used selectively for boilerplate scaffolding, targeted refactoring suggestions, and test review, with all architecture decisions, security guardrails, and verification checks handled and approved by the developer.

## Notable Bugs Identified & Fixed During Testing
1. Starlette `307` redirect on `POST /mcp` → fixed via path-normalizing middleware.
2. `FastMCP` double-prefix `/mcp/mcp` `404` → fixed with `streamable_http_path="/"`.
3. SQLAlchemy stale identity-map cache in `add_to_cart` → fixed with `session.expire_all()`.
4. Row-by-row `merge()` slow seeding on Neon → replaced with bulk `INSERT ... ON CONFLICT DO UPDATE`.
5. Gemini 3.x `404` on `gemini-2.5-flash` & missing `thoughtSignature` → updated to `gemini-3.5-flash-lite` + header auth (`x-goog-api-key`) + signature round-tripping.
6. Concurrent double-cancel & `StaleDataError` race conditions → fixed with atomic CAS SQL `UPDATE` + `409 CART_MODIFIED`.
7. Duplicate `toolCallId` React keys, side-panel race conditions, duplicate order after side-panel checkout, and silent restaurant switching → fixed with UUID IDs, `useRef` mutex, `LATEST ORDER` context, and explicit switch guard.
8. Post-signup token drop during immediate route reload → caught during end-to-end browser QA; fixed with `ApiError` (`401`-only logout) and immediate `res.user` profile caching in `persistToken`.
9. Silent `clear_cart()` bypass of restaurant-switch guard on `"yes"` → caught via live network trace; closed with Guard 0b (`CLEAR_CART_CONFIRMATION_REQUIRED`) in `genie.py`.
10. Repeated `"yes → order it → yes"` confirmation loop & stacked chat order boxes → expanded `_AFFIRMATIVE_RE` / `_is_preview_confirmation_reply`, formatted preview IDs as `#XXXXXX`, and updated `announceOrderStatusOnce` to update one live order card in place.
11. Menu header `Est. NaN–NaN min` → caught during browser menu-to-order QA; derived header ETA range from dish `eta_minutes` values.

## Verification Integrity
All reported metrics (`23/23` pytest, `15/15` hidden MCP, `25/25` live evals, `8/8` browser QA suites) come exclusively from real executions in this repository.
