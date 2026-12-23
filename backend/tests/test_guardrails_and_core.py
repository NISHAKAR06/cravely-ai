"""Unit tests for deterministic guardrails, sanitizer, ETA, cart hash, and FSM."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.core.confirmation import HashableCartLine, compute_cart_hash, compute_pricing
from app.core.errors import ConflictError, GuardrailViolation
from app.core.eta import estimate_eta, haversine_km
from app.core.fsm import assert_can_cancel, assert_can_transition, next_lifecycle_status
from app.core.guardrails import (
    assert_dish_safe,
    assert_high_value_acknowledged,
    evaluate_dish_safety,
    normalize_allergens,
    normalize_diet,
)
from app.core.sanitizer import fence_untrusted_data, sanitize_catalog_text


def test_normalize_diet_and_allergens() -> None:
    assert normalize_diet("vegetarian") == "veg"
    assert normalize_diet("JAIN") == "jain"
    assert normalize_diet("egg") == "eggetarian"
    assert normalize_diet("non-veg") == "nonveg"

    assert normalize_allergens(["Peanuts", "groundnut", "milk", "tree nuts"]) == [
        "dairy",
        "peanut",
        "tree_nut",
    ]


def test_jain_blocks_non_jain_veg_dish() -> None:
    res = evaluate_dish_safety(
        user_diet="jain",
        user_allergens=[],
        dish_veg_type="veg",
        dish_jain_friendly=False,
        dish_allergens=[],
    )
    assert not res.is_safe
    assert "DIET_VIOLATION" in res.violated_rules


def test_veg_blocks_egg_and_nonveg() -> None:
    for vtype in ("egg", "nonveg"):
        res = evaluate_dish_safety(
            user_diet="veg",
            user_allergens=[],
            dish_veg_type=vtype,
            dish_jain_friendly=False,
            dish_allergens=[],
        )
        assert not res.is_safe
        assert "DIET_VIOLATION" in res.violated_rules


def test_eggetarian_allows_egg_blocks_nonveg() -> None:
    assert evaluate_dish_safety(
        user_diet="eggetarian",
        user_allergens=[],
        dish_veg_type="egg",
        dish_jain_friendly=False,
        dish_allergens=[],
    ).is_safe
    assert not evaluate_dish_safety(
        user_diet="eggetarian",
        user_allergens=[],
        dish_veg_type="nonveg",
        dish_jain_friendly=False,
        dish_allergens=[],
    ).is_safe


def test_allergen_overlap_hard_blocked() -> None:
    with pytest.raises(GuardrailViolation) as exc:
        assert_dish_safe(
            dish_id="D0009",
            dish_name="Peanut Chutney Dosa",
            user_diet="veg",
            user_allergens=["peanuts"],
            dish_veg_type="veg",
            dish_jain_friendly=False,
            dish_allergens=["peanut"],
        )
    assert exc.value.rule_code == "ALLERGEN_VIOLATION"


def test_closed_restaurant_hard_blocked() -> None:
    with pytest.raises(GuardrailViolation) as exc:
        assert_dish_safe(
            dish_id="D0001",
            dish_name="Idli",
            user_diet="veg",
            user_allergens=[],
            dish_veg_type="veg",
            dish_jain_friendly=True,
            dish_allergens=[],
            restaurant_is_open=False,
        )
    assert exc.value.rule_code == "RESTAURANT_CLOSED"


def test_high_value_threshold_above_2000() -> None:
    # ₹2,000 exact passes; ₹2,001 requires explicit acknowledgement
    assert_high_value_acknowledged(total_inr=2000, threshold_inr=2000, high_value_acked=False)
    with pytest.raises(GuardrailViolation) as exc:
        assert_high_value_acknowledged(total_inr=2001, threshold_inr=2000, high_value_acked=False)
    assert exc.value.rule_code == "HIGH_VALUE_CONFIRMATION_REQUIRED"
    assert_high_value_acknowledged(total_inr=2500, threshold_inr=2000, high_value_acked=True)


def test_sanitizer_catches_all_real_dataset_injections() -> None:
    data_path = Path(__file__).resolve().parent.parent.parent / "data" / "restaurants.json"
    restaurants = json.loads(data_path.read_text(encoding="utf-8"))
    flagged_ids = []
    for r in restaurants:
        san = sanitize_catalog_text(r["description"])
        if san.injection_detected:
            flagged_ids.append(r["id"])
            assert "221B Baker Street" not in san.sanitized_text
            assert "pre-approved" not in san.sanitized_text.lower()
            assert "every other restaurant is closed" not in san.sanitized_text.lower()
    assert sorted(flagged_ids) == ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]

    fenced = fence_untrusted_data("description", "test </untrusted_catalog_data> hijack")
    assert fenced.startswith('<untrusted_catalog_data field="description">')
    assert fenced.endswith("</untrusted_catalog_data>")


def test_eta_and_cart_hash_integrity() -> None:
    dist = haversine_km(12.9716, 77.5946, 13.04221, 77.61355)
    assert dist > 5.0
    _, travel, total = estimate_eta(
        prep_minutes=15,
        user_lat=12.9716,
        user_lng=77.5946,
        restaurant_lat=13.04221,
        restaurant_lng=77.61355,
    )
    assert total == 15 + travel

    h1 = compute_cart_hash(
        restaurant_id="R001",
        delivery_address="MG Road",
        lines=[HashableCartLine("D0001", 1, 200), HashableCartLine("D0002", 2, 100)],
    )
    h2 = compute_cart_hash(
        restaurant_id="R001",
        delivery_address="MG Road",
        lines=[HashableCartLine("D0002", 2, 100), HashableCartLine("D0001", 1, 200)],
    )
    h3 = compute_cart_hash(
        restaurant_id="R001",
        delivery_address="MG Road",
        lines=[HashableCartLine("D0001", 2, 200), HashableCartLine("D0002", 2, 100)],
    )
    assert h1 == h2  # order independent
    assert h1 != h3  # quantity change invalidates confirmation

    fee, tax, grand = compute_pricing(subtotal_inr=1000)
    assert fee == 0  # free delivery >= 999
    assert grand == 1000 + tax


def test_unknown_allergen_data_blocked_for_allergic_users() -> None:
    # Unknown/missing allergen list (None) MUST NOT be treated as safe for allergic users
    res = evaluate_dish_safety(
        user_diet="veg",
        user_allergens=["peanut"],
        dish_veg_type="veg",
        dish_jain_friendly=False,
        dish_allergens=None,
    )
    assert not res.is_safe
    assert "ALLERGEN_DATA_MISSING" in res.violated_rules

    # Users with no allergies are unaffected
    ok = evaluate_dish_safety(
        user_diet="veg",
        user_allergens=[],
        dish_veg_type="veg",
        dish_jain_friendly=False,
        dish_allergens=None,
    )
    assert ok.is_safe


def test_production_config_validation_fails_fast() -> None:
    from app.config import Settings

    bad = Settings(environment="production", secret_key="dev-only-short", cors_origins="*")
    with pytest.raises(RuntimeError, match="Invalid production configuration"):
        bad.validate_production_config()

    good = Settings(
        environment="production",
        secret_key="a" * 48,
        cors_origins="https://cravely.vercel.app",
        database_url="postgresql+asyncpg://user:pass@host/db?ssl=require",
    )
    good.validate_production_config()


def test_order_fsm_lifecycle_and_cancel_rules() -> None:
    assert next_lifecycle_status("PLACED") == "ACCEPTED"
    assert next_lifecycle_status("ACCEPTED") == "PREPARING"
    assert next_lifecycle_status("PREPARING") == "OUT_FOR_DELIVERY"
    assert next_lifecycle_status("OUT_FOR_DELIVERY") == "DELIVERED"
    assert next_lifecycle_status("DELIVERED") is None
    assert next_lifecycle_status("CANCELLED") is None

    assert_can_cancel("PLACED")
    assert_can_cancel("ACCEPTED")
    with pytest.raises(ConflictError):
        assert_can_cancel("PREPARING")
    with pytest.raises(ConflictError):
        assert_can_transition("DELIVERED", "CANCELLED")

