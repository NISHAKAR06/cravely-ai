# API_DOCUMENTATION.md — REST API Reference

Base prefix: `/api/v1` (except evaluator contract `/api/eval/token` and `/health`).

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Minimal liveness check (`{"status": "ok", "mcp_endpoint": "/mcp"}`) |
| `POST` | `/api/eval/token` | Public (rate-limited) | Create isolated eval user & return `{"token": "..."}` |
| `POST` | `/api/v1/auth/signup` | Public (rate-limited) | Create account with Argon2id password |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Authenticate & issue bearer token |
| `GET` / `PATCH` | `/api/v1/profile` | Bearer | Read or update name, city, address, diet, allergens, budget |
| `POST` | `/api/v1/profile/password` | Bearer | Change password (verifies current password with Argon2id) |
| `POST` | `/api/v1/profile/mcp-token` | Bearer | Issue 7-day MCP client bearer token |
| `GET` | `/api/v1/profile/preferences` | Bearer | Order-history preference summary |
| `GET` | `/api/v1/restaurants` | Bearer | Search/filter restaurants with ETA & safety counts |
| `GET` | `/api/v1/restaurants/{id}/menu` | Bearer | Menu with per-dish safety annotations |
| `GET` / `POST` / `DELETE` | `/api/v1/favourites[/{id}]` | Bearer | List, save, or remove favourite restaurants |
| `GET` / `DELETE` | `/api/v1/cart` | Bearer | View or clear active cart |
| `POST` | `/api/v1/cart/items` | Bearer | Add dish (guardrail enforced) |
| `PATCH` | `/api/v1/cart/items/{dish_id}` | Bearer | Set exact quantity (`0` removes) |
| `POST` | `/api/v1/orders/preview` | Bearer | Validate cart & issue 5-min SHA-256 `confirmation_id` |
| `POST` | `/api/v1/orders` | Bearer | Atomic order creation from valid `confirmation_id` |
| `GET` | `/api/v1/orders[/{id}]` | Bearer | List or track orders (owner-scoped) |
| `POST` | `/api/v1/orders/{id}/cancel` | Bearer | Atomic cancel (`PLACED`/`ACCEPTED` only) |
| `GET` | `/api/v1/orders/{id}/stream` | Bearer header | SSE live order status stream (`?token=` disabled in prod) |
| `POST` | `/api/v1/simulator/tick` | Bearer OR `X-Simulator-Key` | Advance caller's active orders (or all with admin key) |
| `POST` | `/api/v1/chat` | Bearer | Streaming Genie SSE turn (supports BYOK headers, word-boundary chunking, deterministic `view_cart`/`track_order` fast-paths with real tool traces) |
| `GET` | `/api/v1/conversations` | Bearer | List user's chat history (up to 50) with `message_count` and timestamps |
| `GET` / `DELETE` | `/api/v1/conversations/{id}` | Bearer | Fetch messages (`/messages`) or delete conversation (`404` on cross-user) |
| `POST` / `GET` | `/api/v1/group-orders` | Bearer | Create or list caller's shareable group orders |
| `GET` | `/api/v1/group-orders/{code}` | Public | View shared group order menu & participant bag (zero host PII) |
| `POST` | `/api/v1/group-orders/{code}/items` | Public | Friend adds dish with `participant_name`, `dish_id`, `quantity` |
| `DELETE` | `/api/v1/group-orders/{code}/items/{item_id}` | Public | Remove item while group order is `OPEN` |
| `POST` | `/api/v1/group-orders/{code}/import-to-cart` | Bearer (host) | Merge items into host cart via `commerce.add_to_cart()` guardrails |
| `POST` | `/api/v1/group-orders/{code}/cancel` | Bearer (host) | Cancel group order |

> **Client-side integrations (no backend endpoint):** Voice ordering uses the browser Web Speech API (`SpeechRecognition` / `speechSynthesis`), and optional weather suggestions query `https://api.open-meteo.com/v1/forecast` directly from the browser using `profile.lat` / `profile.lng`.
