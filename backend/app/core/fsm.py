"""Order lifecycle finite state machine (FSM).

Lifecycle:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
Cancellation allowed in:
    PLACED, ACCEPTED -> CANCELLED
"""

from __future__ import annotations

from app.core.errors import ConflictError

ORDER_SEQUENCE: list[str] = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]

CANCELLABLE_STATUSES = frozenset({"PLACED", "ACCEPTED"})
TERMINAL_STATUSES = frozenset({"DELIVERED", "CANCELLED"})

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "PLACED": {"ACCEPTED", "CANCELLED"},
    "ACCEPTED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"OUT_FOR_DELIVERY"},
    "OUT_FOR_DELIVERY": {"DELIVERED"},
    "DELIVERED": set(),
    "CANCELLED": set(),
}


def next_lifecycle_status(current_status: str) -> str | None:
    if current_status in TERMINAL_STATUSES:
        return None
    try:
        idx = ORDER_SEQUENCE.index(current_status)
    except ValueError:
        return None
    if idx + 1 >= len(ORDER_SEQUENCE):
        return None
    return ORDER_SEQUENCE[idx + 1]


def assert_can_transition(current_status: str, target_status: str) -> None:
    allowed = ALLOWED_TRANSITIONS.get(current_status, set())
    if target_status not in allowed:
        raise ConflictError(
            message=f"Cannot transition order from '{current_status}' to '{target_status}'.",
            rule_code="INVALID_ORDER_TRANSITION",
            details={"current_status": current_status, "target_status": target_status},
        )


def assert_can_cancel(current_status: str) -> None:
    if current_status not in CANCELLABLE_STATUSES:
        raise ConflictError(
            message=(
                f"Order in status '{current_status}' can no longer be cancelled. "
                f"Cancellation is only permitted in {sorted(CANCELLABLE_STATUSES)}."
            ),
            rule_code="ORDER_NOT_CANCELLABLE",
            details={"current_status": current_status},
        )

