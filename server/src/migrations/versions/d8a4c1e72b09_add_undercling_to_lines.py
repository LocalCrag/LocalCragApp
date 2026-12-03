"""Add undercling hold type to lines.

Revision ID: d8a4c1e72b09
Revises: c7e1a4b82d09
Create Date: 2026-12-03

"""

import sqlalchemy as sa
from alembic import op

revision = "d8a4c1e72b09"
down_revision = "c7e1a4b82d09"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("lines", schema=None) as batch_op:
        batch_op.add_column(sa.Column("undercling", sa.Boolean(), server_default="false", nullable=False))


def downgrade():
    with op.batch_alter_table("lines", schema=None) as batch_op:
        batch_op.drop_column("undercling")
