"""Shared Group Orders domain service.

Security invariants:
- Public share links expose ONLY restaurant menu, group items, and computed totals
  — never host email, address, tokens, or private user data.
- Importing a group order into the host's cart ALWAYS runs through
  `commerce.add_to_cart()`, enforcing diet, allergen, closed-restaurant, and
  ₹2,000 confirmation rules with zero bypass.
- Only the authenticated host can import or cancel a group order.
"""

from __future__ import annotations

import secrets
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.confirmation import compute_pricing
from app.core.errors import ConflictError, GuardrailViolation, NotFoundError
from app.db.models import Dish, GroupOrder, GroupOrderItem, Restaurant, utcnow
from app.services import commerce
from app.services.auth import AuthenticatedUser

_GROUP_TTL_HOURS = 4
_MAX_ITEM_QTY = 20


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _is_expired(group: GroupOrder) -> bool:
    return _ensure_utc(group.expires_at) <= utcnow()


def _serialize_group(
    group: GroupOrder,
    *,
    include_menu: bool = False,
    viewer_user_id: str | None = None,
) -> dict[str, Any]:
    items_out: list[dict[str, Any]] = []
    participants: dict[str, int] = defaultdict(int)
    subtotal = 0

    for item in group.items:
        line_total = item.unit_price_snapshot * item.quantity
        subtotal += line_total
        participants[item.participant_name] += line_total
        items_out.append(
            {
                "id": item.id,
                "participant_name": item.participant_name,
                "dish_id": item.dish_id,
                "dish_name": item.dish.name if item.dish else item.dish_id,
                "veg_type": item.dish.veg_type if item.dish else "veg",
                "jain_friendly": bool(item.dish.jain_friendly) if item.dish else False,
                "allergens": list(item.dish.allergens or []) if item.dish else [],
                "quantity": item.quantity,
                "unit_price_inr": item.unit_price_snapshot,
                "line_total_inr": line_total,
            }
        )

    delivery_fee, tax, total = compute_pricing(subtotal_inr=subtotal) if subtotal > 0 else (0, 0, 0)
    effective_status = "EXPIRED" if (group.status == "OPEN" and _is_expired(group)) else group.status
    rest = group.restaurant

    payload: dict[str, Any] = {
        "id": group.id,
        "share_code": group.share_code,
        "share_path": f"/group/{group.share_code}",
        "title": group.title,
        "status": effective_status,
        "is_host": viewer_user_id is not None and viewer_user_id == group.host_user_id,
        "expires_at": _ensure_utc(group.expires_at).isoformat(),
        "created_at": _ensure_utc(group.created_at).isoformat(),
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "rating": rest.rating,
            "is_open": rest.is_open,
            "open_hours": rest.open_hours,
        },
        "items": items_out,
        "participants": [
            {"name": name, "subtotal_inr": amount}
            for name, amount in sorted(participants.items(), key=lambda kv: kv[0].lower())
        ],
        "item_count": sum(i.quantity for i in group.items),
        "subtotal_inr": subtotal,
        "delivery_fee_inr": delivery_fee,
        "tax_inr": tax,
        "total_inr": total,
    }

    if include_menu:
        dishes_out = [
            {
                "id": d.id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": list(d.allergens or []),
                "price": d.price,
                "rating": d.rating,
                "is_available": d.is_available,
            }
            for d in sorted(rest.dishes, key=lambda x: (-x.rating, x.price, x.name))
            if d.is_available
        ]
        payload["menu"] = dishes_out

    return payload


async def _load_group_by_code(
    session: AsyncSession, share_code: str, *, include_dishes: bool = False
) -> GroupOrder:
    opts = [
        selectinload(GroupOrder.items).selectinload(GroupOrderItem.dish),
        selectinload(GroupOrder.restaurant),
    ]
    if include_dishes:
        opts.append(selectinload(GroupOrder.restaurant).selectinload(Restaurant.dishes))
    res = await session.execute(
        select(GroupOrder)
        .options(*opts)
        .where(GroupOrder.share_code == share_code.strip())
        .execution_options(populate_existing=True)
    )
    group = res.scalar_one_or_none()
    if group is None:
        raise NotFoundError("Group order link not found.", "GROUP_ORDER_NOT_FOUND")
    return group


async def create_group_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    restaurant_id: str,
    title: str = "Group Order",
) -> dict[str, Any]:
    rid = restaurant_id.strip().upper()
    rest = (
        await session.execute(select(Restaurant).where(Restaurant.id == rid))
    ).scalar_one_or_none()
    if rest is None:
        raise NotFoundError(f"Restaurant '{rid}' not found.", "RESTAURANT_NOT_FOUND")
    if not rest.is_open:
        raise GuardrailViolation(
            f"'{rest.name}' is currently closed and cannot accept group orders.",
            "RESTAURANT_CLOSED",
        )

    clean_title = (title or "Group Order").strip()[:120] or "Group Order"
    code = secrets.token_urlsafe(8).replace("_", "").replace("-", "")[:10].lower()
    group = GroupOrder(
        share_code=code,
        host_user_id=user.user_id,
        restaurant_id=rest.id,
        title=clean_title,
        status="OPEN",
        expires_at=utcnow() + timedelta(hours=_GROUP_TTL_HOURS),
    )
    session.add(group)
    await session.commit()

    loaded = await _load_group_by_code(session, code, include_dishes=True)
    return _serialize_group(loaded, include_menu=True, viewer_user_id=user.user_id)


async def list_my_group_orders(
    session: AsyncSession, *, user: AuthenticatedUser
) -> list[dict[str, Any]]:
    res = await session.execute(
        select(GroupOrder)
        .options(
            selectinload(GroupOrder.items).selectinload(GroupOrderItem.dish),
            selectinload(GroupOrder.restaurant),
        )
        .where(GroupOrder.host_user_id == user.user_id)
        .order_by(GroupOrder.created_at.desc())
        .limit(20)
    )
    return [
        _serialize_group(g, include_menu=False, viewer_user_id=user.user_id)
        for g in res.scalars().all()
    ]


async def get_group_order_public(
    session: AsyncSession,
    *,
    share_code: str,
    viewer_user_id: str | None = None,
) -> dict[str, Any]:
    group = await _load_group_by_code(session, share_code, include_dishes=True)
    return _serialize_group(group, include_menu=True, viewer_user_id=viewer_user_id)


async def add_group_order_item(
    session: AsyncSession,
    *,
    share_code: str,
    participant_name: str,
    dish_id: str,
    quantity: int = 1,
) -> dict[str, Any]:
    clean_name = (participant_name or "").strip()[:80]
    if not clean_name:
        raise GuardrailViolation("Please enter your name to join the group order.", "INVALID_NAME")
    if quantity < 1 or quantity > _MAX_ITEM_QTY:
        raise GuardrailViolation(
            f"Quantity must be between 1 and {_MAX_ITEM_QTY}.", "INVALID_QUANTITY"
        )

    group = await _load_group_by_code(session, share_code, include_dishes=True)
    if group.status != "OPEN":
        raise ConflictError("This group order is no longer accepting items.", "GROUP_ORDER_CLOSED")
    if _is_expired(group):
        raise ConflictError("This group order link has expired.", "GROUP_ORDER_EXPIRED")
    if not group.restaurant.is_open:
        raise GuardrailViolation(
            f"'{group.restaurant.name}' is currently closed.", "RESTAURANT_CLOSED"
        )

    did = dish_id.strip().upper()
    dish = (await session.execute(select(Dish).where(Dish.id == did))).scalar_one_or_none()
    if dish is None or dish.restaurant_id != group.restaurant_id:
        raise NotFoundError(
            f"Dish '{did}' is not on '{group.restaurant.name}' menu.", "DISH_NOT_FOUND"
        )
    if not dish.is_available:
        raise GuardrailViolation(f"'{dish.name}' is currently unavailable.", "DISH_UNAVAILABLE")

    existing = next(
        (
            i
            for i in group.items
            if i.dish_id == dish.id and i.participant_name.lower() == clean_name.lower()
        ),
        None,
    )
    if existing:
        next_qty = existing.quantity + quantity
        if next_qty > _MAX_ITEM_QTY:
            raise GuardrailViolation(
                f"Cannot exceed {_MAX_ITEM_QTY} of '{dish.name}' per person.",
                "INVALID_QUANTITY",
            )
        existing.quantity = next_qty
        existing.unit_price_snapshot = dish.price
    else:
        session.add(
            GroupOrderItem(
                group_order_id=group.id,
                participant_name=clean_name,
                dish_id=dish.id,
                quantity=quantity,
                unit_price_snapshot=dish.price,
            )
        )
    group.updated_at = utcnow()
    await session.commit()

    refreshed = await _load_group_by_code(session, share_code, include_dishes=True)
    return _serialize_group(refreshed, include_menu=True)


async def remove_group_order_item(
    session: AsyncSession,
    *,
    share_code: str,
    item_id: str,
) -> dict[str, Any]:
    group = await _load_group_by_code(session, share_code, include_dishes=True)
    if group.status != "OPEN":
        raise ConflictError("This group order is locked and cannot be edited.", "GROUP_ORDER_CLOSED")
    if _is_expired(group):
        raise ConflictError("This group order link has expired.", "GROUP_ORDER_EXPIRED")

    target = next((i for i in group.items if i.id == item_id), None)
    if target is None:
        raise NotFoundError("Group order item not found.", "ITEM_NOT_FOUND")

    await session.delete(target)
    group.updated_at = utcnow()
    await session.commit()

    refreshed = await _load_group_by_code(session, share_code, include_dishes=True)
    return _serialize_group(refreshed, include_menu=True)


async def import_group_order_to_cart(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    share_code: str,
    replace_cart: bool = True,
) -> dict[str, Any]:
    """Host-only: merge all group items into host's cart through authoritative guardrails."""
    group = await _load_group_by_code(session, share_code, include_dishes=False)
    if group.host_user_id != user.user_id:
        raise NotFoundError("Group order not found.", "GROUP_ORDER_NOT_FOUND")
    if group.status != "OPEN":
        raise ConflictError(
            "This group order was already imported or cancelled.", "GROUP_ORDER_CLOSED"
        )
    if _is_expired(group):
        raise ConflictError("This group order link has expired.", "GROUP_ORDER_EXPIRED")
    if not group.items:
        raise ConflictError(
            "No items have been added to this group order yet.", "GROUP_ORDER_EMPTY"
        )

    aggregated: dict[str, int] = defaultdict(int)
    for item in group.items:
        aggregated[item.dish_id] += item.quantity

    added_cart: dict[str, Any] | None = None
    first = True
    for dish_id, qty in aggregated.items():
        capped_qty = min(qty, _MAX_ITEM_QTY)
        # Always runs through commerce.add_to_cart guardrails (diet, allergen, closed check)
        added_cart = await commerce.add_to_cart(
            session,
            user=user,
            dish_id=dish_id,
            quantity=capped_qty,
            replace_cart_if_different_restaurant=(replace_cart if first else False),
        )
        first = False

    group.status = "LOCKED"
    group.updated_at = utcnow()
    await session.commit()

    return {
        "group_order_id": group.id,
        "share_code": group.share_code,
        "status": group.status,
        "cart": added_cart,
    }


async def cancel_group_order(
    session: AsyncSession,
    *,
    user: AuthenticatedUser,
    share_code: str,
) -> dict[str, Any]:
    group = await _load_group_by_code(session, share_code, include_dishes=False)
    if group.host_user_id != user.user_id:
        raise NotFoundError("Group order not found.", "GROUP_ORDER_NOT_FOUND")
    if group.status == "CANCELLED":
        return _serialize_group(group, include_menu=False, viewer_user_id=user.user_id)
    group.status = "CANCELLED"
    group.updated_at = utcnow()
    await session.commit()
    return _serialize_group(group, include_menu=False, viewer_user_id=user.user_id)
