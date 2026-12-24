"""Shared Pydantic v2 schemas for REST API and documentation."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class EvalTokenRequest(BaseModel):
    diet: str = Field(..., examples=["veg"])
    allergens: list[str] = Field(default_factory=list, examples=[["peanut"]])
    city: str = Field(default="Bengaluru", examples=["Bengaluru"])
    budget: int = Field(default=500, ge=50, le=100000)


class EvalTokenResponse(BaseModel):
    token: str


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(..., min_length=1, max_length=120)
    city: str = Field(default="Bengaluru")
    address_line: str = Field(default="")
    diet: str = Field(default="veg")
    allergens: list[str] = Field(default_factory=list)
    default_budget_inr: int = Field(default=500, ge=50, le=100000)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    city: str | None = None
    address_line: str | None = None
    diet: str | None = None
    allergens: list[str] | None = None
    default_budget_inr: int | None = Field(default=None, ge=50, le=100000)
    lat: float | None = None
    lng: float | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: str
    email: str
    name: str
    city: str
    address_line: str
    lat: float
    lng: float
    diet: str
    allergens: list[str]
    default_budget_inr: int


class AuthResponse(BaseModel):
    token: str
    user: UserProfileResponse


class AddToCartRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)
    replace_cart_if_different_restaurant: bool = False


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=20)


class PreviewOrderRequest(BaseModel):
    delivery_address: str | None = None
    acknowledge_high_value: bool = False


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    acknowledge_high_value: bool = False


class CancelOrderRequest(BaseModel):
    reason: str | None = None


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    conversation_id: str | None = None

