CREATE OR REPLACE FUNCTION sigat_api.resumen(
    p_comuna text DEFAULT NULL, p_area bigint DEFAULT NULL, p_anio integer DEFAULT NULL,
    p_zona bigint DEFAULT NULL, p_vista text DEFAULT 'area', p_geojson jsonb DEFAULT NULL
)
RETURNS TABLE (grupo text, recursos bigint, monto text, proyectos bigint, presupuesto text)
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, public, pg_temp AS $$
DECLARE g geometry := poligono_analisis(p_geojson);
BEGIN
    IF p_vista IS NULL OR p_vista NOT IN ('area','comuna','anual','zona') THEN
        RAISE EXCEPTION 'Agrupación inválida' USING ERRCODE = '22023';
    END IF;
    RETURN QUERY
    WITH huecos AS MATERIALIZED (
        SELECT ST_ExteriorRing(a.geom) AS borde FROM ST_DumpRings(g) a WHERE a.path[1] > 0
    ), candidatas AS (
        SELECT i.tipo,i.comuna_cut,i.area_id,i.anio,i.zona_id,i.clp
        FROM inversiones_vigentes i
        WHERE g IS NULL
        UNION ALL
        SELECT i.tipo,i.comuna_cut,i.area_id,i.anio,i.zona_id,i.clp
        FROM inversiones_vigentes i
        WHERE g IS NOT NULL AND i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NOT NULL
          AND ST_Covers(g,i.ubicacion_geom)
          AND NOT EXISTS (SELECT FROM huecos h WHERE ST_Intersects(h.borde,i.ubicacion_geom))
    ), filas AS (
        SELECT CASE p_vista WHEN 'area' THEN i.area_id::text WHEN 'comuna' THEN i.comuna_cut::text
                    WHEN 'anual' THEN i.anio::text ELSE i.zona_id::text END AS clave,
               i.tipo, i.clp
        FROM candidatas i
        WHERE (p_comuna IS NULL OR i.comuna_cut = p_comuna)
          AND (p_area IS NULL OR i.area_id = p_area) AND (p_anio IS NULL OR i.anio = p_anio)
          AND (p_zona IS NULL OR i.zona_id = p_zona)
    )
    SELECT clave, count(*) FILTER (WHERE tipo = 'recursos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'recursos'), 0)::text,
           count(*) FILTER (WHERE tipo = 'proyectos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'proyectos'), 0)::text
    FROM filas WHERE clave IS NOT NULL GROUP BY clave ORDER BY clave;
END
$$;
