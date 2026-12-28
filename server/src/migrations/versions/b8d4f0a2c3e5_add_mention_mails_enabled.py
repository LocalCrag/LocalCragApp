"""Add the mail opt-out for mention notifications to account settings.

Revision ID: b8d4f0a2c3e5
Revises: a7c3e9d1b2f4
Create Date: 2026-12-28
"""

import sqlalchemy as sa
from alembic import op

revision = "b8d4f0a2c3e5"
down_revision = "a7c3e9d1b2f4"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("account_settings", schema=None) as batch_op:
        batch_op.add_column(sa.Column("mention_mails_enabled", sa.Boolean(), nullable=False, server_default="true"))


def downgrade():
    with op.batch_alter_table("account_settings", schema=None) as batch_op:
        batch_op.drop_column("mention_mails_enabled")
