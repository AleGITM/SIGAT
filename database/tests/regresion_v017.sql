BEGIN;
DO $$
BEGIN
    IF current_database() !~ '^sigat_pruebas_[a-z0-9_]+$' THEN
        RAISE EXCEPTION 'La regresión de V017 requiere una base aislada';
    END IF;
END $$;

SET LOCAL ROLE sigat_owner;
SET LOCAL search_path=pg_catalog,public,pg_temp;
DO $$
DECLARE
    fixture uuid := '10000000-0000-0000-0000-000000000001';
    fuente bigint := (SELECT id FROM sigat.fuentes WHERE conjunto='fixture');
    centro geometry := ST_SetSRID(ST_MakePoint(-70.990,-34.586),4326);
    rancagua geometry := ST_SetSRID(ST_MakePoint(-70.740,-34.170),4326);
BEGIN
    ASSERT EXISTS (SELECT FROM sigat.comunas_geoespaciales WHERE cut='06301' AND ST_Contains(geom,centro)), 'Centro de fixture';
    ASSERT EXISTS (SELECT FROM sigat.comunas_geoespaciales WHERE cut='06101' AND ST_Contains(geom,rancagua)), 'Centro de Rancagua';
    INSERT INTO sigat.recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por,id)
    VALUES
        ('Alta exacta', '06301', 2, 'espacios-plazas', 1, 2099, '2099-01-01', 'Media', 9007199254740991, centro, fuente, now(), fixture, fixture, 9007199254700001),
        ('Límite exterior', '06301', 2, 'espacios-plazas', 1, 2099, '2099-01-01', 'Media', 0, ST_Point(-70.98,-34.586,4326), fuente, now(), fixture, fixture, DEFAULT),
        ('Sin coordenadas', '06301', 2, 'espacios-plazas', 1, 2099, '2099-01-01', 'Media', 600, NULL, NULL, NULL, fixture, fixture, DEFAULT),
        ('Coordenadas sin verificar', '06301', 2, 'espacios-plazas', 1, 2099, '2099-01-01', 'Media', 700, centro, fuente, NULL, fixture, fixture, DEFAULT),
        ('Otra comuna sin coordenadas', '06201', 2, 'espacios-plazas', 1, 2099, '2099-01-01', 'Media', 800, NULL, NULL, NULL, fixture, fixture, DEFAULT),
        ('Interior del hueco', '06301', 1, 'infra-equipamiento', 1, 2099, '2099-01-01', 'Media', 900, ST_Point(-70.994,-34.588,4326), fuente, now(), fixture, fixture, DEFAULT),
        ('Borde del hueco', '06301', 1, 'infra-equipamiento', 1, 2099, '2099-01-01', 'Media', 1100, ST_Point(-70.996,-34.588,4326), fuente, now(), fixture, fixture, DEFAULT);
    INSERT INTO sigat.recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
    VALUES ('CUT discrepante','06101',2,'espacios-plazas',1,2099,'2099-01-01','Media',900,centro,fuente,now(),fixture,fixture),
           ('Fuera de cobertura','06301',2,'espacios-plazas',1,2099,'2099-01-01','Media',800,ST_Point(-73,-34.586,4326),fuente,now(),fixture,fixture);
    INSERT INTO sigat.proyectos(nombre,comuna_cut,area_id,subarea_slug,anio,fecha_presupuestaria,prioridad,presupuesto,estado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por,id)
    VALUES ('Proyecto discontinuo', '06101', 2, 'espacios-plazas', 2099, '2099-01-01', 'Media', 9007199254740990, 'En ejecución',
        rancagua, fuente, now(), fixture, fixture, 9007199254700001);
END $$;
DO $$
DECLARE comparacion record;
BEGIN
    WITH muestras AS (
        SELECT c.cut,c.geom AS limite,ST_Translate(p.geom,dx,dy) AS punto
        FROM sigat.comunas_geoespaciales c
        CROSS JOIN LATERAL (SELECT geom FROM ST_DumpPoints(c.geom) LIMIT 30) AS p
        CROSS JOIN (VALUES (0.,0.),(.002,-.002),(-.002,.002),(.08,0.),(0.,-.08)) AS delta(dx,dy)
        UNION ALL
        SELECT cut,geom,ST_PointOnSurface(geom) FROM sigat.comunas_geoespaciales
    ), resultados AS (
        SELECT ST_Covers(limite,punto) AS directo,
            sigat.compatibilidad_celda(limite,floor(ST_X(punto)*20)::int,floor(ST_Y(punto)*20)::int) AS celda
        FROM muestras
    )
    SELECT count(*) AS muestras, count(*) FILTER (WHERE celda IS TRUE) AS interiores,
        count(*) FILTER (WHERE celda IS FALSE) AS exteriores, count(*) FILTER (WHERE celda IS NULL) AS ambiguas,
        count(*) FILTER (WHERE celda IS NOT NULL AND celda<>directo) AS diferencias
    INTO comparacion FROM resultados;
    ASSERT comparacion.muestras>4000 AND comparacion.interiores>0 AND comparacion.exteriores>0
        AND comparacion.ambiguas>0 AND comparacion.diferencias=0, comparacion::text;
END $$;

DO $$
DECLARE
    principal geometry := ST_GeomFromText('POLYGON((-71 -34.59,-70.98 -34.59,-70.98 -34.58,-71 -34.58,-71 -34.59),(-70.996 -34.589,-70.992 -34.589,-70.992 -34.587,-70.996 -34.587,-70.996 -34.589))',4326);
    remota geometry := ST_MakeEnvelope(-70.748,-34.177,-70.731,-34.161,4326);
    superpuesta geometry := ST_MakeEnvelope(-70.991,-34.587,-70.989,-34.585,4326);
    superficies jsonb := jsonb_build_array(ST_AsGeoJSON(ST_Multi(ST_Collect(principal,remota)))::jsonb,ST_AsGeoJSON(superpuesta)::jsonb);
    r jsonb;
BEGIN
    r := sigat_api.analizar_inversiones_espaciales(superficies,NULL,NULL,2099,NULL,NULL);
    ASSERT r->>'cantidad'='3' AND r->'financiamiento' @> '{"independientes":"9007199254740991","presupuesto":"9007199254740990","asignado":"0","pendiente":"9007199254740990"}'
         AND r->>'excluidos'='2' AND r->>'inconsistencias'='1', r::text;
    ASSERT jsonb_array_length(r->'registros')=3 AND r->'fuente'->>'revision' IS NOT NULL, r::text;
    ASSERT (SELECT count(*) FROM jsonb_array_elements(r->'registros') AS item
            WHERE item->>'id'='9007199254700001')=2, 'El tipo distingue los ID coincidentes';
    ASSERT r->'distribucion' @> '[{"dimension":"tipo","clave":"proyectos","cantidad":1,"presupuesto":"9007199254740990","recursosClp":"0"},{"dimension":"comuna","clave":"06301","cantidad":2},{"dimension":"area","clave":"2","cantidad":3},{"dimension":"anio","clave":"2099","cantidad":3}]', r::text;

    r := sigat_api.analizar_inversiones_espaciales(superficies,'06301',2,2099,1,'recursos');
    ASSERT r->>'cantidad'='2' AND r->'financiamiento'->>'independientes'='9007199254740991' AND r->>'excluidos'='2', r::text;
    r := sigat_api.analizar_inversiones_espaciales(jsonb_build_array(ST_AsGeoJSON(ST_MakeEnvelope(-70.981,-34.5865,-70.98,-34.5855,4326))::jsonb),NULL,NULL,2099,NULL,NULL);
    ASSERT r->>'cantidad'='1' AND r->'financiamiento'->>'independientes'='0', r::text;
    r := sigat_api.analizar_inversiones_espaciales(jsonb_build_array(ST_AsGeoJSON(ST_MakeEnvelope(0,0,1,1,4326))::jsonb),NULL,NULL,NULL,NULL,NULL);
    ASSERT r->>'cantidad'='0' AND r->>'excluidos'='0' AND r->'distribucion'='[]', r::text;
    ASSERT (SELECT recursos FROM sigat_api.resumen('06301',2,2099,NULL,'comuna'))=5, 'El resumen convencional conserva registros sin verificar';
    r := sigat_api.inversiones_proximas(-70.99,-34.586,1000,NULL,2,2099,NULL,NULL);
    ASSERT r->>'cantidad'='2' AND r->>'inconsistencias'='1', r::text;
    ASSERT r->'registros'->0->>'nombre'='Alta exacta' AND r->'registros'->0->>'metros'='0', r::text;
    ASSERT r->'registros'->1->>'nombre'='Límite exterior' AND (r->'registros'->1->>'metros')::float8 BETWEEN 910 AND 930, r::text;
    r := sigat_api.inversiones_proximas(-70.99,-34.586,900,NULL,2,2099,NULL,NULL);
    ASSERT r->>'cantidad'='1', r::text;

    r := sigat_api.inversiones_proximas(-73,-34.586,100,NULL,NULL,NULL,NULL,NULL);
    ASSERT r->>'cantidad'='0' AND r->>'inconsistencias'='1',r::text;
    r := sigat_api.medir_superficie(superficies);
    ASSERT abs((r->>'seleccionM2')::float8-(r->>'cubiertaM2')::float8-(r->>'fueraM2')::float8)<0.0001,r::text;
    ASSERT sigat_api.identificar_punto(-70.99,-34.586)->>'estado'='interior';
END $$;

DO $$
DECLARE
    comunas record;
    centro geometry;
    zona bigint := 1;
    fuente bigint := (SELECT id FROM sigat.fuentes WHERE conjunto='fixture');
    fixture uuid := '10000000-0000-0000-0000-000000000001';
    r jsonb;
BEGIN
    SELECT a.cut AS primera,b.cut AS segunda,a.geom AS ga,b.geom AS gb INTO comunas
    FROM sigat.comunas_geoespaciales a
    JOIN sigat.comunas_geoespaciales b ON a.cut<b.cut AND ST_Touches(a.geom,b.geom)
    ORDER BY a.cut,b.cut LIMIT 1;
    SELECT p.geom INTO centro FROM ST_DumpPoints(ST_Intersection(comunas.ga,comunas.gb)) p
    WHERE ST_Covers(comunas.ga,p.geom) AND ST_Covers(comunas.gb,p.geom) LIMIT 1;
    ASSERT centro IS NOT NULL;
    INSERT INTO sigat.recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
    VALUES ('Límite primera comuna',comunas.primera,2,'espacios-plazas',zona,2097,'2097-01-01','Media',10,centro,fuente,now(),fixture,fixture),
           ('Límite segunda comuna',comunas.segunda,2,'espacios-plazas',zona,2097,'2097-01-01','Media',20,centro,fuente,now(),fixture,fixture);
    r := sigat_api.inversiones_proximas(ST_X(centro),ST_Y(centro),1,NULL,NULL,2097,NULL,NULL);
    ASSERT r->>'cantidad'='2' AND r->>'inconsistencias'='0',r::text;
    r := sigat_api.analizar_inversiones_espaciales(jsonb_build_array(ST_AsGeoJSON(ST_Envelope(ST_Buffer(centro,.01)))::jsonb),NULL,NULL,2097,NULL,NULL);
    ASSERT r->>'cantidad'='2' AND r->'financiamiento'->>'independientes'='30' AND r->>'inconsistencias'='0',r::text;
END $$;
RESET ROLE;
ROLLBACK;
