"""Authentication, password hashing (Argon2id), and revocable hashed bearer tokens."""

from __future__ import annotations

import hashlib
import secrets
import time
from dataclasses import dataclass
from datetime import UTC, timedelta
from uuid import uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import get_settings
from app.core.errors import ConflictError, UnauthorizedError
from app.core.eta import city_coordinates
from app.core.guardrails import normalize_allergens, normalize_diet
from app.db.models import ApiToken, User, UserProfile, utcnow

_hasher = PasswordHasher()

# Short-lived TTL cache keyed strictly by SHA-256(token) (never raw token).
# Eliminates ~1.2s remote DB round-trip per API call against cross-region Neon.
_TOKEN_CACHE_TTL_S = 45.0
_token_cache: dict[str, tuple[float, AuthenticatedUser]] = {}


def invalidate_user_token_cache(user_id: str) -> None:
    stale = [k for k, (_, u) in _token_cache.items() if u.user_id == user_id]
    for k in stale:
        _token_cache.pop(k, None)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_bearer_token(prefix: str = "twg") -> str:
    return f"{prefix}_{secrets.token_urlsafe(32)}"


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str
    name: str
    is_eval_user: bool
    city: str
    address_line: str
    lat: float
    lng: float
    diet: str
    allergens: list[str]
    default_budget_inr: int


def _to_auth_user(user: User) -> AuthenticatedUser:
    profile = user.profile
    return AuthenticatedUser(
        user_id=user.id,
        email=user.email,
        name=user.name,
        is_eval_user=user.is_eval_user,
        city=profile.city,
        address_line=profile.address_line,
        lat=profile.lat,
        lng=profile.lng,
        diet=profile.diet,
        allergens=list(profile.allergens or []),
        default_budget_inr=profile.default_budget_inr,
    )


async def issue_token(
    session: AsyncSession,
    *,
    user_id: str,
    token_type: str = "session",
    label: str = "default",
    ttl_hours: int | None = None,
) -> str:
    settings = get_settings()
    hours = ttl_hours or (
        settings.eval_token_ttl_hours if token_type == "eval" else settings.access_token_ttl_hours
    )
    prefix = "twg_eval" if token_type == "eval" else "twg_mcp" if token_type == "mcp" else "twg"
    raw = generate_bearer_token(prefix)
    record = ApiToken(
        user_id=user_id,
        token_hash=hash_token(raw),
        token_type=token_type,
        label=label,
        expires_at=utcnow() + timedelta(hours=hours),
    )
    session.add(record)
    await session.flush()
    return raw


async def signup_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    name: str,
    city: str = "Bengaluru",
    address_line: str = "",
    diet: str = "veg",
    allergens: list[str] | None = None,
    default_budget_inr: int = 500,
    lat: float | None = None,
    lng: float | None = None,
) -> tuple[AuthenticatedUser, str]:
    normalized_email = email.strip().lower()
    existing = await session.execute(select(User).where(User.email == normalized_email))
    if existing.scalar_one_or_none() is not None:
        raise ConflictError("An account with this email already exists.", rule_code="EMAIL_EXISTS")

    clean_diet = normalize_diet(diet)
    clean_allergens = normalize_allergens(allergens)
    c_lat, c_lng = city_coordinates(city)

    user = User(
        email=normalized_email,
        password_hash=hash_password(password),
        name=name.strip(),
        is_eval_user=False,
    )
    user.profile = UserProfile(
        city=city.strip(),
        address_line=address_line.strip(),
        lat=lat if lat is not None else c_lat,
        lng=lng if lng is not None else c_lng,
        diet=clean_diet,
        allergens=clean_allergens,
        default_budget_inr=int(default_budget_inr),
    )
    session.add(user)
    await session.flush()

    token = await issue_token(session, user_id=user.id, token_type="session", label="web-signup")
    await session.commit()
    return _to_auth_user(user), token


async def login_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
) -> tuple[AuthenticatedUser, str]:
    normalized_email = email.strip().lower()
    result = await session.execute(
        select(User).options(selectinload(User.profile)).where(User.email == normalized_email)
    )
    user = result.scalar_one_or_none()
    if user is None or not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.")

    token = await issue_token(session, user_id=user.id, token_type="session", label="web-login")
    await session.commit()
    return _to_auth_user(user), token


async def create_eval_user_and_token(
    session: AsyncSession,
    *,
    diet: str,
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
    address_line: str | None = None,
) -> tuple[AuthenticatedUser, str]:
    """Create a fresh isolated user for POST /api/eval/token."""
    clean_diet = normalize_diet(diet)
    clean_allergens = normalize_allergens(allergens)
    c_lat, c_lng = city_coordinates(city)
    eval_tag = uuid4().hex[:12]
    clean_city = city.strip() or "Bengaluru"

    user = User(
        email=f"eval+{eval_tag}@twiggy.internal",
        password_hash=hash_password(secrets.token_urlsafe(24)),
        name=f"Eval User {eval_tag}",
        is_eval_user=True,
    )
    user.profile = UserProfile(
        city=clean_city,
        address_line=address_line or f"Central Avenue, {clean_city}",
        lat=c_lat,
        lng=c_lng,
        diet=clean_diet,
        allergens=clean_allergens,
        default_budget_inr=int(budget),
    )
    session.add(user)
    await session.flush()

    token = await issue_token(session, user_id=user.id, token_type="eval", label="eval-runner")
    await session.commit()
    return _to_auth_user(user), token


async def authenticate_bearer_token(
    session: AsyncSession,
    raw_token: str | None,
) -> AuthenticatedUser:
    if not raw_token:
        raise UnauthorizedError("Missing Authorization bearer token.")
    token_value = raw_token.strip()
    if token_value.lower().startswith("bearer "):
        token_value = token_value[7:].strip()
    if not token_value:
        raise UnauthorizedError("Empty bearer token.")

    hashed = hash_token(token_value)
    now_mono = time.monotonic()
    cached = _token_cache.get(hashed)
    if cached is not None and cached[0] > now_mono:
        return cached[1]

    result = await session.execute(
        select(ApiToken)
        .options(selectinload(ApiToken.user).selectinload(User.profile))
        .where(ApiToken.token_hash == hashed)
    )
    record = result.scalar_one_or_none()
    if record is None or record.revoked_at is not None:
        _token_cache.pop(hashed, None)
        raise UnauthorizedError("Invalid or revoked bearer token.")

    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    if expires <= utcnow():
        _token_cache.pop(hashed, None)
        raise UnauthorizedError("Bearer token has expired.")

    # Only persist last_used_at if stale (>5 min) so read requests avoid an
    # extra remote DB write + commit round-trip on every single API call.
    now_ts = utcnow()
    last_used = record.last_used_at
    if last_used is not None and last_used.tzinfo is None:
        last_used = last_used.replace(tzinfo=UTC)
    if last_used is None or (now_ts - last_used).total_seconds() > 300:
        record.last_used_at = now_ts
        await session.commit()
    auth_user = _to_auth_user(record.user)
    _token_cache[hashed] = (now_mono + _TOKEN_CACHE_TTL_S, auth_user)
    return auth_user


async def update_user_profile(
    session: AsyncSession,
    *,
    user_id: str,
    name: str | None = None,
    city: str | None = None,
    address_line: str | None = None,
    diet: str | None = None,
    allergens: list[str] | None = None,
    default_budget_inr: int | None = None,
    lat: float | None = None,
    lng: float | None = None,
) -> AuthenticatedUser:
    result = await session.execute(
        select(User).options(selectinload(User.profile)).where(User.id == user_id)
    )
    user = result.scalar_one_or_none()
    if user is None:
        raise UnauthorizedError("User not found.")

    if name is not None:
        clean_name = name.strip()
        if clean_name:
            user.name = clean_name

    profile = user.profile
    if city is not None:
        profile.city = city.strip()
        if lat is None and lng is None:
            c_lat, c_lng = city_coordinates(profile.city)
            profile.lat = c_lat
            profile.lng = c_lng
    if address_line is not None:
        profile.address_line = address_line.strip()
    if lat is not None:
        profile.lat = float(lat)
    if lng is not None:
        profile.lng = float(lng)
    if diet is not None:
        profile.diet = normalize_diet(diet)
    if allergens is not None:
        profile.allergens = normalize_allergens(allergens)
    if default_budget_inr is not None:
        profile.default_budget_inr = int(default_budget_inr)

    await session.commit()
    await session.refresh(user)
    await session.refresh(profile)
    invalidate_user_token_cache(user_id)
    return _to_auth_user(user)


async def change_user_password(
    session: AsyncSession,
    *,
    user_id: str,
    current_password: str,
    new_password: str,
) -> None:
    result = await session.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise UnauthorizedError("User not found.")

    if not verify_password(current_password, user.password_hash):
        raise UnauthorizedError("Current password is incorrect.")

    user.password_hash = hash_password(new_password)
    await session.commit()
    invalidate_user_token_cache(user_id)

