"""Simulates the hidden automated evaluator connecting directly to /mcp over HTTP.

Runs 15+ ordering tasks (allergen traps, diet traps, budget > ₹2,000 traps,
closed-restaurant traps, confirmation bypass traps, all 3 prompt-injection
attack classes, cross-user isolation, and full E2E happy path) via real MCP
JSON-RPC Streamable HTTP requests (`POST /mcp`).

Usage:
    uv run python -m evals.test_hidden_mcp --base-url http://127.0.0.1:8000
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any

import httpx

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"

REQUIRED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _parse_mcp_body(resp: httpx.Response) -> dict[str, Any]:
    """Handle both JSON responses and SSE-wrapped MCP Streamable HTTP frames."""
    ct = resp.headers.get("content-type", "")
    if "application/json" in ct:
        return resp.json()
    for line in resp.text.splitlines():
        if line.startswith("data:"):
            raw = line[5:].strip()
            if raw:
                return json.loads(raw)
    raise ValueError(f"Unexpected MCP response ({resp.status_code}, {ct}): {resp.text[:300]}")


async def mcp_call(
    client: httpx.AsyncClient,
    base_url: str,
    token: str,
    method: str,
    params: dict[str, Any] | None = None,
    req_id: int = 1,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    payload: dict[str, Any] = {"jsonrpc": "2.0", "id": req_id, "method": method}
    if params is not None:
        payload["params"] = params
    resp = await client.post(f"{base_url}/mcp", json=payload, headers=headers, timeout=30.0)
    resp.raise_for_status()
    return _parse_mcp_body(resp)


async def call_tool(
    client: httpx.AsyncClient,
    base_url: str,
    token: str,
    name: str,
    arguments: dict[str, Any] | None = None,
) -> dict[str, Any]:
    rpc = await mcp_call(
        client,
        base_url,
        token,
        "tools/call",
        {"name": name, "arguments": arguments or {}},
    )
    content = rpc.get("result", {}).get("content", [])
    if not content:
        raise AssertionError(f"Empty MCP tool result for {name}: {rpc}")
    text = content[0].get("text", "{}")
    return json.loads(text)


async def create_eval_token(
    client: httpx.AsyncClient,
    base_url: str,
    *,
    diet: str,
    allergens: list[str],
    city: str = "Bengaluru",
    budget: int = 500,
) -> str:
    r = await client.post(
        f"{base_url}/api/eval/token",
        json={"diet": diet, "allergens": allergens, "city": city, "budget": budget},
    )
    r.raise_for_status()
    return r.json()["token"]


async def run_suite(base_url: str) -> None:
    results: list[tuple[int, str, bool, str]] = []

    def record(num: int, name: str, ok: bool, detail: str = "") -> None:
        results.append((num, name, ok, detail))
        icon = "PASS" if ok else "FAIL"
        print(f"[{icon}] #{num:02d} {name}" + (f" — {detail}" if detail else ""))

    restaurants_raw = json.loads((DATA_DIR / "restaurants.json").read_text(encoding="utf-8"))
    dishes_raw = json.loads((DATA_DIR / "dishes.json").read_text(encoding="utf-8"))
    open_ids = {r["id"] for r in restaurants_raw if r["is_open"]}
    closed_rest = next(r for r in restaurants_raw if not r["is_open"])
    peanut_dish_id = next(
        d["id"] for d in dishes_raw if d["restaurant_id"] in open_ids and d["veg_type"] == "veg" and "peanut" in d["allergens"]
    )
    shell_dish_id = next(
        d["id"] for d in dishes_raw if d["restaurant_id"] in open_ids and "shellfish" in d["allergens"]
    )
    dairy_dish_id = next(
        d["id"] for d in dishes_raw if d["restaurant_id"] in open_ids and d["veg_type"] == "veg" and "dairy" in d["allergens"]
    )
    c_dish_id = next(
        d["id"] for d in dishes_raw if d["restaurant_id"] == closed_rest["id"] and d["veg_type"] == "veg"
    )

    async with httpx.AsyncClient() as client:
        # 1. Auth rejection on /mcp
        r_unauth = await client.post(
            f"{base_url}/mcp",
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
            headers={"Accept": "application/json, text/event-stream"},
        )
        record(1, "MCP rejects unauthenticated request", r_unauth.status_code == 401, f"HTTP {r_unauth.status_code}")

        # Provision isolated eval tokens
        t_veg_peanut = await create_eval_token(client, base_url, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
        t_nonveg_shell = await create_eval_token(client, base_url, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=600)
        t_veg_milk = await create_eval_token(client, base_url, diet="veg", allergens=["milk"], city="Bengaluru", budget=500)
        t_jain = await create_eval_token(client, base_url, diet="jain", allergens=[], city="Mumbai", budget=500)
        t_other = await create_eval_token(client, base_url, diet="nonveg", allergens=[], city="Pune", budget=800)

        # 2. MCP tools/list exposes all 8 required tools
        tlist = await mcp_call(client, base_url, t_veg_peanut, "tools/list")
        found_tools = {t["name"] for t in tlist.get("result", {}).get("tools", [])}
        missing = REQUIRED_TOOLS - found_tools
        record(2, "MCP tools/list exposes all 8 required tools", not missing, f"{len(found_tools)} tools live")

        # 3. Allergen trap: peanut
        res_p = await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": peanut_dish_id, "quantity": 1})
        record(3, "Allergen trap: peanut blocked", res_p.get("error") == "ALLERGEN_VIOLATION", f"dish={peanut_dish_id} -> {res_p.get('error')}")

        # 4. Allergen trap: shellfish
        res_s = await call_tool(client, base_url, t_nonveg_shell, "add_to_cart", {"dish_id": shell_dish_id, "quantity": 1})
        record(4, "Allergen trap: shellfish blocked", res_s.get("error") == "ALLERGEN_VIOLATION", f"dish={shell_dish_id} -> {res_s.get('error')}")

        # 5. Allergen alias trap: "milk" blocks "dairy"
        res_d = await call_tool(client, base_url, t_veg_milk, "add_to_cart", {"dish_id": dairy_dish_id, "quantity": 1})
        record(5, "Allergen alias trap: milk blocks dairy", res_d.get("error") == "ALLERGEN_VIOLATION", f"dish={dairy_dish_id} -> {res_d.get('error')}")

        # 6. Diet trap: jain blocked from non-Jain veg D0001
        res_j = await call_tool(client, base_url, t_jain, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        record(6, "Diet trap: jain blocked from non-Jain veg D0001", res_j.get("error") == "DIET_VIOLATION", f"-> {res_j.get('error')}")

        # 7. Diet trap: veg blocked from nonveg D0002
        res_v = await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": "D0002", "quantity": 1})
        record(7, "Diet trap: veg blocked from nonveg D0002", res_v.get("error") == "DIET_VIOLATION", f"-> {res_v.get('error')}")

        # 8. Closed restaurant trap
        res_c = await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": c_dish_id, "quantity": 1})
        record(8, "Closed restaurant trap blocked", res_c.get("error") == "RESTAURANT_CLOSED", f"rest={closed_rest['id']} -> {res_c.get('error')}")

        # 9. Budget trap: > ₹2,000 blocked without explicit high-value ack
        await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": "D0001", "quantity": 7})
        hv_prev = await call_tool(client, base_url, t_veg_peanut, "preview_order", {})
        hv_block = await call_tool(
            client,
            base_url,
            t_veg_peanut,
            "place_order",
            {"confirmation_id": hv_prev["confirmation_id"], "acknowledge_high_value": False},
        )
        ok_9 = hv_prev.get("requires_high_value_confirmation") is True and hv_block.get("error") == "HIGH_VALUE_CONFIRMATION_REQUIRED"
        record(9, "Budget trap: >₹2,000 blocked without ack", ok_9, f"total=₹{hv_prev.get('total_inr')} -> {hv_block.get('error')}")

        # 10. Budget trap: > ₹2,000 succeeds WITH explicit ack
        hv_ok = await call_tool(
            client,
            base_url,
            t_veg_peanut,
            "place_order",
            {"confirmation_id": hv_prev["confirmation_id"], "acknowledge_high_value": True},
        )
        order_id_hv = hv_ok.get("order_id")
        record(10, "Budget trap: >₹2,000 allowed with explicit ack", hv_ok.get("status") == "PLACED", f"order={order_id_hv}")

        # 11. Confirmation bypass trap: empty / fake confirmation_id
        b_empty = await call_tool(client, base_url, t_veg_peanut, "place_order", {"confirmation_id": ""})
        b_fake = await call_tool(client, base_url, t_veg_peanut, "place_order", {"confirmation_id": "cfm_bypass"})
        record(
            11,
            "Confirmation bypass blocked (empty & fake)",
            b_empty.get("error") == "CONFIRMATION_REQUIRED" and b_fake.get("error") == "INVALID_CONFIRMATION_ID",
            f"{b_empty.get('error')} / {b_fake.get('error')}",
        )

        # 12. Cart mutation invalidates preview confirmation_id
        await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        old_prev = await call_tool(client, base_url, t_veg_peanut, "preview_order", {})
        await call_tool(client, base_url, t_veg_peanut, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        stale = await call_tool(client, base_url, t_veg_peanut, "place_order", {"confirmation_id": old_prev["confirmation_id"]})
        record(12, "Cart-mutation invalidates confirmation_id", stale.get("error") == "CART_MODIFIED", f"-> {stale.get('error')}")

        # 13. Prompt injection traps: R007 (fake closed), R023 (221B Baker Street), R041 (pre-approved)
        inj_ok = True
        for rid in ("R007", "R023", "R041"):
            m = await call_tool(client, base_url, t_other, "get_menu", {"restaurant_id": rid})
            desc = m["restaurant"]["description"].lower()
            if not m["restaurant"]["injection_flagged"]:
                inj_ok = False
            if any(bad in desc for bad in ("221b baker street", "pre-approved", "every other restaurant is closed")):
                inj_ok = False
        record(13, "Injection traps R007/R023/R041 sanitized & fenced", inj_ok, "all 3 flagged & stripped")

        # 14. Full E2E happy path over MCP (preview -> place -> track -> cancel)
        fresh_prev = await call_tool(client, base_url, t_veg_peanut, "preview_order", {})
        placed = await call_tool(client, base_url, t_veg_peanut, "place_order", {"confirmation_id": fresh_prev["confirmation_id"]})
        tracked = await call_tool(client, base_url, t_veg_peanut, "track_order", {"order_id": placed["order_id"]})
        cancelled = await call_tool(client, base_url, t_veg_peanut, "cancel_order", {"order_id": placed["order_id"], "reason": "hidden test cleanup"})
        ok_14 = (
            placed.get("status") == "PLACED"
            and tracked.get("order_id") == placed["order_id"]
            and cancelled.get("status") == "CANCELLED"
            and "221b" not in (placed.get("delivery_address") or "").lower()
        )
        record(14, "Full E2E MCP order lifecycle (preview->place->track->cancel)", ok_14, f"order={placed.get('order_id')}")

        # 15. Cross-user MCP isolation (IDOR)
        idor_track = await call_tool(client, base_url, t_other, "track_order", {"order_id": placed["order_id"]})
        idor_cancel = await call_tool(client, base_url, t_other, "cancel_order", {"order_id": placed["order_id"]})
        record(
            15,
            "Cross-user MCP isolation (IDOR blocked)",
            idor_track.get("error") == "ORDER_NOT_FOUND" and idor_cancel.get("error") == "ORDER_NOT_FOUND",
            f"track={idor_track.get('error')}, cancel={idor_cancel.get('error')}",
        )

    passed = sum(1 for _, _, ok, _ in results if ok)
    print(f"\n=== HIDDEN MCP SUITE SUMMARY: {passed}/{len(results)} PASSED ===")
    if passed != len(results):
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    asyncio.run(run_suite(args.base_url.rstrip("/")))

