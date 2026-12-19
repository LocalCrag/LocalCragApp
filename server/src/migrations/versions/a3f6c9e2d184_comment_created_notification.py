"""Notify admins of new comments through the notification digest.

Revision ID: a3f6c9e2d184
Revises: d4a8b2c6e913
Create Date: 2026-12-19
"""

from alembic import op

revision = "a3f6c9e2d184"
down_revision = "d4a8b2c6e913"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE notificationtypeenum ADD VALUE IF NOT EXISTS 'comment_created'")


def downgrade():
    pass
