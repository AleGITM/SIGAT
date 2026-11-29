\set ON_ERROR_STOP on
BEGIN;
SELECT r.rolname AS operador_validado
FROM pg_roles r
WHERE r.rolname=:'operador' AND r.rolcanlogin
  AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
  AND r.rolname NOT IN ('sigat_app','sigat_auth')
  AND NOT pg_has_role(r.oid,'sigat_owner','USAGE')
  AND NOT pg_has_role(r.oid,'sigat_app','MEMBER')
  AND NOT pg_has_role(r.oid,'sigat_auth','MEMBER')
\gset
SELECT format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),:'operador_validado') \gexec
SELECT format('GRANT sigat_migrator TO %I WITH INHERIT FALSE, SET TRUE, ADMIN FALSE',:'operador_validado') \gexec
COMMIT;
