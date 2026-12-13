-- V023 devuelve a lo sumo 100 registros. Para filtrar por período y exportar
-- el detalle completo se necesitan las geometrías originales, sin redondeo
-- GeoJSON y sin conceder acceso al esquema privado al rol de la aplicación.
CREATE FUNCTION sigat_api.pertenencia_espacial(
    p_geometrias jsonb, p_comparar boolean, p_recursos bigint[], p_proyectos bigint[]
) RETURNS TABLE(tipo text, id bigint, indices bigint[], compatible boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    seleccion geometry := normalizar_seleccion(p_geometrias);
BEGIN
    -- El índice 0 identifica la unión normalizada. Sus huecos pueden diferir
    -- de los de las piezas individuales, numeradas desde 1 como en V027.
    RETURN QUERY
    WITH superficies AS MATERIALIZED (
        SELECT 0::bigint AS pos, seleccion AS geom
        UNION ALL
        SELECT s.pos, normalizar_seleccion(jsonb_build_array(s.g))
        FROM jsonb_array_elements(p_geometrias) WITH ORDINALITY s(g,pos)
        WHERE p_comparar
    ), huecos AS MATERIALIZED (
        SELECT s.pos, ST_ExteriorRing(anillo.geom) AS borde
        FROM superficies s CROSS JOIN LATERAL ST_Dump(s.geom) pieza
        CROSS JOIN LATERAL ST_DumpRings(pieza.geom) anillo
        WHERE anillo.path[1]>0
    ), candidatas AS MATERIALIZED (
        SELECT i.tipo,i.id,i.ubicacion_geom,i.comuna_cut
        FROM inversiones_vigentes i
        WHERE i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NOT NULL
          AND ((i.tipo='recursos' AND i.id=ANY(p_recursos))
            OR (i.tipo='proyectos' AND i.id=ANY(p_proyectos)))
    )
    SELECT i.tipo,i.id,m.indices,coalesce(ST_Covers(c.geom,i.ubicacion_geom),false)
    FROM candidatas i
    CROSS JOIN LATERAL (
        SELECT array_agg(s.pos ORDER BY s.pos) AS indices
        FROM superficies s
        WHERE ST_Covers(s.geom,i.ubicacion_geom)
          AND NOT EXISTS (SELECT FROM huecos h WHERE h.pos=s.pos AND ST_Intersects(h.borde,i.ubicacion_geom))
    ) m
    LEFT JOIN comunas_geoespaciales c ON c.cut=i.comuna_cut
    WHERE m.indices IS NOT NULL;
END
$$;

REVOKE ALL ON FUNCTION sigat_api.pertenencia_espacial(jsonb,boolean,bigint[],bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.pertenencia_espacial(jsonb,boolean,bigint[],bigint[]) TO sigat_app;
