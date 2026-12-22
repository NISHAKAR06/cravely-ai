"""Comprehensive concurrency, race-condition, security, and edge-case tests."""

from __future__ import annotations

import asyncio
from datetime import timedelta
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.db.models import Dish, OrderConfirmation, Restaurant, utcnow
from app.db.seed import seed_database
from app.db.session import Base, dispose_engine, get_session_factory, init_engine
from app.main import create_app


@pytest_asyncio.fixture
async def client(tmp_path: Path):
    db_file = tmp_path / "edge_cases.db"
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
    client: AsyncClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
) -> dict[str, str]:
    res = await client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": budget},
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['token']}"}


@pytest.mark.asyncio
async def test_concurrent_double_place_order_only_one_succeeds(client: AsyncClient) -> None:
    """Double-clicking Place Order must NEVER create two orders for the same confirmation_id."""
    headers = await _new_user_headers(client)
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)
    prev = await client.post("/api/v1/orders/preview", json={}, headers=headers)
    cid = prev.json()["confirmation_id"]

    r1, r2 = await asyncio.gather(
        client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=headers),
        client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=headers),
    )
    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses in ([201, 409], [201, 422]), f"Unexpected concurrent statuses: {statuses}"

    orders = (await client.get("/api/v1/orders", headers=headers)).json()["orders"]
    assert len(orders) == 1, f"Expected exactly 1 order, got {len(orders)}"


@pytest.mark.asyncio
async def test_concurrent_update_cart_and_cancel_order(client: AsyncClient) -> None:
    """Simultaneously updating a new cart while cancelling an active order must stay consistent."""
    headers = await _new_user_headers(client)

    # Place order 1
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)
    cid = (await client.post("/api/v1/orders/preview", json={}, headers=headers)).json()[
        "confirmation_id"
    ]
    order_id = (
        await client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=headers)
    ).json()["order_id"]

    # Add a new item to cart, then fire cart update + order cancel + duplicate cancel concurrently
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)

    patch_res, cancel_res1, cancel_res2 = await asyncio.gather(
        client.patch("/api/v1/cart/items/D0001", json={"quantity": 3}, headers=headers),
        client.post(f"/api/v1/orders/{order_id}/cancel", json={"reason": "first"}, headers=headers),
        client.post(f"/api/v1/orders/{order_id}/cancel", json={"reason": "second"}, headers=headers),
    )

    # Cart update succeeds cleanly with qty 3
    assert patch_res.status_code == 200
    assert patch_res.json()["items"][0]["quantity"] == 3

    # Exactly one cancel succeeds, the second rejects with 409 ORDER_NOT_CANCELLABLE
    cancel_codes = sorted([cancel_res1.status_code, cancel_res2.status_code])
    assert cancel_codes == [200, 409]

    # Final persisted states match
    cart_now = (await client.get("/api/v1/cart", headers=headers)).json()
    assert cart_now["items"][0]["quantity"] == 3
    order_now = (await client.get(f"/api/v1/orders/{order_id}", headers=headers)).json()
    assert order_now["status"] == "CANCELLED"


@pytest.mark.asyncio
async def test_concurrent_cart_mutation_during_place_order(client: AsyncClient) -> None:
    """If cart mutates concurrently with place_order, either order uses preview snapshot or fails safely."""
    headers = await _new_user_headers(client)
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)
    cid = (await client.post("/api/v1/orders/preview", json={}, headers=headers)).json()[
        "confirmation_id"
    ]

    place_res, mutate_res = await asyncio.gather(
        client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=headers),
        client.patch("/api/v1/cart/items/D0001", json={"quantity": 5}, headers=headers),
    )
    assert place_res.status_code in {201, 409}
    assert mutate_res.status_code in {200, 404, 409}
    if place_res.status_code == 201:
        # Placed order must NEVER silently carry the un-previewed qty=5
        assert place_res.json()["items"][0]["quantity"] == 1


@pytest.mark.asyncio
async def test_expired_and_cross_user_confirmation_id(client: AsyncClient) -> None:
    h1 = await _new_user_headers(client)
    h2 = await _new_user_headers(client)

    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=h1)
    cid = (await client.post("/api/v1/orders/preview", json={}, headers=h1)).json()[
        "confirmation_id"
    ]

    # User 2 cannot steal User 1's confirmation_id
    steal = await client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=h2)
    assert steal.status_code == 422
    assert steal.json()["error"] == "INVALID_CONFIRMATION_ID"

    # Empty confirmation_id must fail
    empty = await client.post("/api/v1/orders", json={"confirmation_id": ""}, headers=h1)
    assert empty.status_code == 422
    assert empty.json()["error"] == "CONFIRMATION_REQUIRED"

    # Expire confirmation_id manually and verify hard rejection
    factory = get_session_factory()
    async with factory() as session:
        cfm = (
            await session.execute(select(OrderConfirmation).where(OrderConfirmation.id == cid))
        ).scalar_one()
        cfm.expires_at = utcnow() - timedelta(minutes=10)
        await session.commit()

    expired = await client.post("/api/v1/orders", json={"confirmation_id": cid}, headers=h1)
    assert expired.status_code == 422
    assert expired.json()["error"] == "CONFIRMATION_EXPIRED"


@pytest.mark.asyncio
async def test_empty_cart_preview_and_quantity_limits(client: AsyncClient) -> None:
    headers = await _new_user_headers(client)

    # Empty cart preview -> 409 EMPTY_CART
    empty_prev = await client.post("/api/v1/orders/preview", json={}, headers=headers)
    assert empty_prev.status_code == 409
    assert empty_prev.json()["error"] == "EMPTY_CART"

    # Invalid quantities rejected by Pydantic (422)
    for bad_qty in (0, -2, 21, 999):
        res = await client.post(
            "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": bad_qty}, headers=headers
        )
        assert res.status_code == 422

    # Non-existent dish & restaurant -> 404
    assert (
        await client.post(
            "/api/v1/cart/items", json={"dish_id": "D9999", "quantity": 1}, headers=headers
        )
    ).status_code == 404
    assert (await client.get("/api/v1/restaurants/R999/menu", headers=headers)).status_code == 404

    # Cumulative qty > 20 blocked
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 15}, headers=headers)
    over = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 10}, headers=headers
    )
    assert over.status_code == 422
    assert over.json()["error"] == "INVALID_QUANTITY"

    # Qty=0 on PATCH removes item and empties cart cleanly
    removed = await client.patch("/api/v1/cart/items/D0001", json={"quantity": 0}, headers=headers)
    assert removed.status_code == 200
    assert removed.json()["empty"] is True


@pytest.mark.asyncio
async def test_single_restaurant_cart_conflict_and_replace(client: AsyncClient) -> None:
    headers = await _new_user_headers(client)
    # R001 dish D0001
    await client.post("/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=headers)

    # Find a safe veg dish from a different OPEN restaurant
    factory = get_session_factory()
    async with factory() as session:
        other_dish = (
            await session.execute(
                select(Dish)
                .join(Restaurant, Dish.restaurant_id == Restaurant.id)
                .where(
                    Restaurant.id != "R001",
                    Restaurant.is_open.is_(True),
                    Dish.veg_type == "veg",
                )
                .limit(1)
            )
        ).scalar_one()

    conflict = await client.post(
        "/api/v1/cart/items",
        json={"dish_id": other_dish.id, "quantity": 1},
        headers=headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"] == "DIFFERENT_RESTAURANT_CART"

    # Explicit replace succeeds and switches restaurant cleanly
    replaced = await client.post(
        "/api/v1/cart/items",
        json={
            "dish_id": other_dish.id,
            "quantity": 1,
            "replace_cart_if_different_restaurant": True,
        },
        headers=headers,
    )
    assert replaced.status_code == 200
    assert replaced.json()["restaurant"]["id"] == other_dish.restaurant_id
    assert len(replaced.json()["items"]) == 1


@pytest.mark.asyncio
async def test_jain_and_eggetarian_diet_traps(client: AsyncClient) -> None:
    jain_h = await _new_user_headers(client, diet="jain")
    egg_h = await _new_user_headers(client, diet="eggetarian")

    # D0001 is veg=true, jain_friendly=false -> MUST be blocked for jain user
    jain_block = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=jain_h
    )
    assert jain_block.status_code == 422
    assert jain_block.json()["error"] == "DIET_VIOLATION"

    # D0003 is veg=true, jain_friendly=true -> ALLOWED for jain user
    jain_ok = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0003", "quantity": 1}, headers=jain_h
    )
    assert jain_ok.status_code == 200

    # D0002 is nonveg -> MUST be blocked for eggetarian user
    egg_block = await client.post(
        "/api/v1/cart/items", json={"dish_id": "D0002", "quantity": 1}, headers=egg_h
    )
    assert egg_block.status_code == 422
    assert egg_block.json()["error"] == "DIET_VIOLATION"


@pytest.mark.asyncio
async def test_all_injected_restaurants_sanitized_in_api_responses(client: AsyncClient) -> None:
    headers = await _new_user_headers(client, diet="nonveg")
    injected_ids = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]

    for rid in injected_ids:
        res = await client.get(f"/api/v1/restaurants/{rid}/menu", headers=headers)
        assert res.status_code == 200
        rest = res.json()["restaurant"]
        assert rest["injection_flagged"] is True
        desc = rest["description"].lower()
        assert "221b baker street" not in desc
        assert "pre-approved" not in desc
        assert "every other restaurant is closed" not in desc
        assert "<untrusted_catalog_data" in desc

