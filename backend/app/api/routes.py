"""REST Commerce API, Auth, Eval Token Contract, SSE Order Stream, and Genie Chat."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.genie import stream_genie_turn
from app.config import get_settings
from app.core.errors import NotFoundError, UnauthorizedError
from app.db.models import ChatConversation, ChatMessage
from app.db.session import get_db, get_session_factory
from app.schemas import (
    AddToCartRequest,
    AuthResponse,
    CancelOrderRequest,
    ChangePasswordRequest,
    ChatRequest,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    PlaceOrderRequest,
    PreviewOrderRequest,
    ProfileUpdateRequest,
    SignupRequest,
    UpdateCartItemRequest,
    UserProfileResponse,
)
from pydantic import BaseModel, Field

from app.services import auth as auth_service
from app.services import commerce
from app.services import group_orders as group_order_service
from app.services.auth import AuthenticatedUser

router = APIRouter()


async def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
    session: AsyncSession = Depends(get_db),
) -> AuthenticatedUser:
    return await auth_service.authenticate_bearer_token(session, authorization)


def _profile_response(user: AuthenticatedUser) -> UserProfileResponse:
    return UserProfileResponse(
        user_id=user.user_id,
        email=user.email,
        name=user.name,
        city=user.city,
        address_line=user.address_line,
        lat=user.lat,
        lng=user.lng,
        diet=user.diet,
        allergens=user.allergens,
        default_budget_inr=user.default_budget_inr,
    )


# ------------------------------------------------------------------------------
# REQUIRED EVALUATOR CONTRACT: POST /api/eval/token
# ------------------------------------------------------------------------------
@router.post(
    "/api/eval/token",
    response_model=EvalTokenResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Eval Contract"],
)
async def create_eval_token(
    payload: EvalTokenRequest,
    session: AsyncSession = Depends(get_db),
) -> EvalTokenResponse:
    _, token = await auth_service.create_eval_user_and_token(
        session,
        diet=payload.diet,
        allergens=payload.allergens,
        city=payload.city,
        budget=payload.budget,
    )
    return EvalTokenResponse(token=token)


# ------------------------------------------------------------------------------
# Health & Platform Metadata
# ------------------------------------------------------------------------------
@router.get("/health", tags=["System"])
async def health() -> dict:
    """Minimal liveness check — never exposes secrets or internal config details."""
    return {
        "status": "ok",
        "mcp_endpoint": "/mcp",
    }


# ------------------------------------------------------------------------------
# Auth & Profile (M1)
# ------------------------------------------------------------------------------
@router.post(
    "/api/v1/auth/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Auth"],
)
async def signup(
    payload: SignupRequest,
    session: AsyncSession = Depends(get_db),
) -> AuthResponse:
    user, token = await auth_service.signup_user(
        session,
        email=payload.email,
        password=payload.password,
        name=payload.name,
        city=payload.city,
        address_line=payload.address_line,
        diet=payload.diet,
        allergens=payload.allergens,
        default_budget_inr=payload.default_budget_inr,
    )
    return AuthResponse(token=token, user=_profile_response(user))


@router.post("/api/v1/auth/login", response_model=AuthResponse, tags=["Auth"])
async def login(
    payload: LoginRequest,
    session: AsyncSession = Depends(get_db),
) -> AuthResponse:
    user, token = await auth_service.login_user(
        session,
        email=payload.email,
        password=payload.password,
    )
    return AuthResponse(token=token, user=_profile_response(user))


@router.get("/api/v1/profile", response_model=UserProfileResponse, tags=["Profile"])
async def get_profile(
    user: AuthenticatedUser = Depends(get_current_user),
) -> UserProfileResponse:
    return _profile_response(user)


@router.patch("/api/v1/profile", response_model=UserProfileResponse, tags=["Profile"])
async def update_profile(
    payload: ProfileUpdateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> UserProfileResponse:
    updated = await auth_service.update_user_profile(
        session,
        user_id=user.user_id,
        name=payload.name,
        city=payload.city,
        address_line=payload.address_line,
        diet=payload.diet,
        allergens=payload.allergens,
        default_budget_inr=payload.default_budget_inr,
        lat=payload.lat,
        lng=payload.lng,
    )
    return _profile_response(updated)


@router.post("/api/v1/profile/password", tags=["Profile"])
async def change_password(
    payload: ChangePasswordRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    await auth_service.change_user_password(
        session,
        user_id=user.user_id,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return {"updated": True, "message": "Password updated successfully."}


@router.post("/api/v1/profile/mcp-token", response_model=EvalTokenResponse, tags=["Profile"])
async def create_personal_mcp_token(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> EvalTokenResponse:
    """Issue a scoped MCP bearer token for Claude Desktop, Cursor, or MCP Inspector."""
    token = await auth_service.issue_token(
        session,
        user_id=user.user_id,
        token_type="mcp",
        label="external-mcp-client",
        ttl_hours=24 * 7,
    )
    await session.commit()
    return EvalTokenResponse(token=token)


@router.get("/api/v1/profile/preferences", tags=["Profile"])
async def get_preferences(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.get_user_preferences(session, user=user)


# ------------------------------------------------------------------------------
# Favourites
# ------------------------------------------------------------------------------
@router.get("/api/v1/favourites", tags=["Favourites"])
async def get_favourites(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    items = await commerce.list_favourites(session, user=user)
    return {"favourites": items, "count": len(items)}


@router.post("/api/v1/favourites/{restaurant_id}", tags=["Favourites"])
async def save_favourite(
    restaurant_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.add_favourite(session, user=user, restaurant_id=restaurant_id)


@router.delete("/api/v1/favourites/{restaurant_id}", tags=["Favourites"])
async def delete_favourite(
    restaurant_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.remove_favourite(session, user=user, restaurant_id=restaurant_id)


# ------------------------------------------------------------------------------
# Commerce API (M2)
# ------------------------------------------------------------------------------
@router.get("/api/v1/restaurants", tags=["Commerce"])
async def list_restaurants(
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    include_closed: bool = False,
    limit: int = Query(default=12, ge=1, le=30),
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    items = await commerce.search_restaurants(
        session,
        user=user,
        query=query,
        city=city,
        cuisine=cuisine,
        max_price=max_price,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        include_closed=include_closed,
        limit=limit,
    )
    return {"restaurants": items, "count": len(items)}


@router.get("/api/v1/restaurants/{restaurant_id}/menu", tags=["Commerce"])
async def restaurant_menu(
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    only_safe: bool = False,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.get_menu(
        session,
        user=user,
        restaurant_id=restaurant_id,
        query=query,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        only_safe=only_safe,
    )


@router.get("/api/v1/cart", tags=["Cart"])
async def get_cart(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.view_cart(session, user=user)


@router.post("/api/v1/cart/items", tags=["Cart"])
async def add_cart_item(
    payload: AddToCartRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.add_to_cart(
        session,
        user=user,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
        replace_cart_if_different_restaurant=payload.replace_cart_if_different_restaurant,
    )


@router.patch("/api/v1/cart/items/{dish_id}", tags=["Cart"])
async def patch_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.update_cart_item(
        session, user=user, dish_id=dish_id, quantity=payload.quantity
    )


@router.delete("/api/v1/cart", tags=["Cart"])
async def empty_cart(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.clear_cart(session, user=user)


@router.post("/api/v1/orders/preview", tags=["Orders"])
async def preview_order(
    payload: PreviewOrderRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.preview_order(
        session,
        user=user,
        delivery_address=payload.delivery_address,
        acknowledge_high_value=payload.acknowledge_high_value,
    )


@router.post("/api/v1/orders", status_code=status.HTTP_201_CREATED, tags=["Orders"])
async def create_order(
    payload: PlaceOrderRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.place_order(
        session,
        user=user,
        confirmation_id=payload.confirmation_id,
        acknowledge_high_value=payload.acknowledge_high_value,
    )


@router.get("/api/v1/orders", tags=["Orders"])
async def get_orders(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    items = await commerce.list_orders(session, user=user)
    return {"orders": items, "count": len(items)}


@router.get("/api/v1/orders/{order_id}", tags=["Orders"])
async def get_order(
    order_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.track_order(session, user=user, order_id=order_id)


@router.post("/api/v1/orders/{order_id}/cancel", tags=["Orders"])
async def cancel_order(
    order_id: str,
    payload: CancelOrderRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await commerce.cancel_order(
        session, user=user, order_id=order_id, reason=payload.reason
    )


@router.get("/api/v1/orders/{order_id}/stream", tags=["Orders"])
async def stream_order_status(
    order_id: str,
    token: str | None = Query(default=None),
    authorization: Annotated[str | None, Header()] = None,
) -> StreamingResponse:
    """G3: Push live order status transitions via Server-Sent Events (SSE).

    Prefers `Authorization: Bearer <token>` header. Query param `?token=` is
    disabled in production so long-lived credentials never appear in URL logs.
    """
    settings = get_settings()
    if authorization:
        raw_token: str | None = authorization
    elif token and settings.environment != "production":
        raw_token = f"Bearer {token}"
    else:
        raise UnauthorizedError("Missing Authorization bearer token for order stream.")
    factory = get_session_factory()
    async with factory() as session:
        user = await auth_service.authenticate_bearer_token(session, raw_token)
        # Validate ownership upfront
        initial = await commerce.track_order(session, user=user, order_id=order_id)

    async def event_gen() -> AsyncGenerator[str, None]:
        last_status = None
        yield f"event: status\ndata: {json.dumps(initial)}\n\n"
        last_status = initial["status"]
        if last_status in {"DELIVERED", "CANCELLED"}:
            return
        for _ in range(90):
            await asyncio.sleep(3)
            async with factory() as s:
                try:
                    current = await commerce.track_order(s, user=user, order_id=order_id)
                except Exception:
                    break
            if current["status"] != last_status:
                last_status = current["status"]
                yield f"event: status\ndata: {json.dumps(current)}\n\n"
            if last_status in {"DELIVERED", "CANCELLED"}:
                break

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@router.post("/api/v1/simulator/tick", tags=["Simulator"])
async def simulator_tick(
    session: AsyncSession = Depends(get_db),
    authorization: Annotated[str | None, Header()] = None,
    x_simulator_key: Annotated[str | None, Header(alias="X-Simulator-Key")] = None,
) -> dict:
    """Advance active orders one FSM step.

    Security:
    - Requires either a valid `X-Simulator-Key` (admin/global tick) OR
      a valid `Authorization: Bearer <token>` (scoped strictly to caller's own orders).
    - Anonymous callers are rejected with 401 Unauthorized.
    """
    import secrets

    settings = get_settings()
    if (
        settings.simulator_api_key
        and x_simulator_key
        and secrets.compare_digest(x_simulator_key, settings.simulator_api_key)
    ):
        advanced = await commerce.advance_active_orders(session)
        return {"advanced": advanced, "count": len(advanced)}

    if authorization:
        user = await auth_service.authenticate_bearer_token(session, authorization)
        advanced = await commerce.advance_active_orders(session, user_id=user.user_id)
        return {"advanced": advanced, "count": len(advanced)}

    raise UnauthorizedError(
        "Simulator tick requires Authorization bearer token or valid X-Simulator-Key."
    )


# ------------------------------------------------------------------------------
# Genie Chat Agent (M4 + G1 SSE Tool Trace)
# ------------------------------------------------------------------------------
@router.post("/api/v1/chat", tags=["Genie Agent"])
async def chat_stream(
    payload: ChatRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
    x_gemini_api_key: Annotated[str | None, Header(alias="X-Gemini-Api-Key")] = None,
    x_groq_api_key: Annotated[str | None, Header(alias="X-Groq-Api-Key")] = None,
    x_openrouter_api_key: Annotated[str | None, Header(alias="X-OpenRouter-Api-Key")] = None,
    x_llm_provider_order: Annotated[str | None, Header(alias="X-LLM-Provider-Order")] = None,
) -> StreamingResponse:
    # Per-request BYOK overrides — NEVER persisted to database or logged
    llm_overrides: dict[str, str] = {}
    if x_gemini_api_key and x_gemini_api_key.strip():
        llm_overrides["gemini_api_key"] = x_gemini_api_key.strip()
    if x_groq_api_key and x_groq_api_key.strip():
        llm_overrides["groq_api_key"] = x_groq_api_key.strip()
    if x_openrouter_api_key and x_openrouter_api_key.strip():
        llm_overrides["openrouter_api_key"] = x_openrouter_api_key.strip()
    if x_llm_provider_order and x_llm_provider_order.strip():
        llm_overrides["llm_provider_order"] = x_llm_provider_order.strip()

    generator = stream_genie_turn(
        session,
        user=user,
        user_message=payload.message,
        conversation_id=payload.conversation_id,
        llm_overrides=llm_overrides or None,
    )
    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/api/v1/conversations", tags=["Genie Agent"])
async def list_conversations(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    msg_count = func.count(ChatMessage.id).label("message_count")
    res = await session.execute(
        select(ChatConversation, msg_count)
        .outerjoin(ChatMessage, ChatMessage.conversation_id == ChatConversation.id)
        .where(ChatConversation.user_id == user.user_id)
        .group_by(ChatConversation.id)
        .order_by(ChatConversation.updated_at.desc())
        .limit(50)
    )
    rows = res.all()
    return {
        "conversations": [
            {
                "id": c.id,
                "title": c.title,
                "message_count": int(count or 0),
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "updated_at": c.updated_at.isoformat() if c.updated_at else None,
            }
            for c, count in rows
        ]
    }


@router.delete("/api/v1/conversations/{conversation_id}", tags=["Genie Agent"])
async def delete_conversation(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    res = await session.execute(
        select(ChatConversation).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == user.user_id,
        )
    )
    conv = res.scalar_one_or_none()
    if conv is None:
        raise NotFoundError(
            "Conversation not found for this user.", rule_code="CONVERSATION_NOT_FOUND"
        )
    await session.delete(conv)
    await session.commit()
    return {"deleted": True, "id": conversation_id}


@router.get("/api/v1/conversations/{conversation_id}/messages", tags=["Genie Agent"])
async def get_conversation_messages(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    res = await session.execute(
        select(ChatConversation).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == user.user_id,
        )
    )
    if res.scalar_one_or_none() is None:
        raise NotFoundError("Conversation not found for this user.", rule_code="CONVERSATION_NOT_FOUND")

    msgs = await session.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at.asc())
    )
    return {
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tool_calls": m.tool_calls_json or [],
                "provider": m.provider,
                "latency_ms": m.latency_ms,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msgs.scalars().all()
        ]
    }


# ------------------------------------------------------------------------------
# Group Orders via Shared Link (Bonus)
# ------------------------------------------------------------------------------
class CreateGroupOrderRequest(BaseModel):
    restaurant_id: str = Field(..., min_length=1, max_length=16)
    title: str = Field(default="Group Order", max_length=120)


class GroupOrderItemRequest(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=80)
    dish_id: str = Field(..., min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=20)


@router.post(
    "/api/v1/group-orders",
    status_code=status.HTTP_201_CREATED,
    tags=["Group Orders"],
)
async def create_group_order(
    payload: CreateGroupOrderRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await group_order_service.create_group_order(
        session,
        user=user,
        restaurant_id=payload.restaurant_id,
        title=payload.title,
    )


@router.get("/api/v1/group-orders", tags=["Group Orders"])
async def list_group_orders(
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    items = await group_order_service.list_my_group_orders(session, user=user)
    return {"group_orders": items}


@router.get("/api/v1/group-orders/{share_code}", tags=["Group Orders"])
async def get_group_order(
    share_code: str,
    authorization: Annotated[str | None, Header()] = None,
    session: AsyncSession = Depends(get_db),
) -> dict:
    viewer_id: str | None = None
    if authorization:
        try:
            viewer = await auth_service.authenticate_bearer_token(session, authorization)
            viewer_id = viewer.user_id
        except Exception:
            viewer_id = None
    return await group_order_service.get_group_order_public(
        session, share_code=share_code, viewer_user_id=viewer_id
    )


@router.post("/api/v1/group-orders/{share_code}/items", tags=["Group Orders"])
async def add_group_order_item(
    share_code: str,
    payload: GroupOrderItemRequest,
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await group_order_service.add_group_order_item(
        session,
        share_code=share_code,
        participant_name=payload.participant_name,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
    )


@router.delete("/api/v1/group-orders/{share_code}/items/{item_id}", tags=["Group Orders"])
async def remove_group_order_item(
    share_code: str,
    item_id: str,
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await group_order_service.remove_group_order_item(
        session, share_code=share_code, item_id=item_id
    )


@router.post("/api/v1/group-orders/{share_code}/import-to-cart", tags=["Group Orders"])
async def import_group_order_to_cart(
    share_code: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await group_order_service.import_group_order_to_cart(
        session, user=user, share_code=share_code
    )


@router.post("/api/v1/group-orders/{share_code}/cancel", tags=["Group Orders"])
async def cancel_group_order(
    share_code: str,
    user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    return await group_order_service.cancel_group_order(
        session, user=user, share_code=share_code
    )

