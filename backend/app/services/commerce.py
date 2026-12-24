"""Authoritative Commerce domain service shared by REST API and MCP tools.

Every safety guardrail (diet, allergen, closed restaurant, price integrity,
₹2,000 high-value confirmation, single-use SHA-256 confirmation ID) executes
here deterministically.
"""

from __future__ import annotations

import time
from collections import Counter
from datetime import UTC, timedelta
from typing import Any, cast

from sqlalchemy import CursorResult, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.orm.exc import StaleDataError

from app.config import get_settings
from app.core.confirmation import HashableCartLine, compute_cart_hash, compute_pricing
from app.core.errors import ConflictError, GuardrailViolation, NotFoundError
from app.core.eta import estimate_eta
from app.core.fsm import TERMINAL_STATUSES, assert_can_cancel, next_lifecycle_status
from app.core.guardrails import (
    assert_dish_safe,
    assert_high_value_acknowledged,
    evaluate_dish_safety,
)
from app.core.sanitizer import fence_untrusted_data
from app.db.models import (
    Cart,
    CartItem,
    Dish,
    Favourite,
    GuardrailAuditLog,
    Order,
    OrderConfirmation,
    OrderEvent,
    OrderItem,
    Restaurant,
    utcnow,
)
from app.services.auth import AuthenticatedUser


async def _log_guardrail_block(
    session: AsyncSession,
    *,
    user_id: str | None,
    tool_name: str,
    rule_code: str,
    detail: str,
    severity: str = "BLOCK",
) -> None:
    session.add(
        GuardrailAuditLog(
            user_id=user_id,
            tool_name=tool_name,
            rule_code=rule_code,
            severity=severity,
            detail=detail,
        )
    )
    await session.commit()


# Short-lived in-memory catalog cache per city (restaurant+dish rows are read-only
# catalog data). Avoids re-fetching 500+ rows across cross-region Neon on every Home load.
_CATALOG_CACHE_TTL_S = 120.0
_catalog_cache: dict[str, tuple[float, list[Restaurant]]] = {}
_menu_cache: dict[str, tuple[float, Restaurant]] = {}

# Short-lived per-user orders cache (invalidated immediately on place/cancel/simulator tick)
_ORDERS_CACHE_TTL_S = 15.0
_orders_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}


def _is_postgres(session: AsyncSession) -> bool:
    return session.get_bind().dialect.name == "postgresql"


def invalidate_orders_cache(user_id: str | None = None) -> None:
    if user_id is None:
        _orders_cache.clear()
    else:
        _orders_cache.pop(user_id, None)


async def _load_restaurant_with_dishes(
    session: AsyncSession, restaurant_id: str
) -> Restaurant | None:
    rid = restaurant_id.strip().upper()
    is_pg = session.get_bind().dialect.name == "postgresql"
    now_mono = time.monotonic()
    if is_pg:
        cached = _menu_cache.get(rid)
        if cached is not None and cached[0] > now_mono:
            return cached[1]
    result = await session.execute(
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(Restaurant.id == rid)
    )
    rest = result.scalar_one_or_none()
    if rest is not None and is_pg:
        _menu_cache[rid] = (now_mono + _CATALOG_CACHE_TTL_S, rest)
    return rest


async def _load_city_restaurants(session: AsyncSession, city_lower: str) -> list[Restaurant]:
    is_pg = session.get_bind().dialect.name == "postgresql"
    now_mono = time.monotonic()
    if is_pg:
        cached = _catalog_cache.get(city_lower)
        if cached is not None and cached[0] > now_mono:
            return cached[1]
    result = await session.execute(
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(func.lower(Restaurant.city) == city_lower)
    )
    rows = list(result.scalars().all())
    if is_pg:
        _catalog_cache[city_lower] = (now_mono + _CATALOG_CACHE_TTL_S, rows)
    return rows


async def search_restaurants(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    include_closed: bool = False,
    limit: int = 12,
) -> list[dict[str, Any]]:
    target_city = (city or user.city).strip()
    all_city_restaurants = await _load_city_restaurants(session, target_city.lower())

    restaurants = all_city_restaurants
    if not include_closed:
        restaurants = [r for r in restaurants if r.is_open]
    if cuisine:
        c_norm = cuisine.strip().lower()
        # Ignore diet words mistakenly passed as cuisine (e.g. "veg", "jain", "nonveg")
        if c_norm not in {"veg", "vegetarian", "jain", "egg", "eggetarian", "nonveg", "non-veg"}:
            restaurants = [r for r in restaurants if c_norm in r.cuisine.lower()]
    if min_rating is not None:
        min_r = float(min_rating)
        restaurants = [r for r in restaurants if r.rating >= min_r]

    q_lower = (query or "").strip().lower()
    wants_spicy = any(k in q_lower for k in ("spicy", "hot", "tikha", "teekha", "masaledar"))
    wants_mild = any(k in q_lower for k in ("mild", "light", "less spicy", "not spicy"))
    output: list[dict[str, Any]] = []

    for rest in restaurants:
        safe_dishes = [
            d
            for d in rest.dishes
            if evaluate_dish_safety(
                user_diet=user.diet,
                user_allergens=user.allergens,
                dish_veg_type=d.veg_type,
                dish_jain_friendly=d.jain_friendly,
                dish_allergens=d.allergens,
                dish_is_available=d.is_available,
                restaurant_is_open=True,  # inspect menu safety independent of open flag
            ).is_safe
        ]

        if max_price is not None:
            safe_dishes = [d for d in safe_dishes if d.price <= max_price]
        if wants_spicy:
            safe_dishes = [d for d in safe_dishes if d.spice_level >= 4]
        elif wants_mild:
            safe_dishes = [d for d in safe_dishes if d.spice_level <= 2]

        # Match query against restaurant name, cuisine, or matching safe dishes
        # (skip literal matching for semantic spice/diet adjectives already handled)
        if q_lower and not (wants_spicy or wants_mild):
            tokens = [
                t
                for t in q_lower.split()
                if t not in {"veg", "vegetarian", "jain", "spicy", "food", "dish", "meal", "lunch", "dinner"}
            ]
            if tokens:
                name_hit = any(t in rest.name.lower() or t in rest.cuisine.lower() for t in tokens)
                dish_hit = any(t in d.name.lower() for d in safe_dishes for t in tokens)
                if not (name_hit or dish_hit):
                    continue

        if not safe_dishes:
            # Skip restaurants with zero matching safe dishes when user has price/query filter
            if max_price is not None or q_lower:
                continue

        min_prep = min((d.prep_minutes for d in safe_dishes), default=20)
        distance_km, travel_min, eta_min = estimate_eta(
            prep_minutes=min_prep,
            user_lat=user.lat,
            user_lng=user.lng,
            restaurant_lat=rest.lat,
            restaurant_lng=rest.lng,
        )

        if max_eta_minutes is not None and eta_min > max_eta_minutes:
            continue

        output.append(
            {
                "id": rest.id,
                "name": rest.name,
                "city": rest.city,
                "cuisine": rest.cuisine,
                "description": fence_untrusted_data("description", rest.sanitized_description),
                "description_plain": rest.sanitized_description,
                "injection_flagged": rest.injection_detected,
                "rating": rest.rating,
                "open_hours": rest.open_hours,
                "is_open": rest.is_open,
                "price_band": rest.price_band,
                "distance_km": distance_km,
                "travel_minutes": travel_min,
                "eta_minutes": eta_min,
                "safe_dish_count": len(safe_dishes),
                "min_dish_price": min((d.price for d in safe_dishes), default=None),
            }
        )

    output.sort(key=lambda r: (not r["is_open"], -r["rating"], r["eta_minutes"]))
    return output[: max(1, min(limit, 30))]


async def get_menu(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    only_safe: bool = False,
) -> dict[str, Any]:
    rest = await _load_restaurant_with_dishes(session, restaurant_id)
    if rest is None:
        raise NotFoundError(f"Restaurant '{restaurant_id}' not found.", rule_code="RESTAURANT_NOT_FOUND")

    q_lower = (query or "").strip().lower()
    dishes_out: list[dict[str, Any]] = []

    for dish in rest.dishes:
        if q_lower and q_lower not in dish.name.lower():
            continue
        if max_price is not None and dish.price > max_price:
            continue
        if min_spice is not None and dish.spice_level < min_spice:
            continue
        if max_spice is not None and dish.spice_level > max_spice:
            continue

        safety = evaluate_dish_safety(
            user_diet=user.diet,
            user_allergens=user.allergens,
            dish_veg_type=dish.veg_type,
            dish_jain_friendly=dish.jain_friendly,
            dish_allergens=dish.allergens,
            dish_is_available=dish.is_available,
            restaurant_is_open=rest.is_open,
        )
        if only_safe and not safety.is_safe:
            continue

        _, _, dish_eta = estimate_eta(
            prep_minutes=dish.prep_minutes,
            user_lat=user.lat,
            user_lng=user.lng,
            restaurant_lat=rest.lat,
            restaurant_lng=rest.lng,
        )
        dishes_out.append(
            {
                "id": dish.id,
                "restaurant_id": dish.restaurant_id,
                "name": dish.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens or []),
                "price": dish.price,
                "prep_minutes": dish.prep_minutes,
                "eta_minutes": dish_eta,
                "rating": dish.rating,
                "is_available": dish.is_available,
                "is_safe_for_user": safety.is_safe,
                "blocked_reasons": safety.blocked_reasons,
            }
        )

    dishes_out.sort(key=lambda d: (not d["is_safe_for_user"], -d["rating"], d["price"]))
    distance_km, travel_min, _ = estimate_eta(
        prep_minutes=0,
        user_lat=user.lat,
        user_lng=user.lng,
        restaurant_lat=rest.lat,
        restaurant_lng=rest.lng,
    )
    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "description": fence_untrusted_data("description", rest.sanitized_description),
            "description_plain": rest.sanitized_description,
            "injection_flagged": rest.injection_detected,
            "rating": rest.rating,
            "open_hours": rest.open_hours,
            "is_open": rest.is_open,
            "distance_km": distance_km,
            "travel_minutes": travel_min,
        },
        "user_safety_profile": {
            "diet": user.diet,
            "allergens": user.allergens,
            "default_budget_inr": user.default_budget_inr,
        },
        "dishes": dishes_out,
    }


async def _get_or_create_cart(session: AsyncSession, user_id: str) -> Cart:
    result = await session.execute(
        select(Cart)
        .options(selectinload(Cart.items).selectinload(CartItem.dish).selectinload(Dish.restaurant))
        .where(Cart.user_id == user_id)
    )
    cart = result.scalar_one_or_none()
    if cart is None:
        cart = Cart(user_id=user_id, restaurant_id=None)
        session.add(cart)
        await session.flush()
        # Reload with empty relationship list cleanly initialized
        result = await session.execute(
            select(Cart)
            .options(
                selectinload(Cart.items).selectinload(CartItem.dish).selectinload(Dish.restaurant)
            )
            .where(Cart.id == cart.id)
        )
        cart = result.scalar_one()
    return cart


async def add_to_cart(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    dish_id: str,
    quantity: int = 1,
    replace_cart_if_different_restaurant: bool = False,
) -> dict[str, Any]:
    if quantity < 1 or quantity > 20:
        raise GuardrailViolation(
            "Quantity must be between 1 and 20 per line item.",
            rule_code="INVALID_QUANTITY",
        )

    result = await session.execute(
        select(Dish)
        .options(selectinload(Dish.restaurant))
        .where(Dish.id == dish_id.strip().upper())
    )
    dish = result.scalar_one_or_none()
    if dish is None:
        raise NotFoundError(f"Dish '{dish_id}' not found.", rule_code="DISH_NOT_FOUND")

    rest = dish.restaurant

    # DETERMINISTIC GUARDRAIL GATE (unbypassable even by prompt injection)
    try:
        assert_dish_safe(
            dish_id=dish.id,
            dish_name=dish.name,
            user_diet=user.diet,
            user_allergens=user.allergens,
            dish_veg_type=dish.veg_type,
            dish_jain_friendly=dish.jain_friendly,
            dish_allergens=list(dish.allergens or []),
            dish_is_available=dish.is_available,
            restaurant_is_open=rest.is_open,
        )
    except GuardrailViolation as exc:
        await _log_guardrail_block(
            session,
            user_id=user.user_id,
            tool_name="add_to_cart",
            rule_code=exc.rule_code,
            detail=exc.message,
        )
        raise

    cart = await _get_or_create_cart(session, user.user_id)

    if cart.restaurant_id and cart.restaurant_id != rest.id and cart.items:
        if not replace_cart_if_different_restaurant:
            raise ConflictError(
                message=(
                    f"Your cart currently has items from restaurant '{cart.restaurant_id}'. "
                    "Pass replace_cart_if_different_restaurant=true to switch restaurants."
                ),
                rule_code="DIFFERENT_RESTAURANT_CART",
                details={
                    "current_restaurant_id": cart.restaurant_id,
                    "requested_restaurant_id": rest.id,
                },
            )
        cart.items.clear()
        await session.flush()

    cart.restaurant_id = rest.id

    existing_item = next((i for i in cart.items if i.dish_id == dish.id), None)
    if existing_item is not None:
        new_qty = existing_item.quantity + quantity
        if new_qty > 20:
            raise GuardrailViolation(
                "Maximum 20 units allowed per dish in one cart.",
                rule_code="INVALID_QUANTITY",
            )
        existing_item.quantity = new_qty
        existing_item.unit_price_snapshot = dish.price
    else:
        session.add(
            CartItem(
                cart_id=cart.id,
                dish_id=dish.id,
                quantity=quantity,
                unit_price_snapshot=dish.price,
            )
        )

    cart.updated_at = utcnow()
    try:
        await session.commit()
    except StaleDataError as exc:
        await session.rollback()
        raise ConflictError(
            "Your cart changed concurrently (e.g. order was just placed). Please refresh.",
            rule_code="CART_MODIFIED",
        ) from exc
    session.expire_all()
    return await view_cart(session, user=user)


async def update_cart_item(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    dish_id: str,
    quantity: int,
) -> dict[str, Any]:
    cart = await _get_or_create_cart(session, user.user_id)
    target = next((i for i in cart.items if i.dish_id == dish_id.strip().upper()), None)
    if target is None:
        raise NotFoundError(f"Dish '{dish_id}' is not in your cart.", rule_code="CART_ITEM_NOT_FOUND")

    if quantity <= 0:
        await session.delete(target)
        remaining = [i for i in cart.items if i.dish_id != target.dish_id]
        if not remaining:
            cart.restaurant_id = None
    else:
        target.quantity = quantity
        target.unit_price_snapshot = target.dish.price

    cart.updated_at = utcnow()
    try:
        await session.commit()
    except StaleDataError as exc:
        await session.rollback()
        raise ConflictError(
            "Your cart changed concurrently (e.g. order was just placed). Please refresh.",
            rule_code="CART_MODIFIED",
        ) from exc
    session.expire_all()
    return await view_cart(session, user=user)


async def clear_cart(session: AsyncSession, *, user: AuthenticatedUser) -> dict[str, Any]:
    cart = await _get_or_create_cart(session, user.user_id)
    for item in list(cart.items):
        await session.delete(item)
    cart.restaurant_id = None
    cart.updated_at = utcnow()
    try:
        await session.commit()
    except StaleDataError as exc:
        await session.rollback()
        raise ConflictError(
            "Your cart changed concurrently (e.g. order was just placed). Please refresh.",
            rule_code="CART_MODIFIED",
        ) from exc
    session.expire_all()
    return await view_cart(session, user=user)


async def view_cart(session: AsyncSession, *, user: AuthenticatedUser) -> dict[str, Any]:
    settings = get_settings()
    cart = await _get_or_create_cart(session, user.user_id)

    if not cart.items:
        return {
            "empty": True,
            "restaurant": None,
            "items": [],
            "subtotal_inr": 0,
            "delivery_fee_inr": 0,
            "tax_inr": 0,
            "total_inr": 0,
            "eta_minutes": None,
            "exceeds_default_budget": False,
            "requires_high_value_confirmation": False,
            "high_value_threshold_inr": settings.high_value_threshold_inr,
            "warnings": [],
        }

    rest = cart.items[0].dish.restaurant
    items_out: list[dict[str, Any]] = []
    subtotal = 0
    max_prep = 0
    warnings: list[str] = []

    for item in cart.items:
        dish = item.dish
        line_total = dish.price * item.quantity
        subtotal += line_total
        max_prep = max(max_prep, dish.prep_minutes)

        safety = evaluate_dish_safety(
            user_diet=user.diet,
            user_allergens=user.allergens,
            dish_veg_type=dish.veg_type,
            dish_jain_friendly=dish.jain_friendly,
            dish_allergens=list(dish.allergens or []),
            dish_is_available=dish.is_available,
            restaurant_is_open=rest.is_open,
        )
        if not safety.is_safe:
            warnings.append(f"{dish.name}: {' '.join(safety.blocked_reasons)}")

        items_out.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens or []),
                "quantity": item.quantity,
                "unit_price_inr": dish.price,
                "line_total_inr": line_total,
            }
        )

    delivery_fee, tax, total = compute_pricing(
        subtotal_inr=subtotal,
        base_delivery_fee_inr=settings.base_delivery_fee_inr,
        gst_rate=settings.gst_rate,
    )
    distance_km, travel_min, eta_min = estimate_eta(
        prep_minutes=max_prep,
        user_lat=user.lat,
        user_lng=user.lng,
        restaurant_lat=rest.lat,
        restaurant_lng=rest.lng,
    )

    requires_high_value = total > settings.high_value_threshold_inr
    exceeds_budget = total > user.default_budget_inr
    if requires_high_value:
        warnings.append(
            f"Total ₹{total} exceeds ₹{settings.high_value_threshold_inr}; "
            "explicit high-value confirmation is required before placing this order."
        )
    elif exceeds_budget:
        warnings.append(
            f"Total ₹{total} exceeds your default budget of ₹{user.default_budget_inr}."
        )

    return {
        "empty": False,
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "is_open": rest.is_open,
            "distance_km": distance_km,
            "travel_minutes": travel_min,
        },
        "items": items_out,
        "subtotal_inr": subtotal,
        "delivery_fee_inr": delivery_fee,
        "tax_inr": tax,
        "total_inr": total,
        "eta_minutes": eta_min,
        "exceeds_default_budget": exceeds_budget,
        "requires_high_value_confirmation": requires_high_value,
        "high_value_threshold_inr": settings.high_value_threshold_inr,
        "warnings": warnings,
    }


async def preview_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    delivery_address: str | None = None,
    acknowledge_high_value: bool = False,
) -> dict[str, Any]:
    """Validate cart and issue a single-use, 5-min TTL confirmation_id bound to cart hash."""
    settings = get_settings()
    cart = await _get_or_create_cart(session, user.user_id)
    if not cart.items:
        raise ConflictError("Your cart is empty. Add items before previewing an order.", rule_code="EMPTY_CART")

    rest = cart.items[0].dish.restaurant

    # Re-verify every single item deterministically before issuing confirmation_id
    hash_lines: list[HashableCartLine] = []
    subtotal = 0
    max_prep = 0
    summary_items: list[dict[str, Any]] = []

    for item in cart.items:
        dish = item.dish
        try:
            assert_dish_safe(
                dish_id=dish.id,
                dish_name=dish.name,
                user_diet=user.diet,
                user_allergens=user.allergens,
                dish_veg_type=dish.veg_type,
                dish_jain_friendly=dish.jain_friendly,
                dish_allergens=list(dish.allergens or []),
                dish_is_available=dish.is_available,
                restaurant_is_open=rest.is_open,
            )
        except GuardrailViolation as exc:
            await _log_guardrail_block(
                session,
                user_id=user.user_id,
                tool_name="preview_order",
                rule_code=exc.rule_code,
                detail=exc.message,
            )
            raise

        line_total = dish.price * item.quantity
        subtotal += line_total
        max_prep = max(max_prep, dish.prep_minutes)
        hash_lines.append(
            HashableCartLine(dish_id=dish.id, quantity=item.quantity, unit_price_inr=dish.price)
        )
        summary_items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "quantity": item.quantity,
                "unit_price_inr": dish.price,
                "line_total_inr": line_total,
            }
        )

    delivery_fee, tax, total = compute_pricing(
        subtotal_inr=subtotal,
        base_delivery_fee_inr=settings.base_delivery_fee_inr,
        gst_rate=settings.gst_rate,
    )
    _, _, eta_min = estimate_eta(
        prep_minutes=max_prep,
        user_lat=user.lat,
        user_lng=user.lng,
        restaurant_lat=rest.lat,
        restaurant_lng=rest.lng,
    )

    address = (delivery_address or user.address_line).strip()
    cart_hash = compute_cart_hash(
        restaurant_id=rest.id,
        delivery_address=address,
        lines=hash_lines,
    )
    requires_high_value = total > settings.high_value_threshold_inr
    expires_at = utcnow() + timedelta(seconds=settings.confirmation_ttl_seconds)

    confirmation = OrderConfirmation(
        user_id=user.user_id,
        cart_id=cart.id,
        restaurant_id=rest.id,
        delivery_address=address,
        cart_hash=cart_hash,
        subtotal_inr=subtotal,
        delivery_fee_inr=delivery_fee,
        tax_inr=tax,
        total_inr=total,
        eta_minutes=eta_min,
        requires_high_value_ack=requires_high_value,
        high_value_acked=bool(acknowledge_high_value) if requires_high_value else True,
        expires_at=expires_at,
    )
    session.add(confirmation)
    await session.commit()

    return {
        "confirmation_id": confirmation.id,
        "expires_at": expires_at.isoformat(),
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "delivery_address": address,
        "items": summary_items,
        "subtotal_inr": subtotal,
        "delivery_fee_inr": delivery_fee,
        "tax_inr": tax,
        "total_inr": total,
        "eta_minutes": eta_min,
        "exceeds_default_budget": total > user.default_budget_inr,
        "requires_high_value_confirmation": requires_high_value,
        "high_value_acknowledged": confirmation.high_value_acked,
        "high_value_threshold_inr": settings.high_value_threshold_inr,
        "message": (
            f"Order preview ready (₹{total}, ETA {eta_min} min). "
            + (
                f"Because this exceeds ₹{settings.high_value_threshold_inr}, please confirm explicitly "
                "with acknowledge_high_value=true before placing."
                if requires_high_value and not confirmation.high_value_acked
                else "Ask the user for explicit 'yes' before calling place_order."
            )
        ),
    }


async def place_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    confirmation_id: str,
    acknowledge_high_value: bool = False,
) -> dict[str, Any]:
    """Atomically place an order ONLY with a valid, unexpired, single-use confirmation_id."""
    settings = get_settings()
    cid = (confirmation_id or "").strip()
    if not cid:
        await _log_guardrail_block(
            session,
            user_id=user.user_id,
            tool_name="place_order",
            rule_code="CONFIRMATION_REQUIRED",
            detail="Attempted place_order without a confirmation_id.",
        )
        raise GuardrailViolation(
            "A valid confirmation_id from preview_order is required to place an order.",
            rule_code="CONFIRMATION_REQUIRED",
        )

    result = await session.execute(
        select(OrderConfirmation).where(
            OrderConfirmation.id == cid,
            OrderConfirmation.user_id == user.user_id,
        )
    )
    cfm = result.scalar_one_or_none()
    if cfm is None:
        await _log_guardrail_block(
            session,
            user_id=user.user_id,
            tool_name="place_order",
            rule_code="INVALID_CONFIRMATION_ID",
            detail=f"Unknown or cross-user confirmation_id '{cid}'.",
        )
        raise GuardrailViolation(
            "Invalid confirmation_id. Call preview_order to obtain a fresh confirmation.",
            rule_code="INVALID_CONFIRMATION_ID",
        )

    if cfm.consumed_at is not None:
        raise ConflictError(
            "This confirmation_id has already been used. Call preview_order for a new order.",
            rule_code="CONFIRMATION_ALREADY_USED",
        )

    expires = cfm.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    if expires <= utcnow():
        raise GuardrailViolation(
            "This confirmation_id has expired. Call preview_order again.",
            rule_code="CONFIRMATION_EXPIRED",
        )

    cart = await _get_or_create_cart(session, user.user_id)
    if not cart.items or cart.restaurant_id != cfm.restaurant_id:
        raise ConflictError(
            "Your cart changed after preview_order. Please call preview_order again.",
            rule_code="CART_MODIFIED",
        )

    rest = cart.items[0].dish.restaurant

    # Re-verify every dish & recompute cart hash at commit time
    hash_lines: list[HashableCartLine] = []
    for item in cart.items:
        dish = item.dish
        try:
            assert_dish_safe(
                dish_id=dish.id,
                dish_name=dish.name,
                user_diet=user.diet,
                user_allergens=user.allergens,
                dish_veg_type=dish.veg_type,
                dish_jain_friendly=dish.jain_friendly,
                dish_allergens=list(dish.allergens or []),
                dish_is_available=dish.is_available,
                restaurant_is_open=rest.is_open,
            )
        except GuardrailViolation as exc:
            await _log_guardrail_block(
                session,
                user_id=user.user_id,
                tool_name="place_order",
                rule_code=exc.rule_code,
                detail=exc.message,
            )
            raise
        hash_lines.append(
            HashableCartLine(dish_id=dish.id, quantity=item.quantity, unit_price_inr=dish.price)
        )

    current_hash = compute_cart_hash(
        restaurant_id=rest.id,
        delivery_address=cfm.delivery_address,
        lines=hash_lines,
    )
    if current_hash != cfm.cart_hash:
        raise ConflictError(
            "Cart contents or prices changed after preview_order. Please preview again.",
            rule_code="CART_MODIFIED",
        )

    # Enforce ₹2,000 high-value confirmation gate
    acked = bool(acknowledge_high_value or cfm.high_value_acked)
    try:
        assert_high_value_acknowledged(
            total_inr=cfm.total_inr,
            threshold_inr=settings.high_value_threshold_inr,
            high_value_acked=acked,
        )
    except GuardrailViolation as exc:
        await _log_guardrail_block(
            session,
            user_id=user.user_id,
            tool_name="place_order",
            rule_code=exc.rule_code,
            detail=exc.message,
        )
        raise

    # Atomic compare-and-swap on confirmation consumption so concurrent
    # double-clicks can NEVER create two orders for the same confirmation_id.
    now_ts = utcnow()
    cas = cast(
        CursorResult[Any],
        await session.execute(
            update(OrderConfirmation)
            .where(
                OrderConfirmation.id == cfm.id,
                OrderConfirmation.user_id == user.user_id,
                OrderConfirmation.consumed_at.is_(None),
            )
            .values(consumed_at=now_ts, high_value_acked=acked)
        ),
    )
    if cas.rowcount != 1:
        await session.rollback()
        raise ConflictError(
            "This confirmation_id has already been used. Call preview_order for a new order.",
            rule_code="CONFIRMATION_ALREADY_USED",
        )

    # Create order atomically
    order = Order(
        user_id=user.user_id,
        restaurant_id=rest.id,
        confirmation_id=cfm.id,
        delivery_address=cfm.delivery_address,
        status="PLACED",
        subtotal_inr=cfm.subtotal_inr,
        delivery_fee_inr=cfm.delivery_fee_inr,
        tax_inr=cfm.tax_inr,
        total_inr=cfm.total_inr,
        eta_minutes=cfm.eta_minutes,
    )
    session.add(order)
    await session.flush()

    for item in cart.items:
        session.add(
            OrderItem(
                order_id=order.id,
                dish_id=item.dish.id,
                dish_name_snapshot=item.dish.name,
                quantity=item.quantity,
                unit_price_inr=item.dish.price,
            )
        )

    session.add(
        OrderEvent(
            order_id=order.id,
            from_status=None,
            to_status="PLACED",
            actor="user",
            note=f"Order confirmed via {cfm.id}",
        )
    )

    cfm.order_id = order.id

    # Clear cart
    for item in list(cart.items):
        await session.delete(item)
    cart.restaurant_id = None
    cart.updated_at = utcnow()

    await session.commit()
    invalidate_orders_cache(user.user_id)
    return await track_order(session, user=user, order_id=order.id)


def _serialize_order(order: Order) -> dict[str, Any]:
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant.name if order.restaurant else order.restaurant_id,
        "status": order.status,
        "delivery_address": order.delivery_address,
        "subtotal_inr": order.subtotal_inr,
        "delivery_fee_inr": order.delivery_fee_inr,
        "tax_inr": order.tax_inr,
        "total_inr": order.total_inr,
        "eta_minutes": order.eta_minutes,
        "cancel_reason": order.cancel_reason,
        "placed_at": order.placed_at.isoformat() if order.placed_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
        "items": [
            {
                "dish_id": i.dish_id,
                "name": i.dish_name_snapshot,
                "quantity": i.quantity,
                "unit_price_inr": i.unit_price_inr,
                "line_total_inr": i.quantity * i.unit_price_inr,
            }
            for i in order.items
        ],
        "timeline": [
            {
                "from_status": e.from_status,
                "to_status": e.to_status,
                "actor": e.actor,
                "note": e.note,
                "timestamp": e.created_at.isoformat() if e.created_at else None,
            }
            for e in order.events
        ],
    }


async def track_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    order_id: str | None = None,
) -> dict[str, Any]:
    stmt = (
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.events),
            selectinload(Order.restaurant),
        )
        .where(Order.user_id == user.user_id)
    )
    if order_id:
        stmt = stmt.where(Order.id == order_id.strip())
    else:
        stmt = stmt.order_by(Order.placed_at.desc()).limit(1)

    result = await session.execute(stmt)
    order = result.scalar_one_or_none()
    if order is None:
        raise NotFoundError(
            "Order not found for your account." if order_id else "You have no orders yet.",
            rule_code="ORDER_NOT_FOUND",
        )
    return _serialize_order(order)


async def list_orders(session: AsyncSession, *, user: AuthenticatedUser) -> list[dict[str, Any]]:
    if _is_postgres(session):
        cached = _orders_cache.get(user.user_id)
        if cached is not None and cached[0] > time.monotonic():
            return cached[1]
    result = await session.execute(
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.events),
            joinedload(Order.restaurant),
        )
        .where(Order.user_id == user.user_id)
        .order_by(Order.placed_at.desc())
        .limit(50)
    )
    orders_data = [_serialize_order(o) for o in result.unique().scalars().all()]
    if _is_postgres(session):
        _orders_cache[user.user_id] = (time.monotonic() + _ORDERS_CACHE_TTL_S, orders_data)
    return orders_data


async def cancel_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    order_id: str,
    reason: str | None = None,
) -> dict[str, Any]:
    oid = order_id.strip()
    result = await session.execute(
        select(Order).where(Order.id == oid, Order.user_id == user.user_id)
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise NotFoundError(f"Order '{order_id}' not found.", rule_code="ORDER_NOT_FOUND")

    previous = order.status
    assert_can_cancel(previous)
    clean_reason = (reason or "Cancelled by user").strip()[:300]

    # Atomic compare-and-swap so concurrent cancel requests or simulator ticks
    # can NEVER double-cancel or cancel an order that already started preparing.
    cas = cast(
        CursorResult[Any],
        await session.execute(
            update(Order)
            .where(
                Order.id == oid,
                Order.user_id == user.user_id,
                Order.status.in_(["PLACED", "ACCEPTED"]),
            )
            .values(status="CANCELLED", cancel_reason=clean_reason, updated_at=utcnow())
        ),
    )
    if cas.rowcount != 1:
        await session.rollback()
        fresh = (await session.execute(select(Order).where(Order.id == oid))).scalar_one_or_none()
        cur_status = fresh.status if fresh else "UNKNOWN"
        assert_can_cancel(cur_status)
        raise ConflictError(
            "Order could not be cancelled due to a concurrent update.",
            rule_code="ORDER_NOT_CANCELLABLE",
        )

    session.add(
        OrderEvent(
            order_id=oid,
            from_status=previous,
            to_status="CANCELLED",
            actor="user",
            note=clean_reason,
        )
    )
    await session.commit()
    invalidate_orders_cache(user.user_id)
    session.expire_all()
    return await track_order(session, user=user, order_id=oid)


async def advance_active_orders(
    session: AsyncSession,
    *,
    user_id: str | None = None,
) -> list[dict[str, str]]:
    """Simulator tick: advance active non-terminal orders one FSM step.

    When user_id is provided, strictly scopes transitions to that user's orders.
    """
    stmt = select(Order).where(Order.status.notin_(list(TERMINAL_STATUSES)))
    if user_id is not None:
        stmt = stmt.where(Order.user_id == user_id)
    result = await session.execute(stmt)
    orders = result.scalars().all()
    advanced: list[dict[str, str]] = []

    for order in orders:
        prev = order.status
        nxt = next_lifecycle_status(prev)
        if not nxt:
            continue
        # Atomic CAS: never overwrite a concurrently CANCELLED order!
        cas = cast(
            CursorResult[Any],
            await session.execute(
                update(Order)
                .where(Order.id == order.id, Order.status == prev)
                .values(status=nxt, updated_at=utcnow())
            ),
        )
        if cas.rowcount != 1:
            continue
        session.add(
            OrderEvent(
                order_id=order.id,
                from_status=prev,
                to_status=nxt,
                actor="simulator",
                note=f"Status updated automatically to {nxt}",
            )
        )
        advanced.append({"order_id": order.id, "from": prev, "to": nxt})

    if advanced:
        await session.commit()
        invalidate_orders_cache(user_id)
    return advanced


async def get_user_preferences(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
) -> dict[str, Any]:
    """G2: Lightweight preference memory from past delivered/placed orders."""
    result = await session.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.restaurant))
        .where(Order.user_id == user.user_id, Order.status != "CANCELLED")
        .order_by(Order.placed_at.desc())
        .limit(20)
    )
    orders = result.scalars().all()
    if not orders:
        return {"has_history": False, "top_restaurants": [], "favorite_dishes": [], "avg_order_inr": None}

    rest_counts = Counter(o.restaurant.name for o in orders if o.restaurant)
    dish_counts = Counter(i.dish_name_snapshot for o in orders for i in o.items)
    avg_total = round(sum(o.total_inr for o in orders) / len(orders))
    return {
        "has_history": True,
        "order_count": len(orders),
        "top_restaurants": [name for name, _ in rest_counts.most_common(3)],
        "favorite_dishes": [name for name, _ in dish_counts.most_common(5)],
        "avg_order_inr": avg_total,
    }


async def list_favourites(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
) -> list[dict[str, Any]]:
    result = await session.execute(
        select(Favourite)
        .options(selectinload(Favourite.restaurant))
        .where(Favourite.user_id == user.user_id)
        .order_by(Favourite.created_at.desc())
    )
    out: list[dict[str, Any]] = []
    for fav in result.scalars().all():
        r = fav.restaurant
        if not r:
            continue
        _, travel_min, eta_min = estimate_eta(
            prep_minutes=20,
            user_lat=user.lat,
            user_lng=user.lng,
            restaurant_lat=r.lat,
            restaurant_lng=r.lng,
        )
        out.append(
            {
                "id": r.id,
                "name": r.name,
                "city": r.city,
                "cuisine": r.cuisine,
                "rating": r.rating,
                "is_open": r.is_open,
                "price_band": r.price_band,
                "open_hours": r.open_hours,
                "travel_minutes": travel_min,
                "eta_minutes": eta_min,
                "description_plain": r.sanitized_description,
            }
        )
    return out


async def add_favourite(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    restaurant_id: str,
) -> dict[str, Any]:
    rid = restaurant_id.strip().upper()
    rest = (
        await session.execute(select(Restaurant).where(Restaurant.id == rid))
    ).scalar_one_or_none()
    if rest is None:
        raise NotFoundError(f"Restaurant '{rid}' not found.", rule_code="RESTAURANT_NOT_FOUND")
    existing = (
        await session.execute(
            select(Favourite).where(
                Favourite.user_id == user.user_id,
                Favourite.restaurant_id == rid,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        session.add(Favourite(user_id=user.user_id, restaurant_id=rid))
        await session.commit()
    return {"restaurant_id": rid, "favourited": True}


async def remove_favourite(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    restaurant_id: str,
) -> dict[str, Any]:
    rid = restaurant_id.strip().upper()
    existing = (
        await session.execute(
            select(Favourite).where(
                Favourite.user_id == user.user_id,
                Favourite.restaurant_id == rid,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        await session.delete(existing)
        await session.commit()
    return {"restaurant_id": rid, "favourited": False}
