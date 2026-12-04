"""Add the activation link hash to users.

Revision ID: f1a8c3e27b40
Revises: e8b2c4d91a17
Create Date: 2026-12-04

"""

import sqlalchemy as sa
from alembic import op

revision = "f1a8c3e27b40"
down_revision = "e8b2c4d91a17"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("activation_hash", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("activation_hash_created", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_column("activation_hash_created")
        batch_op.drop_column("activation_hash")
