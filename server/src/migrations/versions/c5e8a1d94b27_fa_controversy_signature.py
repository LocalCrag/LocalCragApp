"""Remember which shared first-ascent set was accepted.

Revision ID: c5e8a1d94b27
Revises: b4c7e2a81d05
Create Date: 2026-12-05

``signature`` stores the sorted climber ids for an accepted multiple-FA
controversy, or the topo date plus earlier logs for an accepted FA-date
controversy. Grade and rating dismissals leave it empty. A bounded string
keeps the value out of the embedded-HTML scan that runs on text columns.
"""

import sqlalchemy as sa
from alembic import op

revision = "c5e8a1d94b27"
down_revision = "b4c7e2a81d05"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("rating_controversy_dismissals", sa.Column("signature", sa.String(length=4096), nullable=True))


def downgrade():
    op.drop_column("rating_controversy_dismissals", "signature")
