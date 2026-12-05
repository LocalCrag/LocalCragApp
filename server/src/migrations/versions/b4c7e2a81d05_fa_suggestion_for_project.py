"""Link a first-ascent suggestion to the project it replaces.

Revision ID: b4c7e2a81d05
Revises: f3a8c2e91b17
Create Date: 2026-12-05

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "b4c7e2a81d05"
down_revision = "f3a8c2e91b17"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("lines", sa.Column("fa_suggestion_for_project_id", postgresql.UUID(), nullable=True))
    op.create_foreign_key(
        "fk_lines_fa_suggestion_for_project_id",
        "lines",
        "lines",
        ["fa_suggestion_for_project_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_lines_fa_suggestion_for_project_id", "lines", ["fa_suggestion_for_project_id"])
    op.create_index(
        "uq_lines_one_open_project_update",
        "lines",
        ["fa_suggestion_for_project_id"],
        unique=True,
        postgresql_where=sa.text("publication_status = 'draft' AND fa_suggestion_for_project_id IS NOT NULL"),
    )


def downgrade():
    op.drop_index("uq_lines_one_open_project_update", table_name="lines")
    op.drop_index("ix_lines_fa_suggestion_for_project_id", table_name="lines")
    op.drop_constraint("fk_lines_fa_suggestion_for_project_id", "lines", type_="foreignkey")
    op.drop_column("lines", "fa_suggestion_for_project_id")
