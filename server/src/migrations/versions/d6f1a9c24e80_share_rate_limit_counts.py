"""share rate limit counts

Revision ID: d6f1a9c24e80
Revises: c5e8a1d94b27
Create Date: 2026-12-10 11:10:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "d6f1a9c24e80"
down_revision = "c5e8a1d94b27"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "rate_limit_hits",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("bucket", sa.String(length=64), nullable=False),
        sa.Column("client_key", sa.String(length=64), nullable=False),
        sa.Column("hit_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_rate_limit_hits_bucket_client_hit_at",
        "rate_limit_hits",
        ["bucket", "client_key", "hit_at"],
        unique=False,
    )
    op.create_index("ix_rate_limit_hits_hit_at", "rate_limit_hits", ["hit_at"], unique=False)


def downgrade():
    op.drop_index("ix_rate_limit_hits_hit_at", table_name="rate_limit_hits")
    op.drop_index("ix_rate_limit_hits_bucket_client_hit_at", table_name="rate_limit_hits")
    op.drop_table("rate_limit_hits")
