"""Give email changes a separate cancel token for the previous address.

Pending changes are dropped: their one token was mailed to both addresses, so it
could confirm the change from the old inbox. Those links expire after 24 hours anyway.

Revision ID: c7e2a9d4f615
Revises: a3f6c9e2d184
Create Date: 2026-12-20

"""

import sqlalchemy as sa
from alembic import op

revision = "c7e2a9d4f615"
down_revision = "a3f6c9e2d184"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("new_email_cancel_hash", sa.String(length=120), nullable=True))
    op.execute("UPDATE users SET new_email = NULL, new_email_hash = NULL, new_email_hash_created = NULL")


def downgrade():
    # Without the cancel token the previous inbox could not stop a pending change.
    op.execute("UPDATE users SET new_email = NULL, new_email_hash = NULL, new_email_hash_created = NULL")
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_column("new_email_cancel_hash")
