CREATE SCHEMA sigat;
CREATE SCHEMA sigat_api;

REVOKE ALL ON SCHEMA sigat, sigat_api FROM PUBLIC;
GRANT USAGE ON SCHEMA sigat_api TO sigat_app;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE DOMAIN sigat.nombre AS text CHECK (VALUE ~ '[^[:space:]]');
CREATE DOMAIN sigat.url AS text CHECK (VALUE ~* '^https?://[^[:space:]]+$');
CREATE DOMAIN sigat.cut_comuna AS varchar(5) CHECK (VALUE ~ '^[0-9]{5}$');
CREATE DOMAIN sigat.anio AS smallint CHECK (VALUE BETWEEN 1900 AND 2100);
CREATE DOMAIN sigat.prioridad AS text CHECK (VALUE IN ('Alta', 'Media', 'Baja'));
CREATE DOMAIN sigat.clp AS bigint CHECK (VALUE BETWEEN 0 AND 9007199254740991);
CREATE DOMAIN sigat.estado_proyecto AS text CHECK (
    VALUE IN ('En formulación', 'En ejecución', 'Finalizado', 'Suspendido')
);

CREATE FUNCTION sigat.geometria_valida(g public.geometry)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog, public, pg_temp
RETURN NOT ST_IsEmpty(g) AND ST_IsValid(g)
   AND ST_XMin(g) >= -180 AND ST_XMax(g) <= 180
   AND ST_YMin(g) >= -90 AND ST_YMax(g) <= 90;
