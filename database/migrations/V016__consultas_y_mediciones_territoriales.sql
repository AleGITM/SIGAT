-- Equal Earth (EPSG:8857) conserva áreas sobre WGS 84 en metros y admite
-- selecciones exteriores a la región. La misma proyección rige toda la partición.
CREATE INDEX limites_area_gist ON sigat.limites_comunales
USING gist (public.ST_Transform(geom,8857));

CREATE VIEW sigat.comunas_geoespaciales AS
SELECT c.cut,c.nombre,p.cut AS provincia_cut,p.nombre AS provincia,l.geom,
       public.ST_Transform(l.geom,8857) AS geom_area,
       jsonb_build_object('titulo',f.titulo,'publicador',f.publicador,'url',f.url,
          'revision',f.revision,'publicadaEl',f.publicada_el,'obtenidaEl',f.obtenida_el) AS fuente
FROM sigat.limites_comunales l JOIN sigat.fuentes f ON f.id=l.fuente_id
JOIN sigat.comunas c ON c.cut=l.comuna_cut
JOIN sigat.provincias p ON p.cut=c.provincia_cut
WHERE f.conjunto='dpa-ohiggins' AND f.vigente AND p.region_cut='06';

CREATE FUNCTION sigat.punto_consulta(p_longitud float8,p_latitud float8)
RETURNS public.geometry LANGUAGE plpgsql IMMUTABLE
SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
    IF p_longitud IS NULL OR p_latitud IS NULL OR NOT
        (p_longitud BETWEEN -180 AND 180 AND p_latitud BETWEEN -90 AND 90) THEN
        RAISE EXCEPTION 'Las coordenadas deben estar dentro de los rangos WGS 84' USING ERRCODE='22023';
    END IF;
    RETURN ST_SetSRID(ST_MakePoint(p_longitud,p_latitud),4326);
END
$$;

CREATE FUNCTION sigat.poligono_consulta(p_geojson jsonb)
RETURNS public.geometry LANGUAGE plpgsql IMMUTABLE
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g geometry;
BEGIN
    IF jsonb_typeof(p_geojson) IS DISTINCT FROM 'object'
        OR NOT coalesce(p_geojson->>'type' IN ('Polygon','MultiPolygon'),false)
        OR p_geojson ? 'crs' THEN
        RAISE EXCEPTION 'Se requiere GeoJSON Polygon o MultiPolygon WGS 84' USING ERRCODE='22023';
    END IF;
    BEGIN
        g := ST_GeomFromGeoJSON(p_geojson);
    EXCEPTION WHEN data_exception OR internal_error THEN
        RAISE EXCEPTION 'La estructura GeoJSON no es válida' USING ERRCODE='22023';
    END;
    IF g IS NULL OR ST_IsEmpty(g) OR ST_NDims(g)<>2 OR ST_SRID(g)<>4326 THEN
        RAISE EXCEPTION 'La geometría debe ser bidimensional, WGS 84 y no vacía' USING ERRCODE='22023';
    END IF;
    IF ST_XMax(g)-ST_XMin(g)>=180 THEN
        RAISE EXCEPTION 'La superficie no admite un trazado que abarque 180 grados de longitud'
            USING ERRCODE='22023';
    END IF;
    RETURN g;
END
$$;

CREATE FUNCTION sigat_api.identificar_punto(p_longitud float8,p_latitud float8)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    punto geometry := punto_consulta(p_longitud,p_latitud);
    fuente_comunal jsonb;
    comunas jsonb;
    interiores integer;
BEGIN
    SELECT fuente INTO fuente_comunal FROM comunas_geoespaciales LIMIT 1;
    IF fuente_comunal IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
    END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object('cut',c.cut,'nombre',c.nombre,
           'provincia',jsonb_build_object('cut',c.provincia_cut,'nombre',c.provincia),
           'relacion',CASE WHEN ST_Contains(c.geom,punto) THEN 'interior' ELSE 'borde' END,
           'estadoZonal',CASE WHEN z.coincidencias IS NOT NULL THEN 'con_coincidencias'
                            WHEN z.disponibles>0 THEN 'sin_coincidencias' ELSE 'sin_cobertura_zonal' END,
           'zonas',coalesce(z.coincidencias,'[]'::jsonb)) ORDER BY c.cut),'[]'::jsonb),
           count(*) FILTER (WHERE ST_Contains(c.geom,punto))
    INTO comunas,interiores
    FROM comunas_geoespaciales c
    CROSS JOIN LATERAL (
        SELECT count(*) AS disponibles,
           jsonb_agg(jsonb_build_object('id',zr.id,'nombre',zr.nombre,
              'fuente',jsonb_build_object('titulo',fz.titulo,'url',fz.url,'revision',fz.revision))
              ORDER BY zr.id) FILTER (WHERE ST_Covers(zr.geom,punto)) AS coincidencias
        FROM zonas_referencia zr JOIN fuentes fz ON fz.id=zr.fuente_id
        WHERE zr.comuna_cut=c.cut AND zr.tipo='geografica' AND zr.activa
    ) z
    WHERE ST_Covers(c.geom,punto);

    RETURN jsonb_build_object('estado',CASE jsonb_array_length(comunas)
        WHEN 0 THEN 'fuera_de_cobertura'
        WHEN 1 THEN CASE WHEN interiores=1 THEN 'interior' ELSE 'borde' END
        ELSE CASE WHEN interiores=0 THEN 'limite_compartido' ELSE 'coincidencia_multiple' END END,
        'comunas',comunas,'fuente',fuente_comunal);
END
$$;

CREATE FUNCTION sigat_api.medir_superficie(p_geometrias jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    seleccion geometry;
    piezas geometry[];
    proyectadas geometry[];
    vertices bigint;
    fuente_comunal jsonb;
    resumen jsonb;
    seleccion_m2 float8;
    cubierta_m2 float8;
    fuera_m2 float8;
    tolerancia float8;
BEGIN
    IF jsonb_typeof(p_geometrias) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Selecciona una o más superficies' USING ERRCODE='22023';
    END IF;
    IF jsonb_array_length(p_geometrias) NOT BETWEEN 1 AND 20 THEN
        RAISE EXCEPTION 'Selecciona entre 1 y 20 superficies' USING ERRCODE='22023';
    END IF;

    WITH entradas AS MATERIALIZED (
        SELECT poligono_consulta(g) AS geom FROM jsonb_array_elements(p_geometrias) AS entrada(g)
    )
    SELECT sum(ST_NPoints(geom)),array_agg(geom) INTO vertices,piezas FROM entradas;
    IF vertices>5000 THEN
        RAISE EXCEPTION 'La selección admite hasta 5.000 vértices en total' USING ERRCODE='22023';
    END IF;
    IF EXISTS (SELECT FROM unnest(piezas) AS g WHERE NOT sigat.geometria_valida(g)) THEN
        RAISE EXCEPTION 'Hay una superficie inválida o con coordenadas fuera de rango' USING ERRCODE='22023';
    END IF;
    SELECT array_agg(ST_Transform(g,8857)) INTO proyectadas FROM unnest(piezas) AS g;
    IF EXISTS (SELECT FROM unnest(proyectadas) AS g WHERE NOT ST_IsValid(g)) THEN
        RAISE EXCEPTION 'Hay una superficie inválida al proyectarla para medir' USING ERRCODE='22023';
    END IF;
    seleccion := ST_UnaryUnion(ST_Collect(proyectadas));

    SELECT fuente INTO fuente_comunal FROM comunas_geoespaciales LIMIT 1;
    IF fuente_comunal IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
    END IF;

    WITH cortes AS MATERIALIZED (
        SELECT c.cut,c.nombre,c.provincia_cut,c.provincia,
            ST_Covers(seleccion,c.geom_area) AS completa,
            ST_CollectionExtract(ST_Intersection(seleccion,c.geom_area),3) AS geom
        FROM comunas_geoespaciales c
        WHERE ST_Intersects(seleccion,c.geom_area)
    ), cobertura AS (
        SELECT ST_Union(geom) FILTER (WHERE NOT ST_IsEmpty(geom)) AS geom FROM cortes
    ), partes AS (
        SELECT geom AS cubierta,CASE WHEN geom IS NULL THEN seleccion
                                     ELSE ST_Difference(seleccion,geom) END AS exterior
        FROM cobertura
    ), detalle AS (
        SELECT coalesce(jsonb_agg(jsonb_build_object('cut',cut,'nombre',nombre,
            'provincia',jsonb_build_object('cut',provincia_cut,'nombre',provincia),
            'relacion',CASE WHEN ST_IsEmpty(geom) THEN 'borde'
                            WHEN completa THEN 'total' ELSE 'parcial' END,
            'metrosCuadrados',ST_Area(geom)) ORDER BY cut),'[]'::jsonb) AS comunas
        FROM cortes
    )
    SELECT ST_Area(seleccion),
           -- Si la diferencia geométrica está vacía, la cubierta es toda la selección.
           CASE WHEN ST_IsEmpty(exterior) THEN ST_Area(seleccion)
                ELSE coalesce(ST_Area(cubierta),0) END,
           ST_Area(exterior),detalle.comunas
    INTO seleccion_m2,cubierta_m2,fuera_m2,resumen
    FROM partes CROSS JOIN detalle;

    -- Margen de coma flotante, de 1 cm² para áreas pequeñas o 10^-12 del total.
    -- La comprobación no modifica las superficies calculadas.
    tolerancia := greatest(0.0001,seleccion_m2*1e-12);
    IF cubierta_m2>seleccion_m2 OR abs(seleccion_m2-cubierta_m2-fuera_m2)>tolerancia THEN
        RAISE EXCEPTION 'No fue posible reconciliar las superficies de la selección' USING ERRCODE='SG422';
    END IF;
    RETURN jsonb_build_object('seleccionM2',seleccion_m2,'cubiertaM2',cubierta_m2,'fueraM2',fuera_m2,
        'comunas',resumen,'fuente',fuente_comunal);
END
$$;

CREATE FUNCTION sigat_api.medir_distancia(p_lon_a float8,p_lat_a float8,p_lon_b float8,p_lat_b float8)
RETURNS float8 LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp
RETURN public.ST_Distance(sigat.punto_consulta(p_lon_a,p_lat_a)::public.geography,
                          sigat.punto_consulta(p_lon_b,p_lat_b)::public.geography);

REVOKE ALL ON FUNCTION sigat_api.identificar_punto(float8,float8),sigat_api.medir_superficie(jsonb),
    sigat_api.medir_distancia(float8,float8,float8,float8) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.identificar_punto(float8,float8),sigat_api.medir_superficie(jsonb),
    sigat_api.medir_distancia(float8,float8,float8,float8) TO sigat_app;
