-- Las capas oficiales se intersectan de forma independiente, sin ajustar sus geometrías.
CREATE OR REPLACE FUNCTION sigat_api.medir_superficie(p_geometrias jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    seleccion geometry := normalizar_seleccion(p_geometrias);
    fuente_comunal jsonb;
    resumen jsonb;
    distritos jsonb;
    fuente_distrital jsonb;
    cubierta_m2 float8;
    fuera_m2 float8;
BEGIN
    SELECT fuente INTO fuente_comunal FROM comunas_geoespaciales LIMIT 1;
    IF fuente_comunal IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
    END IF;

    WITH cortes AS MATERIALIZED (
        SELECT c.cut,c.nombre,c.provincia_cut,c.provincia,
            ST_Covers(seleccion,c.geom) AS completa,
            c.geom AS oficial,
            ST_CollectionExtract(ST_Intersection(seleccion,c.geom),3) AS geom
        FROM comunas_geoespaciales c WHERE ST_Intersects(seleccion,c.geom)
    ), cobertura AS (
        SELECT ST_Union(geom) FILTER (WHERE NOT ST_IsEmpty(geom)) AS geom FROM cortes
    ), detalle AS (
        SELECT coalesce(jsonb_agg(jsonb_build_object('cut',cut,'nombre',nombre,
            'provincia',jsonb_build_object('cut',provincia_cut,'nombre',provincia),
            'relacion',CASE WHEN ST_IsEmpty(geom) THEN 'borde'
                            WHEN completa THEN 'total' ELSE 'parcial' END,
             'metrosCuadrados',area_equal_earth(geom),
            'porcentajeCobertura',CASE WHEN completa THEN 100 ELSE
                least(100,100*area_equal_earth(geom)/nullif(area_equal_earth(oficial),0)) END) ORDER BY cut),'[]'::jsonb) AS comunas
        FROM cortes
    )
    SELECT coalesce(area_equal_earth(geom),0),
        area_equal_earth(CASE WHEN geom IS NULL THEN seleccion
                              ELSE ST_Difference(seleccion,geom) END),detalle.comunas
    INTO cubierta_m2,fuera_m2,resumen
    FROM cobertura CROSS JOIN detalle;

    SELECT jsonb_build_object('titulo',f.titulo,'url',f.url,'revision',f.revision)
    INTO fuente_distrital FROM fuentes f WHERE f.conjunto='distritos-ohiggins-2024' AND f.vigente;
    IF fuente_distrital IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía distrital 2024 vigente disponible' USING ERRCODE='SG503';
    END IF;

    WITH cortes AS MATERIALIZED (
        SELECT d.codigo,d.nombre,d.comuna_cut,c.nombre AS comuna,
               ST_Covers(seleccion,d.geom) AS completa,d.geom AS oficial,
               ST_CollectionExtract(ST_Intersection(seleccion,d.geom),3) AS geom
        FROM distritos_censales d
        JOIN fuentes f ON f.id=d.fuente_id AND f.vigente AND f.conjunto='distritos-ohiggins-2024'
        JOIN comunas c ON c.cut=d.comuna_cut
        WHERE d.anio_censal=2024 AND ST_Intersects(seleccion,d.geom)
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object('codigo',codigo,'nombre',nombre,
        'comunaId',comuna_cut,'comuna',comuna,
        'relacion',CASE WHEN ST_IsEmpty(geom) THEN 'borde' WHEN completa THEN 'total' ELSE 'parcial' END,
        'metrosCuadrados',area_equal_earth(geom),
        'porcentajeCobertura',CASE WHEN completa THEN 100 ELSE
            least(100,100*area_equal_earth(geom)/nullif(area_equal_earth(oficial),0)) END)
        ORDER BY comuna_cut,codigo),'[]'::jsonb) INTO distritos
    FROM cortes;

    -- La superficie seleccionada se mide como la partición topológica completa
    -- en dos piezas disjuntas, con un solo criterio para la cobertura conjunta.
    RETURN jsonb_build_object('seleccionM2',cubierta_m2+fuera_m2,'cubiertaM2',cubierta_m2,'fueraM2',fuera_m2,
        'perimetroMetros',ST_Perimeter(seleccion::geography), 'comunas',resumen,'fuente',fuente_comunal,
        'distritos',distritos,'fuenteDistrital',fuente_distrital);
END
$$;
