"""session last used at, browser and operating system

Revision ID: d5f9b2c7e4a1
Revises: c4e8a1f6d3b7
Create Date: 2026-12-28 15:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "d5f9b2c7e4a1"
down_revision = "c4e8a1f6d3b7"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("sessions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True))
    # When a session was last used is not known. Counting from the upgrade gives every
    # existing login a full idle period instead of ending it with the upgrade.
    op.execute("UPDATE sessions SET last_used_at = now()")
    with op.batch_alter_table("sessions", schema=None) as batch_op:
        batch_op.alter_column("last_used_at", existing_type=sa.DateTime(timezone=True), nullable=False)
        # Shown in the account's device list. Unknown for sessions from before this upgrade.
        batch_op.add_column(sa.Column("browser", sa.String(length=40), nullable=True))
        batch_op.add_column(sa.Column("operating_system", sa.String(length=40), nullable=True))


def downgrade():
    with op.batch_alter_table("sessions", schema=None) as batch_op:
        batch_op.drop_column("operating_system")
        batch_op.drop_column("browser")
        batch_op.drop_column("last_used_at")
