import logging
import os

from psycopg import sql
from sqlalchemy import text

from app import app
from extensions import db

logger = logging.getLogger(__name__)

BACKUP_ROLE = "backup"


def _execute_composed(statement: sql.Composable):
    """
    Run a psycopg-composed statement in the session's transaction. Statements such as CREATE USER and GRANT take no
    bind parameters, so identifiers and literals are quoted by psycopg (sql.Identifier, sql.Literal) instead.
    """
    with db.session.connection().connection.cursor() as cursor:
        cursor.execute(statement)


def add_backup_user():
    with app.app_context():
        # Fetch the password from environment variables
        backup_password = os.environ.get("POSTGRES_BACKUP_PASSWORD")
        if not backup_password:
            logger.warning("Environment variable POSTGRES_BACKUP_PASSWORD is not set. Skipping backup user creation.")
            return

        # Create the backup user with the fetched password
        role_exists = db.session.execute(
            text("SELECT 1 FROM pg_roles WHERE rolname = :role"), {"role": BACKUP_ROLE}
        ).scalar()
        if not role_exists:
            _execute_composed(
                sql.SQL("CREATE USER {} WITH PASSWORD {}").format(
                    sql.Identifier(BACKUP_ROLE), sql.Literal(backup_password)
                )
            )
        db.session.commit()
        logger.info("Backup user created or already exists.")

        # Grant privileges
        database_name = db.session.execute(text("SELECT current_database()")).scalar_one()
        role = sql.Identifier(BACKUP_ROLE)
        _execute_composed(sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(sql.Identifier(database_name), role))
        for statement in (
            "GRANT USAGE ON SCHEMA public TO {}",
            "GRANT SELECT ON ALL TABLES IN SCHEMA public TO {}",
            "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {}",
            "GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO {}",
            "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO {}",
        ):
            _execute_composed(sql.SQL(statement).format(role))
        db.session.commit()
        logger.info("Privileges granted to backup user.")


if __name__ == "__main__":
    add_backup_user()
