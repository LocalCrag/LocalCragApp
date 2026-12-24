"""Add files.private and an index on files.filename.

`private` is true while the stored objects of a file are under the private key
prefix. The scheduled file privacy job moves the files of secret spots there
after the upgrade, so no objects are touched here. The index is for the API
route that serves those files by name.

Revision ID: b4d8f2a6c1e9
Revises: a7c3e9d1b2f4
Create Date: 2026-12-24 12:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "b4d8f2a6c1e9"
down_revision = "a7c3e9d1b2f4"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("files", sa.Column("private", sa.Boolean(), nullable=False, server_default="false"))
    op.create_index("ix_files_filename", "files", ["filename"])


def downgrade():
    op.drop_index("ix_files_filename", table_name="files")
    op.drop_column("files", "private")
