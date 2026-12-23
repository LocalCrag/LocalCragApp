-- Creates the read-only database role of the Helm backup CronJob. pg_dump needs to
-- read every table and sequence, which pg_read_all_data grants, but nothing more: the
-- role cannot change data, create objects, or use the superuser's access to files and
-- programs on the database host. The restore Job still uses the superuser, because it
-- replaces the database.
--
-- Run it as the superuser. It reads the role from the environment, so the password
-- never appears on a command line:
--   BACKUP_DB_USER=localcrag_backup BACKUP_DB_PASSWORD=... \
--     psql -U <superuser> -d <database> -f db-backup-role.sql
-- It is idempotent: Helm runs it before every server start while backups are enabled.

\set ON_ERROR_STOP on
\getenv backup_user BACKUP_DB_USER
\getenv backup_password BACKUP_DB_PASSWORD
\if :{?backup_user}
\else
  DO $$ BEGIN RAISE EXCEPTION 'BACKUP_DB_USER is not set'; END $$;
\endif
\if :{?backup_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'BACKUP_DB_PASSWORD is not set'; END $$;
\endif

SELECT format('CREATE ROLE %I LOGIN', :'backup_user')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'backup_user')
\gexec

ALTER ROLE :"backup_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    PASSWORD :'backup_password';
SELECT format('GRANT pg_read_all_data TO %I', :'backup_user')
WHERE NOT pg_has_role(:'backup_user', 'pg_read_all_data', 'MEMBER')
\gexec
-- Every session of the role is read-only, even if a privilege is added by mistake.
ALTER ROLE :"backup_user" SET default_transaction_read_only = on;
