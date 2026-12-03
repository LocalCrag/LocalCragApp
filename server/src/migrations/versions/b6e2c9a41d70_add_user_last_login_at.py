"""Add last login time to users.

Revision ID: b6e2c9a41d70
Revises: a9c4e2b71d08
Create Date: 2026-12-02 20:30:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "b6e2c9a41d70"
down_revision = "a9c4e2b71d08"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("last_login_at", sa.DateTime(), nullable=True))
    op.execute("UPDATE users SET last_login_at = activated_at WHERE activated_at IS NOT NULL")


def downgrade():
    op.drop_column("users", "last_login_at")
