-- Las relaciones topológicas se resuelven en WGS 84, incluidos los contactos
-- sin área. Equal Earth se utiliza exclusivamente para medir los polígonos.
CREATE FUNCTION sigat.normalizar_seleccion(p_geometrias jsonb)
RETURNS public.geometry LANGUAGE plpgsql IMMUTABLE
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    piezas geometry[];
    vertices bigint;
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
    RETURN ST_UnaryUnion(ST_Collect(piezas));
END
$$;

CREATE FUNCTION sigat.area_equal_earth(g public.geometry)
RETURNS float8 LANGUAGE sql IMMUTABLE STRICT
SET search_path=pg_catalog,public,pg_temp
-- Segmenta los bordes antes de proyectar y limita el trabajo añadido en
-- geometrías extensas. Las partes sin superficie se miden como cero.
RETURN ST_Area(ST_Transform(ST_Segmentize(g,greatest(0.005,ST_Perimeter(g)/20000)),8857));

CREATE OR REPLACE FUNCTION sigat_api.medir_superficie(p_geometrias jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    seleccion geometry := normalizar_seleccion(p_geometrias);
    fuente_comunal jsonb;
    resumen jsonb;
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
            ST_CollectionExtract(ST_Intersection(seleccion,c.geom),3) AS geom
        FROM comunas_geoespaciales c WHERE ST_Intersects(seleccion,c.geom)
    ), cobertura AS (
        SELECT ST_Union(geom) FILTER (WHERE NOT ST_IsEmpty(geom)) AS geom FROM cortes
    ), detalle AS (
        SELECT coalesce(jsonb_agg(jsonb_build_object('cut',cut,'nombre',nombre,
            'provincia',jsonb_build_object('cut',provincia_cut,'nombre',provincia),
            'relacion',CASE WHEN ST_IsEmpty(geom) THEN 'borde'
                            WHEN completa THEN 'total' ELSE 'parcial' END,
            'metrosCuadrados',area_equal_earth(geom)) ORDER BY cut),'[]'::jsonb) AS comunas
        FROM cortes
    )
    SELECT coalesce(area_equal_earth(geom),0),
        area_equal_earth(CASE WHEN geom IS NULL THEN seleccion
                              ELSE ST_Difference(seleccion,geom) END),detalle.comunas
    INTO cubierta_m2,fuera_m2,resumen
    FROM cobertura CROSS JOIN detalle;

    -- La superficie seleccionada se mide como la partición topológica completa
    -- en dos piezas disjuntas, con un solo criterio para la cobertura conjunta.
    RETURN jsonb_build_object('seleccionM2',cubierta_m2+fuera_m2,'cubiertaM2',cubierta_m2,'fueraM2',fuera_m2,
        'comunas',resumen,'fuente',fuente_comunal);
END
$$;

-- ST_DWithin trabaja con geography; los GiST de geometry siguen sirviendo
-- para la selección por polígono.
CREATE INDEX recursos_ubicacion_geodesica_gist ON sigat.recursos USING gist ((ubicacion_geom::public.geography))
    WHERE ubicacion_geom IS NOT NULL AND ubicacion_verificada_en IS NOT NULL;
CREATE INDEX proyectos_ubicacion_geodesica_gist ON sigat.proyectos USING gist ((ubicacion_geom::public.geography))
    WHERE ubicacion_geom IS NOT NULL AND ubicacion_verificada_en IS NOT NULL;

-- Cada celda de 0,05 grados solo clasifica en bloque si toda su extensión
-- pertenece a la comuna o si es disjunta. Los bordes se resuelven punto a punto.
CREATE FUNCTION sigat.compatibilidad_celda(limite public.geometry, x integer, y integer)
RETURNS boolean LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog,public,pg_temp AS $$
    SELECT CASE WHEN limite IS NULL OR NOT ST_Intersects(limite,celda) THEN false
                WHEN ST_Covers(limite,celda) THEN true END
    FROM (SELECT ST_MakeEnvelope((x-0.000001)/20,(y-0.000001)/20,
            (x+1.000001)/20,(y+1.000001)/20,4326) AS celda) q
$$;

CREATE FUNCTION sigat_api.inversiones_proximas(p_lon float8,p_lat float8,p_radio float8,
    p_comuna text,p_area bigint,p_anio integer,p_zona bigint,p_tipo text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    centro geography := punto_consulta(p_lon,p_lat)::geography;
    fuente_comunal jsonb;
    resultado jsonb;
BEGIN
    IF p_radio IS NULL OR p_radio NOT BETWEEN 1 AND 100000 THEN
        RAISE EXCEPTION 'El radio debe estar entre 1 y 100.000 metros' USING ERRCODE='22023';
    END IF;

    SELECT fuente INTO fuente_comunal FROM comunas_geoespaciales LIMIT 1;
    IF fuente_comunal IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
    END IF;
    WITH filtradas AS NOT MATERIALIZED (
        SELECT i.* FROM inversiones_vigentes i
        WHERE (p_comuna IS NULL OR i.comuna_cut=p_comuna)
          AND (p_area IS NULL OR i.area_id=p_area) AND (p_anio IS NULL OR i.anio=p_anio)
          AND (p_zona IS NULL OR i.zona_id=p_zona) AND (p_tipo IS NULL OR i.tipo=p_tipo)
    ), candidatas AS MATERIALIZED (
        SELECT i.tipo,i.id,i.comuna_cut,i.area_id,i.anio,i.clp,i.ubicacion_geom,
               floor(ST_X(i.ubicacion_geom)*20)::integer AS x,
               floor(ST_Y(i.ubicacion_geom)*20)::integer AS y
        FROM filtradas i
        WHERE i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NOT NULL
          AND ST_DWithin(i.ubicacion_geom::geography,centro,p_radio)
    ), celdas AS MATERIALIZED (
        SELECT t.comuna_cut,t.x,t.y,compatibilidad_celda(c.geom,t.x,t.y) AS compatible
        FROM (SELECT DISTINCT comuna_cut,x,y FROM candidatas) t
        LEFT JOIN comunas_geoespaciales c ON c.cut=t.comuna_cut
    ), cercanas AS MATERIALIZED (
        SELECT i.*,coalesce(t.compatible,ST_Covers(c.geom,i.ubicacion_geom),false) AS compatible
        FROM candidatas i JOIN celdas t USING (comuna_cut,x,y)
        LEFT JOIN comunas_geoespaciales c ON t.compatible IS NULL AND c.cut=i.comuna_cut
    ), coincidencias AS (
        SELECT *,ST_Distance(ubicacion_geom::geography,centro) AS metros FROM cercanas WHERE compatible
    ), comunas_radio AS MATERIALIZED (
        SELECT c.cut FROM comunas_geoespaciales c
        WHERE ST_DWithin(c.geom::geography,centro,p_radio)
    ), sin_ubicacion AS (
        SELECT count(*) AS cantidad FROM filtradas i
        JOIN comunas_radio c ON c.cut=i.comuna_cut
        WHERE i.ubicacion_verificada_en IS NULL
    ), primeras AS (
        SELECT * FROM coincidencias ORDER BY metros,tipo,id LIMIT 100
    ), detalle AS (
        SELECT p.*,
               CASE p.tipo WHEN 'recursos' THEN r.nombre ELSE q.nombre END AS nombre
        FROM primeras p
        LEFT JOIN recursos r ON p.tipo='recursos' AND r.id=p.id
        LEFT JOIN proyectos q ON p.tipo='proyectos' AND q.id=p.id
    )
    SELECT jsonb_build_object('radioMetros',p_radio,'centro',jsonb_build_array(p_lon,p_lat),
        'fuente',fuente_comunal,
        'cantidad',(SELECT count(*) FROM cercanas WHERE compatible),
        'excluidos',(SELECT cantidad FROM sin_ubicacion),
        'inconsistencias',(SELECT count(*) FROM cercanas WHERE NOT compatible),
        'registros',coalesce(jsonb_agg(jsonb_build_object('id',id,'tipo',tipo,'nombre',nombre,
            'comunaId',comuna_cut,'areaId',area_id,'anio',anio,'clp',clp::text,'metros',metros,
            'coordenadas',jsonb_build_array(ST_X(ubicacion_geom),ST_Y(ubicacion_geom)))
            ORDER BY metros,tipo,id),'[]'::jsonb))
    INTO resultado FROM detalle;
    RETURN resultado;
END
$$;

CREATE FUNCTION sigat_api.analizar_inversiones_espaciales(p_geometrias jsonb,
    p_comuna text,p_area bigint,p_anio integer,p_zona bigint,p_tipo text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    seleccion geometry := normalizar_seleccion(p_geometrias);
    fuente_comunal jsonb;
    resultado jsonb;
BEGIN
    SELECT fuente INTO fuente_comunal FROM comunas_geoespaciales LIMIT 1;
    IF fuente_comunal IS NULL THEN
        RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
    END IF;

    WITH cobertura AS MATERIALIZED (
        SELECT c.cut,c.geom
        FROM comunas_geoespaciales c WHERE ST_Intersects(c.geom,seleccion)
    ), huecos AS MATERIALIZED (
        SELECT ST_ExteriorRing(anillo.geom) AS borde
        FROM ST_Dump(seleccion) pieza CROSS JOIN LATERAL ST_DumpRings(pieza.geom) anillo
        WHERE anillo.path[1]>0
    ), filtradas AS NOT MATERIALIZED (
        SELECT i.* FROM inversiones_vigentes i
        WHERE (p_comuna IS NULL OR i.comuna_cut=p_comuna)
          AND (p_area IS NULL OR i.area_id=p_area) AND (p_anio IS NULL OR i.anio=p_anio)
          AND (p_zona IS NULL OR i.zona_id=p_zona) AND (p_tipo IS NULL OR i.tipo=p_tipo)
    ), candidatas AS MATERIALIZED (
        SELECT i.tipo,i.id,i.comuna_cut,i.area_id,i.anio,i.zona_id,i.clp,i.ubicacion_geom,
               floor(ST_X(i.ubicacion_geom)*20)::integer AS x,
               floor(ST_Y(i.ubicacion_geom)*20)::integer AS y
        FROM filtradas i
        WHERE i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NOT NULL
          AND ST_Covers(seleccion,i.ubicacion_geom)
          AND NOT EXISTS (SELECT FROM huecos h WHERE ST_Intersects(h.borde,i.ubicacion_geom))
    ), celdas AS MATERIALIZED (
        SELECT t.comuna_cut,t.x,t.y,compatibilidad_celda(c.geom,t.x,t.y) AS compatible
        FROM (SELECT DISTINCT comuna_cut,x,y FROM candidatas) t
        LEFT JOIN cobertura c ON c.cut=t.comuna_cut
    ), clasificadas AS MATERIALIZED (
        SELECT i.tipo,i.id,i.comuna_cut,i.area_id,i.anio,i.zona_id,i.clp,i.ubicacion_geom,
               coalesce(t.compatible,ST_Covers(c.geom,i.ubicacion_geom),false) AS compatible
        FROM candidatas i JOIN celdas t USING (comuna_cut,x,y)
        LEFT JOIN cobertura c ON t.compatible IS NULL AND c.cut=i.comuna_cut
    ), coincidencias AS MATERIALIZED (
        SELECT * FROM clasificadas WHERE compatible
    ), agrupadas AS (
        SELECT CASE WHEN grouping(comuna_cut)=0 THEN 'comuna'
                    WHEN grouping(area_id)=0 THEN 'area'
                    WHEN grouping(tipo)=0 THEN 'tipo'
                    WHEN grouping(anio)=0 THEN 'anio' WHEN grouping(zona_id)=0 THEN 'zona' ELSE 'total' END AS dimension,
               coalesce(comuna_cut::text,area_id::text,tipo,anio::text,zona_id::text) AS clave,
               count(*) AS cantidad,coalesce(sum(clp),0)::text AS clp
        FROM coincidencias
        GROUP BY GROUPING SETS ((),(comuna_cut),(area_id),(tipo),(anio),(zona_id))
    ), primeras AS (
        SELECT * FROM coincidencias ORDER BY tipo,id LIMIT 100
    ), detalle AS (
        SELECT p.*,CASE p.tipo WHEN 'recursos' THEN r.nombre ELSE q.nombre END AS nombre
        FROM primeras p
        LEFT JOIN recursos r ON p.tipo='recursos' AND r.id=p.id
        LEFT JOIN proyectos q ON p.tipo='proyectos' AND q.id=p.id
    )
    SELECT jsonb_build_object('fuente',fuente_comunal,
        'cantidad',(SELECT cantidad FROM agrupadas WHERE dimension='total'),
        'clp',(SELECT clp FROM agrupadas WHERE dimension='total'),
        'inconsistencias',(SELECT count(*) FROM clasificadas WHERE NOT compatible),
        'excluidos',(SELECT count(*) FROM filtradas i
            WHERE (i.ubicacion_geom IS NULL OR i.ubicacion_verificada_en IS NULL)
              AND EXISTS (SELECT FROM cobertura c WHERE c.cut=i.comuna_cut)),
        'distribucion',coalesce((SELECT jsonb_agg(jsonb_build_object('dimension',dimension,
            'clave',clave,'cantidad',cantidad,'clp',clp) ORDER BY dimension,clave)
            FROM agrupadas WHERE dimension<>'total' AND clave IS NOT NULL),'[]'::jsonb),
        'registros',coalesce((SELECT jsonb_agg(jsonb_build_object('tipo',tipo,'id',id,'nombre',nombre,
            'comunaId',comuna_cut,'areaId',area_id,'anio',anio,'clp',clp::text,
            'coordenadas',jsonb_build_array(ST_X(ubicacion_geom),ST_Y(ubicacion_geom)))
            ORDER BY tipo,id) FROM detalle),'[]'::jsonb))
    INTO resultado;
    RETURN resultado;
END
$$;

REVOKE ALL ON FUNCTION sigat.normalizar_seleccion(jsonb),sigat.area_equal_earth(public.geometry),
    sigat.compatibilidad_celda(public.geometry,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION sigat_api.inversiones_proximas(float8,float8,float8,text,bigint,integer,bigint,text),
    sigat_api.analizar_inversiones_espaciales(jsonb,text,bigint,integer,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.inversiones_proximas(float8,float8,float8,text,bigint,integer,bigint,text),
    sigat_api.analizar_inversiones_espaciales(jsonb,text,bigint,integer,bigint,text) TO sigat_app;
