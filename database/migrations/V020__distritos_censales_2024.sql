CREATE TEMP TABLE distritos_ine_2024 (
    codigo varchar(7) PRIMARY KEY,
    cut sigat.cut_comuna NOT NULL,
    numero varchar(2) NOT NULL,
    nombre sigat.nombre NOT NULL,
    tipo text NOT NULL,
    wkb text NOT NULL,
    UNIQUE (cut,numero),
    CHECK (codigo = ltrim(cut || numero, '0'))
) ON COMMIT DROP;
\copy distritos_ine_2024 FROM PROGRAM 'gzip -dc datos/distritos-2024-ohiggins.csv.gz' WITH (FORMAT csv, HEADER true)

DO $$
BEGIN
    IF (SELECT count(*) FROM distritos_ine_2024) <> 217
       OR EXISTS (
            (SELECT DISTINCT cut FROM distritos_ine_2024
             EXCEPT SELECT cut FROM sigat.comunas WHERE left(cut,2)='06')
            UNION ALL
            (SELECT cut FROM sigat.comunas WHERE left(cut,2)='06'
             EXCEPT SELECT DISTINCT cut FROM distritos_ine_2024)
       )
       OR (SELECT count(*) FROM (SELECT DISTINCT cut FROM distritos_ine_2024) c) <> 33
    THEN
        RAISE EXCEPTION 'La capa distrital 2024 no coincide con los 217 distritos y 33 CUT de O’Higgins';
    END IF;
END
$$;

ALTER TABLE sigat.distritos_censales
    ALTER COLUMN poblacion DROP NOT NULL,
    ALTER COLUMN viviendas DROP NOT NULL;

WITH fuente AS (
    INSERT INTO sigat.fuentes (
        conjunto,revision,clase,titulo,publicador,url,publicada_el,obtenida_el,
        sha256,referencia_archivo,vigente
    ) VALUES (
        'distritos-ohiggins-2024','cpv2024','oficial','Cartografía Censo 2024 · Distritos de O’Higgins',
        'Instituto Nacional de Estadísticas',
        'https://storage.googleapis.com/bktdescargascenso2024/Cartografia/GEOPARQUET/Cartograf%C3%ADa_censo2024_R06.zip',
        '2025-12-16','2026-12-10 00:00:00-03',
        '6ef884a3e25ff593594978ce8975db936ed1d6ca54462fb618568ba8330af544',
        'Cartografía_censo2024_R06_Distrital.parquet',true
    ) RETURNING id
), formas AS MATERIALIZED (
    SELECT *, ST_Transform(ST_GeomFromWKB(decode(wkb,'hex'),4674),4326) AS geom
    FROM distritos_ine_2024
)
INSERT INTO sigat.distritos_censales (
    fuente_id,codigo,comuna_cut,numero,nombre,fuente_nombre_id,tipo,
    poblacion,viviendas,superficie_km2,anio_censal,geom
)
SELECT f.id,d.codigo,d.cut,d.numero,d.nombre,f.id,d.tipo,
       NULL,NULL,ST_Area(d.geom::geography)/1000000.0,2024,d.geom
FROM formas d CROSS JOIN fuente f;

CREATE VIEW sigat_api.distritos_censales_ediciones AS
SELECT d.codigo,d.comuna_cut AS "comunaId",c.nombre AS comuna,p.nombre AS provincia,
       d.numero,d.nombre,d.tipo,d.poblacion,d.viviendas,d.superficie_km2::double precision AS area,
       d.anio_censal AS "anioCensal",f.url AS fuente,fn.url AS "fuenteNombre",ST_AsGeoJSON(d.geom,15)::jsonb AS geometry
FROM sigat.distritos_censales d
JOIN sigat.fuentes f ON f.id=d.fuente_id
JOIN sigat.fuentes fn ON fn.id=d.fuente_nombre_id
JOIN sigat.comunas c ON c.cut=d.comuna_cut
JOIN sigat.provincias p ON p.cut=c.provincia_cut
WHERE f.vigente AND f.conjunto IN ('distritos-ohiggins','distritos-ohiggins-2024');

GRANT SELECT ON sigat_api.distritos_censales_ediciones TO sigat_app;
