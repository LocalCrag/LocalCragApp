"""Bring stored ascent ratings into 1-5 and make the rating required.

Ratings above 5 become 5 and below 1 become 1. A missing rating takes the line's
author rating, or 3 when the line has none. Each affected line's community rating
is then recalculated the way util.voting does it.

Revision ID: d4a8b2c6e913
Revises: c7e1a4d92b36
Create Date: 2026-12-19

"""

import statistics

import sqlalchemy as sa
from alembic import op

revision = "d4a8b2c6e913"
down_revision = "c7e1a4d92b36"
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    affected_line_ids = [
        row.line_id
        for row in conn.execute(
            sa.text("SELECT DISTINCT line_id FROM ascents WHERE rating IS NULL OR rating < 1 OR rating > 5")
        )
    ]

    conn.execute(sa.text("UPDATE ascents SET rating = 5 WHERE rating > 5"))
    conn.execute(sa.text("UPDATE ascents SET rating = 1 WHERE rating < 1"))
    conn.execute(
        sa.text(
            """
            UPDATE ascents AS a
            SET rating = CASE WHEN l.author_rating BETWEEN 1 AND 5 THEN l.author_rating ELSE 3 END
            FROM lines AS l
            WHERE a.line_id = l.id AND a.rating IS NULL
            """
        )
    )

    for line_id in affected_line_ids:
        ratings = [
            row.rating
            for row in conn.execute(sa.text("SELECT rating FROM ascents WHERE line_id = :id"), {"id": line_id})
        ]
        if ratings:
            conn.execute(
                sa.text("UPDATE lines SET user_rating = :rating WHERE id = :id"),
                {"rating": round(statistics.mean(ratings)), "id": line_id},
            )

    with op.batch_alter_table("ascents", schema=None) as batch_op:
        batch_op.alter_column("rating", existing_type=sa.Integer(), nullable=False)


def downgrade():
    # The original out-of-range values are not kept, so only the constraint is undone.
    with op.batch_alter_table("ascents", schema=None) as batch_op:
        batch_op.alter_column("rating", existing_type=sa.Integer(), nullable=True)
