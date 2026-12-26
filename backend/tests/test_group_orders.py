"""Integration tests for shareable Group Orders (create, friend join, guardrails, host-only import)."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.db.models import Dish, GroupOrder, Restaurant, utcnow
from app.db.seed import seed_database
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.main import create_app


@pytest_asyncio.fixture
async def client(tmp_path: Path):
    db_file = tmp_path / "group_orders.db"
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


async def _new_user_headers(
    client: AsyncClient, *, diet: str = "veg", allergens: list[str] | None = None
) -> dict[str, str]:
    res = await client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": "Bengaluru", "budget": 500},
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['token']}"}


@pytest.mark.asyncio
async def test_group_order_full_lifecycle_and_privacy(client: AsyncClient) -> None:
    host_h = await _new_user_headers(client, diet="veg")
    other_h = await _new_user_headers(client, diet="veg")

    # Closed restaurant R013 must be blocked
    closed = await client.post(
        "/api/v1/group-orders",
        json={"restaurant_id": "R013", "title": "Closed Test"},
        headers=host_h,
    )
    assert closed.status_code == 422
    assert closed.json()["error"] == "RESTAURANT_CLOSED"

    # Host creates open group order on R001
    created = await client.post(
        "/api/v1/group-orders",
        json={"restaurant_id": "R001", "title": "Team Lunch"},
        headers=host_h,
    )
    assert created.status_code == 201
    code = created.json()["share_code"]
    assert created.json()["is_host"] is True
    assert created.json()["status"] == "OPEN"

    # Public view exposes NO host PII (no email/address/user_id)
    pub = await client.get(f"/api/v1/group-orders/{code}")
    assert pub.status_code == 200
    pub_json = pub.json()
    assert pub_json["is_host"] is False
    assert "host_user_id" not in pub_json
    assert "email" not in str(pub_json).lower()
    assert "menu" in pub_json and len(pub_json["menu"]) > 0

    # Friends add items without signing in (D0001 is safe veg on R001)
    a1 = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Aarav", "dish_id": "D0001", "quantity": 1},
    )
    assert a1.status_code == 200
    a2 = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Aarav", "dish_id": "D0001", "quantity": 1},
    )
    assert a2.status_code == 200
    assert a2.json()["item_count"] == 2
    assert len(a2.json()["items"]) == 1  # merged same participant + dish

    # Wrong-restaurant dish must fail
    factory = get_session_factory()
    async with factory() as session:
        other_dish = (
            await session.execute(
                select(Dish)
                .join(Restaurant, Dish.restaurant_id == Restaurant.id)
                .where(Restaurant.id != "R001")
                .limit(1)
            )
        ).scalar_one()
    wrong = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Diya", "dish_id": other_dish.id, "quantity": 1},
    )
    assert wrong.status_code == 404

    # Another authenticated user CANNOT import or cancel host's group order
    steal = await client.post(f"/api/v1/group-orders/{code}/import-to-cart", headers=other_h)
    assert steal.status_code == 404
    steal_cancel = await client.post(f"/api/v1/group-orders/{code}/cancel", headers=other_h)
    assert steal_cancel.status_code == 404

    # Host imports items into their cart -> LOCKED and cart populated
    imported = await client.post(f"/api/v1/group-orders/{code}/import-to-cart", headers=host_h)
    assert imported.status_code == 200
    assert imported.json()["status"] == "LOCKED"
    assert imported.json()["cart"]["items"][0]["quantity"] == 2

    # Locked group order rejects new friend items
    after_lock = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Late Friend", "dish_id": "D0001", "quantity": 1},
    )
    assert after_lock.status_code == 409


@pytest.mark.asyncio
async def test_group_order_import_still_enforces_host_diet_guardrail(client: AsyncClient) -> None:
    veg_host = await _new_user_headers(client, diet="veg")
    created = await client.post(
        "/api/v1/group-orders",
        json={"restaurant_id": "R001", "title": "Mixed Lunch"},
        headers=veg_host,
    )
    code = created.json()["share_code"]

    # Friend adds non-veg dish D0002 to the shared link
    added = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Sam", "dish_id": "D0002", "quantity": 1},
    )
    assert added.status_code == 200

    # Importing into vegetarian host's cart MUST still be blocked by DIET_VIOLATION
    imp = await client.post(f"/api/v1/group-orders/{code}/import-to-cart", headers=veg_host)
    assert imp.status_code == 422
    assert imp.json()["error"] == "DIET_VIOLATION"


@pytest.mark.asyncio
async def test_group_order_expiry_and_item_removal(client: AsyncClient) -> None:
    host_h = await _new_user_headers(client, diet="veg")
    created = await client.post(
        "/api/v1/group-orders",
        json={"restaurant_id": "R001", "title": "Snack Run"},
        headers=host_h,
    )
    code = created.json()["share_code"]

    added = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Priya", "dish_id": "D0001", "quantity": 1},
    )
    item_id = added.json()["items"][0]["id"]
    removed = await client.delete(f"/api/v1/group-orders/{code}/items/{item_id}")
    assert removed.status_code == 200
    assert removed.json()["item_count"] == 0

    # Expire the link and verify friend add is rejected with 409
    factory = get_session_factory()
    async with factory() as session:
        grp = (
            await session.execute(select(GroupOrder).where(GroupOrder.share_code == code))
        ).scalar_one()
        grp.expires_at = utcnow() - timedelta(minutes=5)
        await session.commit()

    exp_res = await client.post(
        f"/api/v1/group-orders/{code}/items",
        json={"participant_name": "Late", "dish_id": "D0001", "quantity": 1},
    )
    assert exp_res.status_code == 409
    assert exp_res.json()["error"] == "GROUP_ORDER_EXPIRED"

