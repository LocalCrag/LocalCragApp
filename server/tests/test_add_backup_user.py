import uuid

from sqlalchemy import text

from extensions import db
from migrations.util_scripts import add_backup_user as add_backup_user_module


def _role_exists(role):
    return db.session.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :role"), {"role": role}).scalar() == 1


def test_add_backup_user_quotes_password_and_database_name(client, monkeypatch):
    # The test transaction is rolled back afterwards, which also drops the roles created here.
    role = f"backup_test_{uuid.uuid4().hex[:8]}"
    injected_role = f"injected_{uuid.uuid4().hex[:8]}"
    monkeypatch.setattr(add_backup_user_module, "BACKUP_ROLE", role)
    monkeypatch.setenv("POSTGRES_BACKUP_PASSWORD", f"it's:a %s pass'; CREATE ROLE {injected_role}; --")

    add_backup_user_module.add_backup_user()

    assert _role_exists(role)
    assert not _role_exists(injected_role)
    assert db.session.execute(
        text("SELECT has_database_privilege(:role, current_database(), 'CONNECT')"), {"role": role}
    ).scalar()
    assert db.session.execute(text("SELECT has_table_privilege(:role, 'users', 'SELECT')"), {"role": role}).scalar()


def test_add_backup_user_skips_without_password(client, monkeypatch):
    role = f"backup_test_{uuid.uuid4().hex[:8]}"
    monkeypatch.setattr(add_backup_user_module, "BACKUP_ROLE", role)
    monkeypatch.delenv("POSTGRES_BACKUP_PASSWORD", raising=False)

    add_backup_user_module.add_backup_user()

    assert not _role_exists(role)
