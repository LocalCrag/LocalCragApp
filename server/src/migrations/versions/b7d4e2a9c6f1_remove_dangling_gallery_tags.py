"""Remove gallery tags of deleted objects and the gallery images they leave behind.

Revision ID: b7d4e2a9c6f1
Revises: a3c7e1f5b9d2
Create Date: 2027-01-01

"""

import logging

from alembic import op

from migrations.util_scripts.remove_dangling_gallery_tags import (
    remove_dangling_gallery_tags,
)

revision = "b7d4e2a9c6f1"
down_revision = "a3c7e1f5b9d2"
branch_labels = None
depends_on = None

logger = logging.getLogger("alembic.runtime.migration")


def upgrade():
    counts = remove_dangling_gallery_tags(op.get_bind())
    for name, count in counts.items():
        logger.info("Removed dangling gallery data: %s=%s", name, count)


def downgrade():
    # The deleted tags and gallery images cannot be restored.
    pass
