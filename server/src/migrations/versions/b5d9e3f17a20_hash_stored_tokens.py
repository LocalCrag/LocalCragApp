"""Store session ids, two-factor challenge ids and emailed link tokens as SHA-256.

The values are hashed in place, so signed-in browsers, open login challenges and
links already in someone's inbox keep working. The application hashes the
presented token the same way before it looks it up.

Revision ID: b5d9e3f17a20
Revises: f3c8d2a61b47
Create Date: 2026-12-19

"""

from alembic import op

revision = "b5d9e3f17a20"
down_revision = "f3c8d2a61b47"
branch_labels = None
depends_on = None

_HASHED_COLUMNS = (
    ("sessions", "id"),
    ("two_factor_challenges", "id"),
    # Holds the reset token a reset challenge was issued for. It is compared with users.reset_password_hash.
    ("two_factor_challenges", "reset_token"),
    ("users", "reset_password_hash"),
    ("users", "activation_hash"),
    ("users", "new_email_hash"),
)


def upgrade():
    for table, column in _HASHED_COLUMNS:
        op.execute(
            f"UPDATE {table} SET {column} = encode(sha256(convert_to({column}::text, 'UTF8')), 'hex') "
            f"WHERE {column} IS NOT NULL"
        )


def downgrade():
    # A hash cannot be turned back into the token. Sessions and open links end instead.
    op.execute("DELETE FROM sessions")
    op.execute("DELETE FROM two_factor_challenges")
    op.execute(
        "UPDATE users SET reset_password_hash = NULL, reset_password_hash_created = NULL, "
        "activation_hash = NULL, new_email = NULL, new_email_hash = NULL, new_email_hash_created = NULL"
    )
