"""Add last seen time to users.

Revision ID: c7e1a4b82d09
Revises: b6e2c9a41d70
Create Date: 2026-12-03 16:15:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "c7e1a4b82d09"
down_revision = "b6e2c9a41d70"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("last_seen_at", sa.DateTime(), nullable=True))
    op.execute("UPDATE users SET last_seen_at = last_login_at WHERE last_login_at IS NOT NULL")


def downgrade():
    op.drop_column("users", "last_seen_at")
