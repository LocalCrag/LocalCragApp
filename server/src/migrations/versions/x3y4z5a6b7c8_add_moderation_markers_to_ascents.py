"""Add moderation markers to ascents.

Revision ID: x3y4z5a6b7c8
Revises: a7c3e9d1b2f4
Create Date: 2026-12-24
"""

import sqlalchemy as sa
from alembic import op

revision = "x3y4z5a6b7c8"
down_revision = "a7c3e9d1b2f4"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ascents", schema=None) as batch_op:
        batch_op.add_column(sa.Column("fa_removed_by_moderator", sa.Boolean(), server_default="false", nullable=False))
        batch_op.add_column(
            sa.Column("video_removed_by_moderator", sa.Boolean(), server_default="false", nullable=False)
        )


def downgrade():
    with op.batch_alter_table("ascents", schema=None) as batch_op:
        batch_op.drop_column("video_removed_by_moderator")
        batch_op.drop_column("fa_removed_by_moderator")
