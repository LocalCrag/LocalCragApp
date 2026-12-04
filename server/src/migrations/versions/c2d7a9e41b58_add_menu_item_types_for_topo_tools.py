"""Add menu item types for Rock Explorer, topo quality, and rating controversies.

Revision ID: c2d7a9e41b58
Revises: f1a8c3e27b40
Create Date: 2026-12-04

"""

from alembic import op

revision = "c2d7a9e41b58"
down_revision = "f1a8c3e27b40"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE menuitemtypeenum ADD VALUE 'ROCK_EXPLORER'")
    op.execute("ALTER TYPE menuitemtypeenum ADD VALUE 'TOPO_QUALITY'")
    op.execute("ALTER TYPE menuitemtypeenum ADD VALUE 'RATING_CONTROVERSIES'")


def downgrade():
    pass
