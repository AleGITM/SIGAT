-- Conserva la FK, los índices y las referencias históricas. NULL significa sin zona asignada.
ALTER TABLE sigat.recursos ALTER COLUMN zona_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION sigat.validar_catalogo_inversion(
    p_tipo text, p_comuna sigat.cut_comuna, p_area bigint, p_subarea text, p_zona bigint,
    cambia_area boolean, cambia_subarea boolean, cambia_zona boolean
)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    activa boolean;
    zona zonas_referencia;
BEGIN
    IF cambia_subarea THEN
        SELECT a.activa INTO activa FROM areas a WHERE a.id = p_area FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No existe el área indicada' USING ERRCODE = '23503', CONSTRAINT = 'inversion_area';
        END IF;
        IF cambia_area AND NOT activa THEN
            RAISE EXCEPTION 'Área inactiva' USING ERRCODE = '23514', CONSTRAINT = 'inversion_area';
        END IF;
        SELECT s.activa INTO activa FROM subareas s
        WHERE (s.area_id, s.slug) = (p_area, p_subarea) FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'La subárea no pertenece al área indicada' USING ERRCODE = '23503', CONSTRAINT = 'inversion_subarea';
        END IF;
        IF NOT activa THEN
            RAISE EXCEPTION 'Subárea inactiva' USING ERRCODE = '23514', CONSTRAINT = 'inversion_subarea';
        END IF;
    END IF;
    IF p_tipo = 'recursos' AND p_zona IS NOT NULL THEN
        SELECT z.* INTO zona FROM zonas_referencia z WHERE z.id = p_zona FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No existe la zona indicada' USING ERRCODE = '23503', CONSTRAINT = 'inversion_zona';
        END IF;
        IF (cambia_zona AND NOT zona.activa)
            OR (zona.tipo = 'geografica' AND zona.comuna_cut <> p_comuna)
        THEN
            RAISE EXCEPTION 'Zona inactiva o ajena a la comuna del recurso' USING ERRCODE = '23514', CONSTRAINT = 'inversion_zona';
        END IF;
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION sigat.guardar_inversion_con_ubicacion(
    p_jti uuid, p_tipo text, p_id bigint, p_version bigint, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_correlacion uuid, p_fechas jsonb, p_vinculacion sigat.vinculacion_de_inversion
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, public, pg_temp AS $$
DECLARE
    actor usuarios;
    comuna cut_comuna;
    version_actual bigint;
    estado_actual text;
    registro_id bigint := p_id;
    respuesta jsonb;
    vinculacion vinculacion_de_inversion;
BEGIN
    actor := autorizar_actor(p_jti, p_correlacion);
    IF p_comuna IS NULL OR p_comuna !~ '^[0-9]{5}$' THEN
        RAISE EXCEPTION 'CUT comunal inválido' USING ERRCODE = '22023';
    END IF;
    PERFORM validar_alcance(actor, p_comuna::cut_comuna);
    IF p_clp IS NULL OR p_clp < 0 OR p_clp > 9007199254740991 OR p_clp <> trunc(p_clp) THEN
        RAISE EXCEPTION 'El monto debe ser un entero seguro en CLP' USING ERRCODE = '22023';
    END IF;
    IF p_tipo IS NULL OR p_tipo NOT IN ('recursos','proyectos')
       OR (p_tipo = 'recursos' AND (p_estado IS NOT NULL OR p_fechas IS NOT NULL))
       OR (p_tipo = 'proyectos' AND (p_zona IS NOT NULL OR p_estado IS NULL))
       OR (p_id IS NULL AND p_version IS NOT NULL)
    THEN
        RAISE EXCEPTION 'Parámetros de inversión incompatibles' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        IF p_tipo = 'recursos' THEN
            SELECT r.comuna_cut, r.version, r.estado INTO comuna, version_actual, estado_actual
            FROM recursos r WHERE r.id = p_id FOR UPDATE;
        ELSE
            SELECT p.comuna_cut, p.version, p.estado INTO comuna, version_actual, estado_actual
            FROM proyectos p WHERE p.id = p_id FOR UPDATE;
        END IF;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'La inversión no existe' USING ERRCODE = 'P0002';
        END IF;
        PERFORM validar_alcance(actor, comuna);
        IF p_version IS NULL THEN
            RAISE EXCEPTION 'La edición exige versión' USING ERRCODE = 'SG428';
        ELSIF p_version <> version_actual THEN
            RAISE EXCEPTION 'La versión de la inversión cambió' USING ERRCODE = 'SG412';
        END IF;
        IF p_tipo = 'recursos' AND (estado_actual = 'Cancelado' OR EXISTS (
            SELECT FROM cancelaciones WHERE recurso_id = p_id AND estado = 'Pendiente'
        )) THEN
            RAISE EXCEPTION 'El recurso está cancelado o tiene cancelación pendiente' USING ERRCODE = 'SG409';
        END IF;
    END IF;

    vinculacion := coalesce(p_vinculacion,
        resolver_vinculacion_de_inversion(p_tipo,p_id,comuna,p_comuna,NULL));
    IF vinculacion.cambia AND vinculacion.punto IS NOT NULL AND vinculacion.fuente_id IS NULL THEN
        INSERT INTO fuentes(conjunto,revision,clase,titulo,publicador,url,obtenida_el)
        VALUES (CASE WHEN p_id IS NULL THEN 'ubicacion-declarada' ELSE 'ubicacion-solicitada' END,
            p_correlacion::text,'operativa','Coordenadas declaradas en SIGAT',
            'Usuario SIGAT',vinculacion.enlace,clock_timestamp())
        RETURNING id INTO vinculacion.fuente_id;
    END IF;

    IF p_tipo = 'recursos' THEN
        IF p_id IS NULL THEN
            INSERT INTO recursos (nombre,descripcion,comuna_cut,area_id,subarea_slug,zona_id,anio,
                                  prioridad,monto_asignado,creado_por,actualizado_por,ubicacion_geom,ubicacion_fuente_id)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_zona,p_anio,
                    p_prioridad,p_clp::bigint,actor.id,actor.id,vinculacion.punto,vinculacion.fuente_id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE recursos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, zona_id=p_zona, anio=p_anio, prioridad=p_prioridad,
                monto_asignado=p_clp::bigint, actualizado_por=actor.id,
                ubicacion_geom=CASE WHEN vinculacion.cambia THEN vinculacion.punto ELSE ubicacion_geom END,
                ubicacion_fuente_id=CASE WHEN vinculacion.cambia THEN vinculacion.fuente_id ELSE ubicacion_fuente_id END,
                ubicacion_verificada_en=CASE WHEN vinculacion.cambia THEN NULL ELSE ubicacion_verificada_en END
            WHERE id=p_id;
        END IF;
        SELECT to_jsonb(r) INTO respuesta FROM sigat_api.recursos r WHERE r.id = registro_id;
    ELSE
        IF p_id IS NULL THEN
            INSERT INTO proyectos (nombre,descripcion,comuna_cut,area_id,subarea_slug,anio,
                                   prioridad,presupuesto,estado,creado_por,actualizado_por,fecha_inicio,fecha_termino,
                                   ubicacion_geom,ubicacion_fuente_id)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_anio,p_prioridad,
                    p_clp::bigint,p_estado,actor.id,actor.id,
                    (p_fechas->>'fechaInicio')::date,(p_fechas->>'fechaTermino')::date,vinculacion.punto,vinculacion.fuente_id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE proyectos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, anio=p_anio, prioridad=p_prioridad,
                presupuesto=p_clp::bigint, estado=p_estado, actualizado_por=actor.id,
                fecha_inicio=CASE WHEN p_fechas ? 'fechaInicio' THEN (p_fechas->>'fechaInicio')::date ELSE fecha_inicio END,
                fecha_termino=CASE WHEN p_fechas ? 'fechaTermino' THEN (p_fechas->>'fechaTermino')::date ELSE fecha_termino END,
                ubicacion_geom=CASE WHEN vinculacion.cambia THEN vinculacion.punto ELSE ubicacion_geom END,
                ubicacion_fuente_id=CASE WHEN vinculacion.cambia THEN vinculacion.fuente_id ELSE ubicacion_fuente_id END,
                ubicacion_verificada_en=CASE WHEN vinculacion.cambia THEN NULL ELSE ubicacion_verificada_en END
            WHERE id=p_id;
        END IF;
        SELECT to_jsonb(p) INTO respuesta FROM sigat_api.proyectos p WHERE p.id = registro_id;
    END IF;
    RETURN respuesta;
END
$$;

-- En los filtros, NULL incluye todas las inversiones. El valor 0 selecciona
-- las que carecen de zona. Los identificadores reales siempre son positivos.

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
                    WHEN 'anual' THEN i.anio::text ELSE coalesce(i.zona_id::text,'sin-zona') END AS clave,
               i.tipo, i.clp
        FROM candidatas i
        WHERE (p_comuna IS NULL OR i.comuna_cut = p_comuna)
          AND (p_area IS NULL OR i.area_id = p_area) AND (p_anio IS NULL OR i.anio = p_anio)
          AND (p_zona IS NULL OR i.zona_id = p_zona OR (p_zona = 0 AND i.zona_id IS NULL))
    )
    SELECT clave, count(*) FILTER (WHERE tipo = 'recursos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'recursos'), 0)::text,
           count(*) FILTER (WHERE tipo = 'proyectos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'proyectos'), 0)::text
    FROM filas WHERE clave IS NOT NULL GROUP BY clave ORDER BY clave;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.inversiones_proximas(p_lon float8,p_lat float8,p_radio float8,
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
          AND (p_zona IS NULL OR i.zona_id = p_zona OR (p_zona = 0 AND i.zona_id IS NULL)) AND (p_tipo IS NULL OR i.tipo=p_tipo)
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
    ), agrupadas AS (
        SELECT CASE WHEN grouping(comuna_cut)=0 THEN 'comuna'
                    WHEN grouping(area_id)=0 THEN 'area'
                    WHEN grouping(tipo)=0 THEN 'tipo'
                    WHEN grouping(anio)=0 THEN 'anio' WHEN grouping(zona_id)=0 THEN 'zona' ELSE 'total' END AS dimension,
               CASE WHEN grouping(zona_id)=0 THEN coalesce(zona_id::text,'sin-zona')
                    ELSE coalesce(comuna_cut::text,area_id::text,tipo,anio::text) END AS clave,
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
