-- La ubicación de un proyecto determina su inclusión espacial. Su financiamiento
-- se obtiene de los vínculos vigentes con recursos activos, aun fuera de la selección.
CREATE OR REPLACE FUNCTION sigat_api.analizar_inversiones_espaciales(p_geometrias jsonb,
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
          AND (p_zona IS NULL OR i.zona_id = p_zona OR (p_zona = 0 AND i.zona_id IS NULL)) AND (p_tipo IS NULL OR i.tipo=p_tipo)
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
    ), financiamiento_proyectos AS MATERIALIZED (
        SELECT p.clp AS presupuesto, coalesce(f.asignado,0) AS asignado,
               coalesce(f.en_seleccion,0) AS en_seleccion
        FROM coincidencias p
        LEFT JOIN LATERAL (
            SELECT sum(r.monto_asignado) AS asignado,
                   sum(r.monto_asignado) FILTER (WHERE local.id IS NOT NULL) AS en_seleccion
            FROM proyecto_recursos v JOIN recursos r ON r.id=v.recurso_id AND r.estado='Activo'
            LEFT JOIN coincidencias local ON local.tipo='recursos' AND local.id=r.id
            WHERE v.proyecto_id=p.id
        ) f ON true
        WHERE p.tipo='proyectos'
    ), recursos_seleccion AS (
        SELECT count(*) AS cantidad,
               coalesce(sum(r.clp) FILTER (WHERE v.recurso_id IS NOT NULL),0) AS asociados,
               coalesce(sum(r.clp) FILTER (WHERE v.recurso_id IS NULL),0) AS independientes
        FROM coincidencias r LEFT JOIN proyecto_recursos v ON v.recurso_id=r.id
        WHERE r.tipo='recursos'
    ), agrupadas AS (
        SELECT CASE WHEN grouping(comuna_cut)=0 THEN 'comuna'
                    WHEN grouping(area_id)=0 THEN 'area'
                    WHEN grouping(tipo)=0 THEN 'tipo'
                    WHEN grouping(anio)=0 THEN 'anio' WHEN grouping(zona_id)=0 THEN 'zona' ELSE 'total' END AS dimension,
               CASE WHEN grouping(zona_id)=0 THEN coalesce(zona_id::text,'sin-zona')
                    ELSE coalesce(comuna_cut::text,area_id::text,tipo,anio::text) END AS clave,
               count(*) AS cantidad,
               count(*) FILTER (WHERE tipo='recursos') AS recursos,
               count(*) FILTER (WHERE tipo='proyectos') AS proyectos,
               coalesce(sum(clp) FILTER (WHERE tipo='recursos'),0)::text AS recursos_clp,
               coalesce(sum(clp) FILTER (WHERE tipo='proyectos'),0)::text AS presupuesto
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
        'financiamiento',(
            SELECT jsonb_build_object('proyectos',count(p.presupuesto),'recursos',r.cantidad,
                'presupuesto',coalesce(sum(p.presupuesto),0)::text,
                'asignado',coalesce(sum(p.asignado),0)::text,
                'pendiente',coalesce(sum(greatest(p.presupuesto-p.asignado,0)),0)::text,
                'asignadoEnSeleccion',coalesce(sum(p.en_seleccion),0)::text,
                'asociadosEnSeleccion',r.asociados::text,'independientes',r.independientes::text)
            FROM recursos_seleccion r LEFT JOIN financiamiento_proyectos p ON true
            GROUP BY r.cantidad,r.asociados,r.independientes
        ),
        'inconsistencias',(SELECT count(*) FROM clasificadas WHERE NOT compatible),
        'excluidos',(SELECT count(*) FROM filtradas i
            WHERE (i.ubicacion_geom IS NULL OR i.ubicacion_verificada_en IS NULL)
              AND EXISTS (SELECT FROM cobertura c WHERE c.cut=i.comuna_cut)),
        'distribucion',coalesce((SELECT jsonb_agg(jsonb_build_object('dimension',dimension,
            'clave',clave,'cantidad',cantidad,'recursos',recursos,'proyectos',proyectos,
            'recursosClp',recursos_clp,'presupuesto',presupuesto) ORDER BY dimension,clave)
            FROM agrupadas WHERE dimension<>'total' AND clave IS NOT NULL),'[]'::jsonb),
        'registros',coalesce((SELECT jsonb_agg(jsonb_build_object('tipo',tipo,'id',id,'nombre',nombre,
            'comunaId',comuna_cut,'areaId',area_id,'anio',anio,'clp',clp::text,
            'coordenadas',jsonb_build_array(ST_X(ubicacion_geom),ST_Y(ubicacion_geom)))
            ORDER BY tipo,id) FROM detalle),'[]'::jsonb))
    INTO resultado;
    RETURN resultado;
END
$$;
