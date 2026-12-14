"""Rewrite stored video frames to canonical embeds.

Revision ID: e7b4a1c92d06
Revises: d6f1a9c24e80
Create Date: 2026-12-14

"""

import sqlalchemy as sa
from alembic import op

from util.comment_html import sanitize_comment_message
from util.suggestion_html import restrict_suggestion_html

revision = "e7b4a1c92d06"
down_revision = "d6f1a9c24e80"
branch_labels = None
depends_on = None

# Editor HTML shown with the sanitizeHtml pipe. Drafts live in these same columns.
_WYSIWYG_HTML_COLUMNS = (
    ("areas", "short_description"),
    ("areas", "description"),
    ("crags", "short_description"),
    ("crags", "description"),
    ("crags", "rules"),
    ("lines", "description"),
    ("menu_pages", "text"),
    ("posts", "text"),
    ("regions", "description"),
    ("regions", "rules"),
    ("sectors", "short_description"),
    ("sectors", "description"),
    ("sectors", "rules"),
    ("moderator_tasks", "description"),
    ("topo_images", "description"),
    ("map_markers", "description"),
)


def upgrade():
    connection = op.get_bind()
    for table_name, column_name in _WYSIWYG_HTML_COLUMNS:
        _rewrite_frames(connection, table_name, column_name, restrict_suggestion_html)
    _rewrite_frames(connection, "comments", "message", sanitize_comment_message)


def _rewrite_frames(connection, table_name: str, column_name: str, clean) -> None:
    rows = connection.execute(
        sa.text(
            f"""
            SELECT id, {column_name} AS content
            FROM {table_name}
            WHERE {column_name} IS NOT NULL
              AND {column_name} ILIKE '%<iframe%'
            """
        )
    ).mappings()
    for row in rows:
        cleaned = clean(row["content"])
        if cleaned == row["content"]:
            continue
        connection.execute(
            sa.text(
                f"""
                UPDATE {table_name}
                SET {column_name} = :content
                WHERE id = :id
                """
            ),
            {"content": cleaned, "id": row["id"]},
        )


def downgrade():
    pass
