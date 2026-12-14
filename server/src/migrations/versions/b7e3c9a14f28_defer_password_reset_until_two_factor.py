"""Store a password reset on the two-factor challenge until the code matches.

Revision ID: b7e3c9a14f28
Revises: e7b4a1c92d06
Create Date: 2026-12-14 20:20:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "b7e3c9a14f28"
down_revision = "e7b4a1c92d06"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("two_factor_challenges", sa.Column("pending_password_hash", sa.String(length=120), nullable=True))
    op.add_column("two_factor_challenges", sa.Column("reset_token", sa.String(length=120), nullable=True))


def downgrade():
    op.drop_column("two_factor_challenges", "reset_token")
    op.drop_column("two_factor_challenges", "pending_password_hash")
