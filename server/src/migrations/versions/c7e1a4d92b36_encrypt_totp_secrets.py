"""Encrypt stored authenticator (TOTP) secrets with TOTP_ENCRYPTION_KEY.

Fails with a clear message when users have an authenticator and the key is not
set, so the secrets are never left readable after this revision.

Revision ID: c7e1a4d92b36
Revises: f3c8d2a61b47
Create Date: 2026-12-19

"""

import sqlalchemy as sa
from alembic import op
from flask import current_app

from util.totp_secret_box import PREFIX, fernet_for

revision = "c7e1a4d92b36"
down_revision = "f3c8d2a61b47"
branch_labels = None
depends_on = None

_COLUMNS = ("totp_secret", "totp_pending_secret")


def _rows(connection):
    return connection.execute(
        sa.text(
            "SELECT id, totp_secret, totp_pending_secret FROM users "
            "WHERE totp_secret IS NOT NULL OR totp_pending_secret IS NOT NULL"
        )
    ).fetchall()


def _key() -> str:
    key = current_app.config.get("TOTP_ENCRYPTION_KEY") or ""
    if not key:
        raise RuntimeError(
            "Users have authenticator secrets, so TOTP_ENCRYPTION_KEY must be set before this upgrade. "
            "Set it to a random string of at least 32 characters (openssl rand -hex 32) and keep it: "
            "authenticators stop working if it is lost or changed."
        )
    return key


def upgrade():
    for column in _COLUMNS:
        op.alter_column("users", column, type_=sa.String(255), existing_type=sa.String(64), existing_nullable=True)

    connection = op.get_bind()
    rows = _rows(connection)
    if not rows:
        return
    fernet = fernet_for(_key())
    for row in rows:
        values = {}
        for column in _COLUMNS:
            value = getattr(row, column)
            if value and not value.startswith(PREFIX):
                values[column] = PREFIX + fernet.encrypt(value.encode()).decode()
        if values:
            assignments = ", ".join(f"{column} = :{column}" for column in values)
            connection.execute(sa.text(f"UPDATE users SET {assignments} WHERE id = :id"), {**values, "id": row.id})


def downgrade():
    connection = op.get_bind()
    rows = _rows(connection)
    if rows:
        fernet = fernet_for(_key())
        for row in rows:
            values = {}
            for column in _COLUMNS:
                value = getattr(row, column)
                if value and value.startswith(PREFIX):
                    values[column] = fernet.decrypt(value.removeprefix(PREFIX).encode()).decode()
            if values:
                assignments = ", ".join(f"{column} = :{column}" for column in values)
                connection.execute(sa.text(f"UPDATE users SET {assignments} WHERE id = :id"), {**values, "id": row.id})
    for column in _COLUMNS:
        op.alter_column("users", column, type_=sa.String(64), existing_type=sa.String(255), existing_nullable=True)
