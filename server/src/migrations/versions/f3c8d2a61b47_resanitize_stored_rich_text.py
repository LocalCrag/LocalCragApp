"""Re-sanitize all stored rich text with the editor allowlist.

Rows saved before the allowlist existed can still hold scripts, event handlers or
javascript: URLs. An earlier migration only rewrote rows with video frames.

Revision ID: f3c8d2a61b47
Revises: a4e8c1b72d09
Create Date: 2026-12-18

"""

import sqlalchemy as sa
from alembic import op

from util.comment_html import sanitize_comment_message
from util.suggestion_html import restrict_suggestion_html

revision = "f3c8d2a61b47"
down_revision = "a4e8c1b72d09"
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
        _resanitize(connection, table_name, column_name, restrict_suggestion_html)
    _resanitize(connection, "comments", "message", sanitize_comment_message)


def _resanitize(connection, table_name: str, column_name: str, clean) -> None:
    rows = (
        connection.execute(
            sa.text(
                f"""
            SELECT id, {column_name} AS content
            FROM {table_name}
            WHERE {column_name} IS NOT NULL
              AND {column_name} LIKE '%<%'
            """
            )
        )
        .mappings()
        .all()
    )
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
