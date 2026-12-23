"""Cryptographic cart snapshot hashing for tamper-proof confirmation IDs."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True)
class HashableCartLine:
    dish_id: str
    quantity: int
    unit_price_inr: int


def compute_cart_hash(
    *,
    restaurant_id: str,
    delivery_address: str,
    lines: Iterable[HashableCartLine],
) -> str:
    """Compute a deterministic SHA-256 digest of the order preview snapshot.

    Any mutation to items, quantities, authoritative prices, restaurant, or
    delivery address invalidates previously issued confirmation IDs.
    """
    normalized_lines = sorted(
        [
            {
                "dish_id": str(line.dish_id),
                "quantity": int(line.quantity),
                "unit_price_inr": int(line.unit_price_inr),
            }
            for line in lines
        ],
        key=lambda x: str(x["dish_id"]),
    )
    payload = {
        "restaurant_id": restaurant_id,
        "delivery_address": delivery_address.strip(),
        "items": normalized_lines,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def compute_pricing(
    *,
    subtotal_inr: int,
    base_delivery_fee_inr: int = 29,
    gst_rate: float = 0.05,
) -> tuple[int, int, int]:
    """Return (delivery_fee_inr, tax_inr, total_inr) from authoritative DB subtotal."""
    delivery_fee = 0 if subtotal_inr >= 999 else base_delivery_fee_inr
    tax = round(subtotal_inr * gst_rate)
    total = subtotal_inr + delivery_fee + tax
    return delivery_fee, tax, total

