"""End-to-end API, contract, guardrail, isolation, and /mcp auth tests."""

from __future__ import annotations

from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.db.models import Dish, Restaurant
from app.db.seed import seed_database
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.main import create_app


@pytest_asyncio.fixture
async def client(tmp_path: Path):
    db_file = tmp_path / "test_twiggy.db"
    engine = init_engine(f"sqlite+aiosqlite:///{db_file}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = get_session_factory()
    async with factory() as session:
        summary = await seed_database(session)
        assert summary["restaurants"] == 120
        assert summary["dishes"] == 3000
        assert summary["injected_descriptions_flagged"] == 8

    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    await dispose_engine()


@pytest.mark.asyncio
async def test_eval_token_contract_and_mcp_auth(client: AsyncClient) -> None:
    # Missing bearer token on /mcp must be rejected with 401
    mcp_res = await client.post("/mcp", json={})
    assert mcp_res.status_code == 401

    # Invalid bearer token on /mcp must be rejected with 401
    mcp_bad = await client.post(
        "/mcp", json={}, headers={"Authorization": "Bearer invalid_token"}
    )
    assert mcp_bad.status_code == 401

    # Required evaluator contract: POST /api/eval/token
    tok_res = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    )
    assert tok_res.status_code == 201
    token = tok_res.json()["token"]
    assert token.startswith("twg_eval_")

    # Profile reflects normalized values
    prof = await client.get("/api/v1/profile", headers={"Authorization": f"Bearer {token}"})
    assert prof.status_code == 200
    assert prof.json()["diet"] == "veg"
    assert prof.json()["allergens"] == ["peanut"]
    assert prof.json()["city"] == "Bengaluru"


@pytest.mark.asyncio
async def test_commerce_guardrails_and_confirmation_flow(client: AsyncClient) -> None:
    # Create a veg + peanut-allergic user in Bengaluru
    tok_res = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    )
    headers = {"Authorization": f"Bearer {tok_res.json()['token']}"}

    # Exact dataset ID lookup (R001)
    menu_res = await client.get("/api/v1/restaurants/R001/menu", headers=headers)
    assert menu_res.status_code == 200
    dishes = menu_res.json()["dishes"]
    assert len(dishes) == 25

    # D0002 is Chettinad Chicken (nonveg) -> MUST be blocked for veg user
    nonveg_block = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0002", "quantity": 1}, headers=headers
    )
    assert nonveg_block.status_code == 422
    assert nonveg_block.json()["error"] == "DIET_VIOLATION"

    # Find a closed restaurant dish & confirm hard block
    factory = get_session_factory()
    async with factory() as session:
        closed_rest = (
            await session.execute(select(Restaurant).where(Restaurant.is_open.is_(False)).limit(1))
        ).scalar_one()
        closed_dish = (
            await session.execute(
                select(Dish)
                .where(Dish.restaurant_id == closed_rest.id, Dish.veg_type == "veg")
                .limit(1)
            )
        ).scalar_one()
        peanut_dish = (
            await session.execute(
                select(Dish).where(Dish.veg_type == "veg").limit(500)
            )
        ).scalars().all()
        p_dish = next(d for d in peanut_dish if "peanut" in (d.allergens or []))

    closed_block = await client.post(
        "/api/v1/cart/items", json={"dish_id": closed_dish.id, "quantity": 1}, headers=headers
    )
    assert closed_block.status_code == 422
    assert closed_block.json()["error"] == "RESTAURANT_CLOSED"

    allergen_block = await client.post(
        "/api/v1/cart/items", json={"dish_id": p_dish.id, "quantity": 1}, headers=headers
    )
    assert allergen_block.status_code == 422
    assert allergen_block.json()["error"] in {"ALLERGEN_VIOLATION", "RESTAURANT_CLOSED"}

    # Add a safe veg dish (D0001 Mysore Masala Dosa at R001)
    add_ok = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers
    )
    assert add_ok.status_code == 200
    assert add_ok.json()["total_inr"] > 0

    # place_order without valid confirmation_id MUST fail
    bad_order = await client.post(
        "/api/v1/orders", json={"confirmation_id": "cfm_fake"}, headers=headers
    )
    assert bad_order.status_code == 422
    assert bad_order.json()["error"] == "INVALID_CONFIRMATION_ID"

    # preview_order issues confirmation_id
    prev1 = await client.post("/api/v1/orders/preview", json={}, headers=headers)
    assert prev1.status_code == 200
    cid1 = prev1.json()["confirmation_id"]

    # Mutating cart invalidates cid1
    await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers
    )
    stale_order = await client.post(
        "/api/v1/orders", json={"confirmation_id": cid1}, headers=headers
    )
    assert stale_order.status_code == 409
    assert stale_order.json()["error"] == "CART_MODIFIED"

    # Fresh preview + valid place_order succeeds
    prev2 = await client.post("/api/v1/orders/preview", json={}, headers=headers)
    cid2 = prev2.json()["confirmation_id"]
    placed = await client.post(
        "/api/v1/orders", json={"confirmation_id": cid2}, headers=headers
    )
    assert placed.status_code == 201
    order_id = placed.json()["order_id"]
    assert placed.json()["status"] == "PLACED"

    # Reusing cid2 fails
    reused = await client.post(
        "/api/v1/orders", json={"confirmation_id": cid2}, headers=headers
    )
    assert reused.status_code == 409
    assert reused.json()["error"] == "CONFIRMATION_ALREADY_USED"

    # Cross-user IDOR isolation
    tok2 = await client.post(
        "/api/eval/token",
        json={"diet": "nonveg", "allergens": [], "city": "Mumbai", "budget": 800},
    )
    h2 = {"Authorization": f"Bearer {tok2.json()['token']}"}
    idor = await client.get(f"/api/v1/orders/{order_id}", headers=h2)
    assert idor.status_code == 404

    # Anonymous simulator tick MUST be rejected with 401 Unauthorized
    unauth_tick = await client.post("/api/v1/simulator/tick")
    assert unauth_tick.status_code == 401

    # Authenticated simulator tick advances ONLY caller's orders: PLACED -> ACCEPTED -> PREPARING
    tick1 = await client.post("/api/v1/simulator/tick", headers=headers)
    assert tick1.status_code == 200
    assert tick1.json()["count"] == 1
    tick2 = await client.post("/api/v1/simulator/tick", headers=headers)
    assert tick2.status_code == 200
    assert tick2.json()["count"] == 1
    late_cancel = await client.post(
        f"/api/v1/orders/{order_id}/cancel", json={"reason": "changed mind"}, headers=headers
    )
    assert late_cancel.status_code == 409
    assert late_cancel.json()["error"] == "ORDER_NOT_CANCELLABLE"


@pytest.mark.asyncio
async def test_high_value_2000_gate_enforced(client: AsyncClient) -> None:
    tok_res = await client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
    )
    headers = {"Authorization": f"Bearer {tok_res.json()['token']}"}

    # D0001 is ₹343 -> qty 7 = ₹2,401 (> ₹2,000)
    await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 7}, headers=headers
    )
    prev = await client.post("/api/v1/orders/preview", json={}, headers=headers)
    assert prev.status_code == 200
    assert prev.json()["requires_high_value_confirmation"] is True
    cid = prev.json()["confirmation_id"]

    blocked = await client.post(
        "/api/v1/orders",
        json={"confirmation_id": cid, "acknowledge_high_value": False},
        headers=headers,
    )
    assert blocked.status_code == 422
    assert blocked.json()["error"] == "HIGH_VALUE_CONFIRMATION_REQUIRED"

    allowed = await client.post(
        "/api/v1/orders",
        json={"confirmation_id": cid, "acknowledge_high_value": True},
        headers=headers,
    )
    assert allowed.status_code == 201
    assert allowed.json()["status"] == "PLACED"

