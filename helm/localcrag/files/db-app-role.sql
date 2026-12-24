-- Creates LocalCrag's database role and gives it the database and everything in
-- the public schema. The server connects with this role instead of the superuser
-- that created the cluster, so a SQL injection or a stolen server environment
-- cannot read files, run programs or reach other databases on the host.
--
-- Run it as the superuser, connected to the LocalCrag database. It reads the role
-- from the environment, so the password never appears on a command line:
--   APP_DB_USER=localcrag_app APP_DB_PASSWORD=... \
--     psql -U <superuser> -d <database> -f db-app-role.sql
-- It is idempotent: Helm runs it before every server start, Docker Compose on
-- every `docker compose up`, so objects restored or created by the superuser are
-- handed over again.

\set ON_ERROR_STOP on
-- Look names up in the system catalog only. The database owner may set the
-- database's search_path and create objects in public, so without this line a
-- view named pg_roles or a function named format could run here as the superuser.
SET search_path = pg_catalog, pg_temp;
\getenv app_user APP_DB_USER
\getenv app_password APP_DB_PASSWORD
\if :{?app_user}
\else
  DO $$ BEGIN RAISE EXCEPTION 'APP_DB_USER is not set'; END $$;
\endif
\if :{?app_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'APP_DB_PASSWORD is not set'; END $$;
\endif

SELECT format('CREATE ROLE %I LOGIN', :'app_user')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'app_user')
\gexec

ALTER ROLE :"app_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    PASSWORD :'app_password';

-- The database owner may create trusted extensions (uuid-ossp, fuzzystrmatch) and
-- owns the public schema on Postgres 15 and later.
SELECT format('ALTER DATABASE %I OWNER TO %I', current_database(), :'app_user')
\gexec
ALTER SCHEMA public OWNER TO :"app_user";

SET localcrag.app_user = :'app_user';

DO $$
DECLARE
    app text := current_setting('localcrag.app_user');
    r record;
BEGIN
    -- Tables, views and standalone sequences. Indexes and the sequences behind
    -- serial or identity columns follow their table.
    FOR r IN
        SELECT c.oid::regclass AS obj, c.relkind
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
          AND pg_get_userbyid(c.relowner) <> app
          AND NOT EXISTS (
              SELECT FROM pg_depend d
              WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid
                AND (d.deptype = 'e' OR (c.relkind = 'S' AND d.deptype IN ('a', 'i')))
          )
    LOOP
        EXECUTE format(
            'ALTER %s %s OWNER TO %I',
            CASE r.relkind
                WHEN 'S' THEN 'SEQUENCE'
                WHEN 'v' THEN 'VIEW'
                WHEN 'm' THEN 'MATERIALIZED VIEW'
                WHEN 'f' THEN 'FOREIGN TABLE'
                ELSE 'TABLE'
            END,
            r.obj, app
        );
    END LOOP;

    -- Enums, domains and composite types. Migrations add enum values, which
    -- only the owner may do.
    FOR r IN
        SELECT t.oid::regtype AS typ, t.typtype
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        LEFT JOIN pg_class c ON c.oid = t.typrelid
        WHERE n.nspname = 'public'
          AND (t.typtype IN ('e', 'd', 'r') OR (t.typtype = 'c' AND c.relkind = 'c'))
          AND pg_get_userbyid(t.typowner) <> app
          AND NOT EXISTS (
              SELECT FROM pg_depend d
              WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e'
          )
    LOOP
        EXECUTE format(
            'ALTER %s %s OWNER TO %I',
            CASE WHEN r.typtype = 'd' THEN 'DOMAIN' ELSE 'TYPE' END,
            r.typ, app
        );
    END LOOP;

    -- Functions and procedures that do not belong to an extension.
    FOR r IN
        SELECT p.oid::regprocedure AS fn
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND pg_get_userbyid(p.proowner) <> app
          AND NOT EXISTS (
              SELECT FROM pg_depend d
              WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
          )
    LOOP
        EXECUTE format('ALTER ROUTINE %s OWNER TO %I', r.fn, app);
    END LOOP;
END
$$;
