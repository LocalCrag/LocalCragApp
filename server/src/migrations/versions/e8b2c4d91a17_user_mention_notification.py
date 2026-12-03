"""Notify a user when they are mentioned in a text.

Revision ID: e8b2c4d91a17
Revises: c7e1a4b82d09
Create Date: 2026-12-03
"""

from alembic import op

revision = "e8b2c4d91a17"
down_revision = "c7e1a4b82d09"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE notificationtypeenum ADD VALUE IF NOT EXISTS 'user_mention'")


def downgrade():
    pass
