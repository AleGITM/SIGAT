CREATE TEMP TABLE insumos (clave text PRIMARY KEY, datos jsonb NOT NULL) ON COMMIT DROP;
\copy insumos FROM PROGRAM 'gzip -dc datos/territorio.csv.gz' WITH (FORMAT csv)

INSERT INTO sigat.fuentes (conjunto,revision,clase,titulo,publicador,url,publicada_el,obtenida_el,sha256,referencia_archivo)
SELECT s.conjunto,s.revision,s.clase,s.titulo,s.publicador,s.url,s.publicada_el,
       s.obtenida_el::timestamp AT TIME ZONE 'America/Santiago',s.sha256,s.referencia_archivo
FROM insumos i CROSS JOIN LATERAL jsonb_to_recordset(i.datos) AS s(
    conjunto text,revision text,clase text,titulo text,publicador text,url text,publicada_el date,
    obtenida_el date,sha256 text,referencia_archivo text
) WHERE i.clave='fuentes';

CREATE TEMP VIEW ficha AS
SELECT m.d AS d, m.d ->> 'id' AS cut
FROM insumos i CROSS JOIN LATERAL jsonb_array_elements(i.datos) m(d)
WHERE i.clave='municipalidades';

INSERT INTO sigat.municipalidades (comuna_cut,nombre,aliases)
SELECT cut,d ->> 'municipalidad', ARRAY(SELECT DISTINCT alias FROM jsonb_array_elements_text(d -> 'aliases') a(alias) ORDER BY alias)
FROM ficha;

INSERT INTO sigat.contactos_municipales (comuna_cut,tipo,valor,uso,fuente_id,clave_origen,consultado_el)
SELECT m.cut, c.tipo, c.d ->> 'valor', c.d ->> 'ambito', f.id, m.cut,
       (f.obtenida_el AT TIME ZONE 'America/Santiago')::date
FROM ficha m CROSS JOIN LATERAL (VALUES
    ('direccion',m.d -> 'direccion'), ('telefono',m.d -> 'telefono'),
    ('correo',m.d -> 'correo'), ('sitio_web',m.d -> 'sitioWeb')
) c(tipo,d)
JOIN sigat.fuentes f ON f.conjunto = c.d ->> 'fuente_id' AND f.revision = '1494058';

INSERT INTO sigat.edificios_municipales (
    comuna_cut,estado,geom,geom_historica,direccion_historica,fuente_id,clave_origen,revisado_el,observacion
)
SELECT m.cut, e.d ->> 'estado',
       ST_SetSRID(ST_MakePoint((e.d #>> '{coordinates,0}')::float8,(e.d #>> '{coordinates,1}')::float8),4326),
       ST_SetSRID(ST_MakePoint((e.d #>> '{referenciaHistorica,coordinates,0}')::float8,
                              (e.d #>> '{referenciaHistorica,coordinates,1}')::float8),4326),
       e.d #>> '{referenciaHistorica,direccion}', f.id, e.d ->> 'sourceRecordId',
       (e.d ->> 'revisadoEl')::date,e.d ->> 'observacion'
FROM ficha m CROSS JOIN LATERAL (SELECT m.d -> 'edificio' AS d) e
JOIN sigat.fuentes f ON f.conjunto='sedes-subdere' AND f.revision='1494058'
WHERE e.d ->> 'estado' IS NOT NULL;

INSERT INTO sigat.fotos_municipales (
    comuna_cut,fuente_id,url_original,ruta_publicada,autor,licencia,url_licencia,
    descripcion,fecha_captura,revisada_el,cambios
)
SELECT m.cut, f.id, p.d ->> 'original', p.d ->> 'src', p.d ->> 'author', p.d ->> 'license',
       p.d ->> 'licenseUrl', p.d ->> 'description', (p.d ->> 'fecha_captura')::date,
       (p.d ->> 'checkedAt')::date,p.d ->> 'changes'
FROM ficha m CROSS JOIN LATERAL (SELECT m.d -> 'fotografia' AS d) p
JOIN sigat.fuentes f ON f.conjunto = p.d ->> 'fuente_id' AND f.revision='1494058';

INSERT INTO sigat.limites_comunales (comuna_cut,fuente_id,geom)
SELECT l.d #>> '{properties,codigo}', f.id, ST_Multi(ST_GeomFromGeoJSON(l.d -> 'geometry'))
FROM insumos i CROSS JOIN LATERAL jsonb_array_elements(i.datos) l(d)
JOIN sigat.fuentes f ON f.conjunto='dpa-ohiggins' AND f.revision='1494058'
WHERE i.clave='limites';

INSERT INTO sigat.distritos_censales (
    fuente_id,codigo,comuna_cut,numero,nombre,fuente_nombre_id,tipo,
    poblacion,viviendas,superficie_km2,anio_censal,geom
)
SELECT f.id,p.d ->> 'CODIGO_C17',lpad(p.d ->> 'COMUNA',5,'0'),lpad(p.d ->> 'COD_DISTRI',2,'0'),
       p.d ->> 'nombre', fn.id, p.d ->> 'TIPO_DISTR',(p.d ->> 'T_POB')::bigint,
       (p.d ->> 'T_VIV')::bigint,(p.d ->> 'SUPERFICIE__KM2_')::numeric,(p.d ->> 'anio')::smallint,
       ST_Multi(ST_GeomFromGeoJSON(l.d -> 'geometry'))
FROM insumos i CROSS JOIN LATERAL jsonb_array_elements(i.datos) l(d)
CROSS JOIN LATERAL (SELECT l.d -> 'properties' AS d) p
JOIN sigat.fuentes f ON f.conjunto='distritos-ohiggins' AND f.revision='1494058'
JOIN sigat.fuentes fn ON fn.conjunto='nombres-censo-2017' AND fn.revision='1494058'
WHERE i.clave='distritos';

DO $$
BEGIN
    IF (SELECT count(*) FROM ficha m JOIN sigat.comunas c ON c.cut=m.cut AND c.nombre=m.d ->> 'nombre') <> 33
       OR (SELECT count(*) FROM sigat.municipalidades) <> 33
       OR (SELECT count(*) FROM sigat.limites_comunales) <> 33
       OR (SELECT count(*) FROM sigat.distritos_censales WHERE comuna_cut='06301' AND anio_censal=2017) <> 13
       OR (SELECT count(*) FROM sigat.distritos_censales) <> 13
       OR (SELECT count(*) FROM sigat.contactos_municipales) <> 132
       OR (SELECT count(*) FROM sigat.fotos_municipales) <> 9
       OR (SELECT count(*) FROM sigat.edificios_municipales) <> 33
       OR (SELECT array_agg(comuna_cut ORDER BY comuna_cut)::text[] FROM sigat.edificios_municipales
           WHERE estado='pendiente' AND geom_historica IS NOT NULL) <> ARRAY['06106','06115','06305']
       OR EXISTS (SELECT FROM sigat.edificios_municipales e JOIN sigat.limites_comunales l USING (comuna_cut)
                  WHERE e.geom IS NOT NULL AND NOT ST_Covers(l.geom,e.geom))
    THEN
        RAISE EXCEPTION 'Los insumos territoriales difieren del manifiesto aprobado';
    END IF;
END
$$;

UPDATE sigat.fuentes SET vigente=true
WHERE conjunto IN ('dpa-ohiggins','distritos-ohiggins') AND revision='1494058';

DROP VIEW ficha;
