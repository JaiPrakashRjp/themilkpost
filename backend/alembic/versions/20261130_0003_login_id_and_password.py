"""mobile number is the login ID (one account each) and accounts can hold a password

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-30
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_hash", sa.String(100), nullable=True))
    op.drop_constraint("uq_users_role_phone", "users", type_="unique")
    op.create_unique_constraint("uq_users_phone", "users", ["phone"])


def downgrade() -> None:
    op.drop_constraint("uq_users_phone", "users", type_="unique")
    op.create_unique_constraint("uq_users_role_phone", "users", ["role", "phone"])
    op.drop_column("users", "password_hash")
