"""Close stored video frames and uploaded videos.

Revision ID: a3c7e1f5b9d2
Revises: d5f9b2c7e4a1
Create Date: 2026-12-30

"""

import sqlalchemy as sa
from alembic import op

from migrations.util_scripts.close_stored_media_tags import close_stored_media_tags

revision = "a3c7e1f5b9d2"
down_revision = "d5f9b2c7e4a1"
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
        _close_media_tags(connection, table_name, column_name)


def _close_media_tags(connection, table_name: str, column_name: str) -> None:
    rows = connection.execute(sa.text(f"""
            SELECT id, {column_name} AS content
            FROM {table_name}
            WHERE {column_name} ILIKE '%<iframe%'
               OR {column_name} ILIKE '%<video%'
            """)).mappings()
    for row in rows:
        closed = close_stored_media_tags(row["content"])
        if closed == row["content"]:
            continue
        connection.execute(
            sa.text(f"""
                UPDATE {table_name}
                SET {column_name} = :content
                WHERE id = :id
                """),
            {"content": closed, "id": row["id"]},
        )


def downgrade():
    pass
