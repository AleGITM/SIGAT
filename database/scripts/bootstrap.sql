\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('sigat/bootstrap', 0));
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sigat_owner') THEN
        CREATE ROLE sigat_owner NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sigat_migrator') THEN
        CREATE ROLE sigat_migrator NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sigat_auth') THEN
        CREATE ROLE sigat_auth NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sigat_app') THEN
        CREATE ROLE sigat_app LOGIN;
    END IF;
    IF EXISTS (
        SELECT FROM pg_roles WHERE rolname IN ('sigat_owner', 'sigat_migrator', 'sigat_auth', 'sigat_app')
        AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
            OR rolcanlogin <> (rolname = 'sigat_app'))
    ) OR EXISTS (SELECT FROM pg_auth_members WHERE member IN ('sigat_app'::regrole, 'sigat_auth'::regrole))
    THEN
        RAISE EXCEPTION 'Configuración inesperada de roles SIGAT';
    END IF;
END
$$;
GRANT sigat_owner TO sigat_migrator WITH INHERIT FALSE, SET TRUE;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC, sigat_app, sigat_auth', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO sigat_app, sigat_auth, sigat_migrator', current_database()) \gexec
SELECT format('GRANT CREATE, TEMP ON DATABASE %I TO sigat_owner', current_database()) \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC, sigat_app, sigat_auth;
GRANT USAGE ON SCHEMA public TO sigat_owner;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
        WHERE e.extname = 'postgis' AND n.nspname = 'public'
    ) THEN
        RAISE EXCEPTION 'Se requiere PostGIS en el esquema public';
    END IF;
END
$$;
COMMIT;
