"""Add the time a user last changed their password.

Existing rows stay empty. The account page shows the activation time until a
password change or reset is recorded.

Revision ID: a4e8c1b72d09
Revises: b7e3c9a14f28
Create Date: 2026-12-16 18:30:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "a4e8c1b72d09"
down_revision = "b7e3c9a14f28"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("password_changed_at", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("users", "password_changed_at")
