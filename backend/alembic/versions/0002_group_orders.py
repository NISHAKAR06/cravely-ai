"""Add group_orders and group_order_items tables for shared link ordering.

Revision ID: 0002_group_orders
Revises: 0001_initial_schema
Create Date: 2026-12-26
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_group_orders"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    existing_tables = set(sa.inspect(bind).get_table_names())

    if "group_orders" not in existing_tables:
        op.create_table(
            "group_orders",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("share_code", sa.String(32), nullable=False, unique=True),
            sa.Column(
                "host_user_id",
                sa.String(64),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "restaurant_id",
                sa.String(16),
                sa.ForeignKey("restaurants.id"),
                nullable=False,
            ),
            sa.Column("title", sa.String(120), nullable=False, server_default="Group Order"),
            sa.Column("status", sa.String(20), nullable=False, server_default="OPEN"),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "status IN ('OPEN', 'LOCKED', 'CANCELLED')",
                name="ck_group_order_status",
            ),
        )
        op.create_index("ix_group_orders_share_code", "group_orders", ["share_code"], unique=True)
        op.create_index("ix_group_orders_host_user_id", "group_orders", ["host_user_id"])
        op.create_index("ix_group_orders_status", "group_orders", ["status"])

    if "group_order_items" not in existing_tables:
        op.create_table(
            "group_order_items",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column(
                "group_order_id",
                sa.String(64),
                sa.ForeignKey("group_orders.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("participant_name", sa.String(80), nullable=False),
            sa.Column("dish_id", sa.String(16), sa.ForeignKey("dishes.id"), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False),
            sa.Column("unit_price_snapshot", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("quantity >= 1 AND quantity <= 20", name="ck_group_order_item_qty"),
        )
        op.create_index(
            "ix_group_order_items_group_order_id",
            "group_order_items",
            ["group_order_id"],
        )


def downgrade() -> None:
    op.drop_index("ix_group_order_items_group_order_id", table_name="group_order_items")
    op.drop_table("group_order_items")
    op.drop_index("ix_group_orders_status", table_name="group_orders")
    op.drop_index("ix_group_orders_host_user_id", table_name="group_orders")
    op.drop_index("ix_group_orders_share_code", table_name="group_orders")
    op.drop_table("group_orders")

