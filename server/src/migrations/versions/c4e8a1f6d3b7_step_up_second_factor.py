"""step-up second factor

Revision ID: c4e8a1f6d3b7
Revises: b8d4f0a2c3e5
Create Date: 2026-12-28 12:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "c4e8a1f6d3b7"
down_revision = "b8d4f0a2c3e5"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("step_up_email_code_hash", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("step_up_email_code_expires", sa.DateTime(timezone=True), nullable=True))
    with op.batch_alter_table("webauthn_challenges", schema=None) as batch_op:
        batch_op.add_column(sa.Column("second_factor_verified", sa.Boolean(), server_default="false", nullable=False))


def downgrade():
    with op.batch_alter_table("webauthn_challenges", schema=None) as batch_op:
        batch_op.drop_column("second_factor_verified")
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_column("step_up_email_code_expires")
        batch_op.drop_column("step_up_email_code_hash")
