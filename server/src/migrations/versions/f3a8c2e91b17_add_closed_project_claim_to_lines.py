"""Add a closed-project owner and closed-since date to lines.

Revision ID: f3a8c2e91b17
Revises: d4e9b1c72a08
Create Date: 2026-12-05

A closed project can name who holds it and the day it was closed. The holder
is a LocalCrag user when one is given, and a typed name otherwise.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "f3a8c2e91b17"
down_revision = "d4e9b1c72a08"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("lines", schema=None) as batch_op:
        batch_op.add_column(sa.Column("project_owner", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("project_closed_since", sa.Date(), nullable=True))
        batch_op.add_column(sa.Column("project_owner_user_id", postgresql.UUID(), nullable=True))
        batch_op.create_index("ix_lines_project_owner_user_id", ["project_owner_user_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_lines_project_owner_user_id",
            "users",
            ["project_owner_user_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade():
    with op.batch_alter_table("lines", schema=None) as batch_op:
        batch_op.drop_constraint("fk_lines_project_owner_user_id", type_="foreignkey")
        batch_op.drop_index("ix_lines_project_owner_user_id")
        batch_op.drop_column("project_owner_user_id")
        batch_op.drop_column("project_closed_since")
        batch_op.drop_column("project_owner")
