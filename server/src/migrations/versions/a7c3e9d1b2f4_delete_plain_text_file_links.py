"""Delete file links that came from plain-text columns.

Revision ID: a7c3e9d1b2f4
Revises: c7e2a9d4f615
Create Date: 2026-12-23 17:30:00.000000

"""

from alembic import op

# revision identifiers, used by Alembic.
revision = "a7c3e9d1b2f4"
down_revision = "c7e2a9d4f615"
branch_labels = None
depends_on = None


def upgrade():
    # These columns hold plain text and cannot embed a file. A link from one of them
    # only exists because the text contained `src="<filename>"`. Without the link the
    # file counts as unattached again and the cleanup job removes it after a week.
    op.execute("""
        DELETE FROM file_links
        WHERE (object_type, field_name) IN (
            ('Ascent', 'comment'),
            ('GalleryImage', 'description'),
            ('RockExplorerFeature', 'description'),
            ('AdminMessage', 'text'),
            ('ClosureSchedule', 'reason'),
            ('Comment', 'message')
        )
        """)


def downgrade():
    pass
