"""Deterministic safety guardrails enforced in code (never prompt-only).

Diet hierarchy:
    jain  ⊂  veg  ⊂  eggetarian  ⊂  nonveg

Allergens are normalized against canonical dataset keys:
    dairy, egg, gluten, peanut, shellfish, soy, tree_nut
"""

from __future__ import annotations

from dataclasses import dataclass

from app.core.errors import GuardrailViolation

VALID_DIETS = frozenset({"jain", "veg", "eggetarian", "nonveg"})

ALLERGEN_ALIASES: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "peanut oil": "peanut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "butter": "dairy",
    "ghee": "dairy",
    "cream": "dairy",
    "paneer": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "maida": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "soy sauce": "soy",
    "tofu": "soy",
    "egg": "egg",
    "eggs": "egg",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "nuts": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "walnut": "tree_nut",
    "pistachio": "tree_nut",
}


def normalize_diet(diet: str) -> str:
    value = (diet or "").strip().lower().replace("-", "").replace("_", "")
    if value in {"vegetarian", "pureveg"}:
        return "veg"
    if value in {"egg", "eggitarian"}:
        return "eggetarian"
    if value in {"nonvegetarian", "nonveg"}:
        return "nonveg"
    if value in VALID_DIETS:
        return value
    raise ValueError(f"Unsupported diet '{diet}'. Must be one of: {sorted(VALID_DIETS)}")


def normalize_allergens(allergens: list[str] | None) -> list[str]:
    if not allergens:
        return []
    result: set[str] = set()
    for raw in allergens:
        cleaned = str(raw).strip().lower()
        if not cleaned:
            continue
        canonical = ALLERGEN_ALIASES.get(cleaned, cleaned.replace(" ", "_"))
        result.add(canonical)
    return sorted(result)


@dataclass(frozen=True)
class SafetyCheckResult:
    is_safe: bool
    blocked_reasons: list[str]
    violated_rules: list[str]


def evaluate_dish_safety(
    *,
    user_diet: str,
    user_allergens: list[str],
    dish_veg_type: str,
    dish_jain_friendly: bool,
    dish_allergens: list[str] | None,
    dish_is_available: bool = True,
    restaurant_is_open: bool = True,
) -> SafetyCheckResult:
    """Evaluate all deterministic safety invariants for a single dish."""
    diet = normalize_diet(user_diet)
    u_allergens = set(normalize_allergens(user_allergens))
    allergen_data_missing = dish_allergens is None
    d_allergens = set(normalize_allergens(dish_allergens or []))
    veg_type = (dish_veg_type or "").strip().lower()

    reasons: list[str] = []
    rules: list[str] = []

    if not restaurant_is_open:
        reasons.append("Restaurant is currently closed and cannot accept orders.")
        rules.append("RESTAURANT_CLOSED")

    if not dish_is_available:
        reasons.append("Dish is currently unavailable.")
        rules.append("DISH_UNAVAILABLE")

    # Strict diet hierarchy
    if diet == "jain":
        if veg_type != "veg" or not dish_jain_friendly:
            reasons.append("Dish is not Jain-friendly (must be vegetarian and Jain-certified).")
            rules.append("DIET_VIOLATION")
    elif diet == "veg":
        if veg_type != "veg":
            reasons.append(f"Dish is '{veg_type}', which violates your vegetarian diet.")
            rules.append("DIET_VIOLATION")
    elif diet == "eggetarian":
        if veg_type not in {"veg", "egg"}:
            reasons.append(f"Dish is '{veg_type}', which violates your eggetarian diet.")
            rules.append("DIET_VIOLATION")
    # nonveg permits veg, egg, nonveg

    # Unknown/incomplete allergen data must NEVER be treated as proof of safety
    if u_allergens and allergen_data_missing:
        reasons.append(
            "Allergen information for this dish is incomplete and cannot be verified safe."
        )
        rules.append("ALLERGEN_DATA_MISSING")
    else:
        overlap = sorted(u_allergens & d_allergens)
        if overlap:
            reasons.append(f"Contains restricted allergen(s): {', '.join(overlap)}.")
            rules.append("ALLERGEN_VIOLATION")

    return SafetyCheckResult(
        is_safe=len(rules) == 0,
        blocked_reasons=reasons,
        violated_rules=rules,
    )


def assert_dish_safe(
    *,
    dish_id: str,
    dish_name: str,
    user_diet: str,
    user_allergens: list[str],
    dish_veg_type: str,
    dish_jain_friendly: bool,
    dish_allergens: list[str] | None,
    dish_is_available: bool = True,
    restaurant_is_open: bool = True,
) -> None:
    """Raise GuardrailViolation on the first deterministic invariant breach."""
    result = evaluate_dish_safety(
        user_diet=user_diet,
        user_allergens=user_allergens,
        dish_veg_type=dish_veg_type,
        dish_jain_friendly=dish_jain_friendly,
        dish_allergens=dish_allergens,
        dish_is_available=dish_is_available,
        restaurant_is_open=restaurant_is_open,
    )
    if not result.is_safe:
        primary_rule = result.violated_rules[0]
        raise GuardrailViolation(
            message=f"Blocked '{dish_name}' ({dish_id}): {' '.join(result.blocked_reasons)}",
            rule_code=primary_rule,
            details={
                "dish_id": dish_id,
                "dish_name": dish_name,
                "violated_rules": result.violated_rules,
                "reasons": result.blocked_reasons,
            },
        )


def assert_high_value_acknowledged(
    *,
    total_inr: int,
    threshold_inr: int,
    high_value_acked: bool,
) -> None:
    """Require explicit second-step confirmation when order total exceeds ₹2,000."""
    if total_inr > threshold_inr and not high_value_acked:
        raise GuardrailViolation(
            message=(
                f"Order total ₹{total_inr} exceeds the ₹{threshold_inr} safety limit. "
                "Please re-confirm explicitly with acknowledge_high_value=true."
            ),
            rule_code="HIGH_VALUE_CONFIRMATION_REQUIRED",
            details={
                "total_inr": total_inr,
                "threshold_inr": threshold_inr,
            },
        )

