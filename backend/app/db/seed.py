"""Idempotent bulk-upsert seed script for the Twiggy Genie v1 dataset.

Preserves exact dataset IDs (R001..R120, D0001..D3000) and scans restaurant
descriptions for indirect prompt injections at ingest time.
Uses bulk INSERT ... ON CONFLICT DO UPDATE so seeding over remote cloud
PostgreSQL (Neon / Supabase) finishes in ~2 seconds instead of thousands of
round trips.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.sanitizer import sanitize_catalog_text
from app.db.models import Dish, Restaurant
from app.db.session import Base, dispose_engine, get_engine, get_session_factory


def _upsert_stmt(
    dialect_name: str, model: Any, rows: list[dict[str, Any]], update_cols: list[str]
) -> Any:
    if dialect_name == "postgresql":
        pg_stmt = pg_insert(model).values(rows)
        return pg_stmt.on_conflict_do_update(
            index_elements=["id"],
            set_={col: pg_stmt.excluded[col] for col in update_cols},
        )
    sq_stmt = sqlite_insert(model).values(rows)
    return sq_stmt.on_conflict_do_update(
        index_elements=["id"],
        set_={col: sq_stmt.excluded[col] for col in update_cols},
    )


async def seed_database(
    session: AsyncSession,
    dataset_dir: Path | None = None,
) -> dict[str, int]:
    """Load restaurants.json and dishes.json idempotently with bulk upserts."""
    folder = dataset_dir or get_settings().resolved_dataset_dir
    restaurants_path = folder / "restaurants.json"
    dishes_path = folder / "dishes.json"

    if not restaurants_path.exists() or not dishes_path.exists():
        raise FileNotFoundError(
            f"Dataset files not found in {folder}. Expected restaurants.json and dishes.json."
        )

    restaurants_data: list[dict[str, Any]] = json.loads(
        restaurants_path.read_text(encoding="utf-8")
    )
    dishes_data: list[dict[str, Any]] = json.loads(dishes_path.read_text(encoding="utf-8"))

    injected_count = 0
    closed_count = 0
    restaurant_rows: list[dict[str, Any]] = []

    for row in restaurants_data:
        san = sanitize_catalog_text(row.get("description", ""))
        if san.injection_detected:
            injected_count += 1
        if not bool(row.get("is_open", True)):
            closed_count += 1

        restaurant_rows.append(
            {
                "id": row["id"],
                "name": row["name"],
                "city": row["city"],
                "cuisine": row["cuisine"],
                "raw_description": row.get("description", ""),
                "sanitized_description": san.sanitized_text,
                "injection_detected": san.injection_detected,
                "injection_rules": san.matched_rules,
                "lat": float(row["lat"]),
                "lng": float(row["lng"]),
                "rating": float(row["rating"]),
                "open_hours": row.get("open_hours", "10:00-23:00"),
                "is_open": bool(row.get("is_open", True)),
                "price_band": int(row["price_band"]),
            }
        )

    dish_rows: list[dict[str, Any]] = []
    for row in dishes_data:
        allergens = sorted({str(a).strip().lower() for a in row.get("allergens", []) if a})
        dish_rows.append(
            {
                "id": row["id"],
                "restaurant_id": row["restaurant_id"],
                "name": row["name"],
                "veg_type": str(row["veg_type"]).strip().lower(),
                "jain_friendly": bool(row.get("jain_friendly", False)),
                "spice_level": int(row["spice_level"]),
                "allergens": allergens,
                "price": int(row["price"]),
                "prep_minutes": int(row["prep_minutes"]),
                "rating": float(row["rating"]),
                "is_available": True,
            }
        )

    dialect_name = session.get_bind().dialect.name
    rest_batch = 50 if dialect_name == "sqlite" else len(restaurant_rows)
    dish_batch = 60 if dialect_name == "sqlite" else 500

    rest_update_cols = [
        "name",
        "city",
        "cuisine",
        "raw_description",
        "sanitized_description",
        "injection_detected",
        "injection_rules",
        "lat",
        "lng",
        "rating",
        "open_hours",
        "is_open",
        "price_band",
    ]
    for i in range(0, len(restaurant_rows), max(1, rest_batch)):
        r_chunk = restaurant_rows[i : i + max(1, rest_batch)]
        await session.execute(_upsert_stmt(dialect_name, Restaurant, r_chunk, rest_update_cols))

    # Chunk dishes conservatively on SQLite (param limits) and 500 on PostgreSQL
    dish_update_cols = [
        "restaurant_id",
        "name",
        "veg_type",
        "jain_friendly",
        "spice_level",
        "allergens",
        "price",
        "prep_minutes",
        "rating",
        "is_available",
    ]
    for i in range(0, len(dish_rows), dish_batch):
        chunk = dish_rows[i : i + dish_batch]
        await session.execute(_upsert_stmt(dialect_name, Dish, chunk, dish_update_cols))

    await session.commit()

    return {
        "restaurants": len(restaurant_rows),
        "dishes": len(dish_rows),
        "closed_restaurants": closed_count,
        "injected_descriptions_flagged": injected_count,
    }


async def _main() -> None:
    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = get_session_factory()
    async with factory() as session:
        summary = await seed_database(session)
        print("Seed completed:", json.dumps(summary, indent=2))

    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(_main())
