---
noteId: "a421a920fed311f1a715c3d43e2daea2"
tags: []

---

# MCP_INTEGRATION.md — Connecting External MCP Clients

## Endpoint
- **Transport:** Streamable HTTP (`stateless_http=True`, `json_response=True`)
- **Path:** `/mcp` (no trailing slash required)
- **Authentication:** `Authorization: Bearer <token>` on every request (`401` if missing/invalid/expired)

## Obtain a Test Token (`POST /api/eval/token`)
```bash
curl -X POST https://<host>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```
Returns `201 Created`: `{"token": "twg_eval_..."}`.

## Exposed Tools
1. `search_restaurants` — City, cuisine, price, rating, ETA (`prep + travel`), open-only default
2. `get_menu` — Dataset IDs (`R001`–`R120`) with per-dish `is_safe_for_user` & `blocked_reasons`
3. `add_to_cart` — Guardrail-enforced add (`D0001`–`D3000`)
4. `view_cart` — Authoritative subtotal, delivery fee, GST, total, ETA, warnings
5. `preview_order` — Issues 5-min TTL single-use `confirmation_id` bound to SHA-256 cart hash
6. `place_order` — Atomic order creation; requires valid `confirmation_id` (+ `acknowledge_high_value=true` above ₹2,000)
7. `track_order` — Owner-scoped order status & event timeline
8. `cancel_order` — Atomic cancel allowed in `PLACED`/`ACCEPTED` only
9. `update_cart_item` *(helper)* — Set exact quantity (`0` removes)
10. `clear_cart` *(helper)* — Empty active cart

## Claude Desktop / Cursor Config
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<host>/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

## Verify with Live Hidden Suite
```bash
cd backend
uv run python -m evals.test_hidden_mcp --base-url https://<host>
```
