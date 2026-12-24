"""Regression tests for isolation, expired auth, confirmation replay/expiry, and simulator CAS."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update

from app.db.models import ApiToken, OrderConfirmation, utcnow
from app.db.seed import seed_database
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.main import create_app
from app.services import auth as auth_service


@pytest_asyncio.fixture
async def client(tmp_path: Path):
    db_file = tmp_path / "test_isolation.db"
    engine = init_engine(f"sqlite+aiosqlite:///{db_file}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = get_session_factory()
    async with factory() as session:
        await seed_database(session)

    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    await dispose_engine()


async def _new_user_token(client: AsyncClient, diet: str = "veg", city: str = "Bengaluru") -> str:
    res = await client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": ["peanut"], "city": city, "budget": 500},
    )
    assert res.status_code == 201
    return str(res.json()["token"])


@pytest.mark.asyncio
async def test_expired_auth_token_rejected(client: AsyncClient) -> None:
    token = await _new_user_token(client)
    hashed = auth_service.hash_token(token)
    auth_service._token_cache.pop(hashed, None)

    factory = get_session_factory()
    async with factory() as session:
        await session.execute(
            update(ApiToken)
            .where(ApiToken.token_hash == hashed)
            .values(expires_at=utcnow() - timedelta(minutes=5))
        )
        await session.commit()

    res = await client.get("/api/v1/profile", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_confirmation_expiry_and_replay_prevented(client: AsyncClient) -> None:
    token = await _new_user_token(client)
    hdrs = {"Authorization": f"Bearer {token}"}

    add = await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=hdrs)
    assert add.status_code == 200

    # Expire confirmation ID in DB and confirm rejection
    prev1 = await client.post("/api/v1/orders/preview", json={}, headers=hdrs)
    assert prev1.status_code == 200
    expired_cfm = prev1.json()["confirmation_id"]
    factory = get_session_factory()
    async with factory() as session:
        await session.execute(
            update(OrderConfirmation)
            .where(OrderConfirmation.id == expired_cfm)
            .values(expires_at=utcnow() - timedelta(seconds=30))
        )
        await session.commit()

    place_exp = await client.post("/api/v1/orders", json={"confirmation_id": expired_cfm}, headers=hdrs)
    assert place_exp.status_code in {409, 410, 422}

    # Issue fresh confirmation, place once (201), replay must fail (no duplicate order)
    prev2 = await client.post("/api/v1/orders/preview", json={}, headers=hdrs)
    assert prev2.status_code == 200
    cfm = prev2.json()["confirmation_id"]

    place_ok = await client.post("/api/v1/orders", json={"confirmation_id": cfm}, headers=hdrs)
    assert place_ok.status_code == 201

    replay = await client.post("/api/v1/orders", json={"confirmation_id": cfm}, headers=hdrs)
    assert replay.status_code in {409, 422}

    orders = await client.get("/api/v1/orders", headers=hdrs)
    assert orders.status_code == 200
    assert orders.json()["count"] == 1


@pytest.mark.asyncio
async def test_cart_order_isolation_and_cancelled_not_advanced(client: AsyncClient) -> None:
    tok_a = await _new_user_token(client)
    tok_b = await _new_user_token(client)
    ha = {"Authorization": f"Bearer {tok_a}"}
    hb = {"Authorization": f"Bearer {tok_b}"}

    # User A adds item and places TWO orders (cancel first, keep second active)
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=ha)
    cart_b = await client.get("/api/v1/cart", headers=hb)
    assert cart_b.json()["empty"] is True

    prev_a1 = await client.post("/api/v1/orders/preview", json={}, headers=ha)
    ord_a1 = (
        await client.post(
            "/api/v1/orders", json={"confirmation_id": prev_a1.json()["confirmation_id"]}, headers=ha
        )
    ).json()["order_id"]

    cancel_a1 = await client.post(f"/api/v1/orders/{ord_a1}/cancel", json={"reason": "QA"}, headers=ha)
    assert cancel_a1.status_code == 200
    assert cancel_a1.json()["status"] == "CANCELLED"

    # Place a second active order for User A and one for User B
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=ha)
    prev_a2 = await client.post("/api/v1/orders/preview", json={}, headers=ha)
    ord_a2 = (
        await client.post(
            "/api/v1/orders", json={"confirmation_id": prev_a2.json()["confirmation_id"]}, headers=ha
        )
    ).json()["order_id"]

    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=hb)
    prev_b = await client.post("/api/v1/orders/preview", json={}, headers=hb)
    ord_b = (
        await client.post(
            "/api/v1/orders", json={"confirmation_id": prev_b.json()["confirmation_id"]}, headers=hb
        )
    ).json()["order_id"]

    # User B must not see User A's orders
    orders_b = (await client.get("/api/v1/orders", headers=hb)).json()["orders"]
    assert [o["order_id"] for o in orders_b] == [ord_b]

    # Advance User A's simulator 5 times; cancelled order A1 MUST remain CANCELLED
    for _ in range(5):
        await client.post("/api/v1/simulator/tick", headers=ha)

    a1_after = (await client.get(f"/api/v1/orders/{ord_a1}", headers=ha)).json()["status"]
    a2_after = (await client.get(f"/api/v1/orders/{ord_a2}", headers=ha)).json()["status"]
    b_after = (await client.get(f"/api/v1/orders/{ord_b}", headers=hb)).json()["status"]
    assert a1_after == "CANCELLED"
    assert a2_after == "DELIVERED"
    assert b_after == "PLACED"

