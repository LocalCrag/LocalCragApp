"""Notify admins of new comments through the notification digest.

Revision ID: a3f6c9e2d184
Revises: c7e1a4d92b36
Create Date: 2026-12-19
"""

from alembic import op

revision = "a3f6c9e2d184"
down_revision = "c7e1a4d92b36"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE notificationtypeenum ADD VALUE IF NOT EXISTS 'comment_created'")


def downgrade():
    pass
