CREATE VIEW sigat_api.usuarios AS
SELECT u.id, u.nombre AS name, u.email, u.rol_codigo AS role, u.comuna_cut AS "comunaId",
       c.nombre AS "comunaNombre", u.estado
FROM sigat.usuarios u LEFT JOIN sigat.comunas c ON c.cut = u.comuna_cut;

CREATE VIEW sigat_api.areas AS
SELECT id, nombre, color, activa, orden FROM sigat.areas;

CREATE VIEW sigat_api.subareas AS
SELECT area_id, slug AS id, nombre, activa, orden FROM sigat.subareas;

CREATE VIEW sigat_api.zonas_referencia AS
SELECT id, nombre, tipo, comuna_cut AS "comunaId", activa, public.ST_AsGeoJSON(geom)::jsonb AS geometry
FROM sigat.zonas_referencia;

CREATE VIEW sigat_api.municipalidades AS
SELECT m.comuna_cut AS id, c.nombre, m.nombre AS municipalidad, m.aliases,
       p.nombre AS provincia, p.cut AS "provinciaId", p.region_cut AS "regionId",
       contactos.datos -> 'direccion' AS direccion, contactos.datos -> 'telefono' AS telefono,
       contactos.datos -> 'correo' AS correo, contactos.datos -> 'sitio_web' AS "sitioWeb",
       CASE WHEN e.comuna_cut IS NOT NULL THEN jsonb_build_object(
           'tipo','edificio-municipal','estado',e.estado,'fuente',fe.url,
           'coordinates',public.ST_AsGeoJSON(e.geom)::jsonb -> 'coordinates',
           'sourceRecordId',e.clave_origen,'fechaFuente',fe.publicada_el,
           'revisadoEl',e.revisado_el,'observacion',e.observacion) END AS edificio,
       CASE WHEN f.comuna_cut IS NOT NULL THEN jsonb_build_object(
           'code',m.comuna_cut,'src',f.ruta_publicada,'source',ff.url,'original',f.url_original,
           'author',f.autor,'license',f.licencia,'licenseUrl',f.url_licencia,
           'description',f.descripcion,'date',f.fecha_captura,'checkedAt',f.revisada_el,'changes',f.cambios) END AS fotografia
FROM sigat.municipalidades m
JOIN sigat.comunas c ON c.cut = m.comuna_cut
JOIN sigat.provincias p ON p.cut = c.provincia_cut
LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(cm.tipo, jsonb_build_object('valor',cm.valor,'fuente',s.url,'ambito',cm.uso)) AS datos
    FROM sigat.contactos_municipales cm JOIN sigat.fuentes s ON s.id = cm.fuente_id
    WHERE cm.comuna_cut = m.comuna_cut
) contactos ON true
LEFT JOIN sigat.edificios_municipales e ON e.comuna_cut = m.comuna_cut
LEFT JOIN sigat.fuentes fe ON fe.id = e.fuente_id
LEFT JOIN sigat.fotos_municipales f ON f.comuna_cut = m.comuna_cut
LEFT JOIN sigat.fuentes ff ON ff.id = f.fuente_id;

CREATE VIEW sigat_api.limites_comunales AS
SELECT l.comuna_cut AS "comunaId", f.revision, f.url AS fuente, public.ST_AsGeoJSON(l.geom)::jsonb AS geometry
FROM sigat.limites_comunales l JOIN sigat.fuentes f ON f.id = l.fuente_id
WHERE f.conjunto = 'dpa-ohiggins' AND f.vigente;

CREATE VIEW sigat_api.distritos_censales AS
SELECT d.codigo, d.comuna_cut AS "comunaId", d.numero, d.nombre, d.tipo, d.poblacion,
       d.viviendas, d.superficie_km2 AS area, d.anio_censal AS "anioCensal", f.url AS fuente,
       fn.url AS "fuenteNombre", f.revision, public.ST_AsGeoJSON(d.geom)::jsonb AS geometry
FROM sigat.distritos_censales d
JOIN sigat.fuentes f ON f.id = d.fuente_id JOIN sigat.fuentes fn ON fn.id = d.fuente_nombre_id
WHERE f.conjunto = 'distritos-ohiggins' AND f.vigente;

CREATE VIEW sigat_api.recursos AS
SELECT r.id, r.nombre, r.descripcion, r.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       r.area_id AS categoria_id, r.subarea_slug AS "subareaId", r.zona_id, r.anio, r.prioridad,
       r.monto_asignado, r.estado, r.version,
       CASE WHEN r.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(r.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion
FROM sigat.recursos r JOIN sigat.comunas c ON c.cut = r.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = r.ubicacion_fuente_id;

CREATE VIEW sigat_api.proyectos AS
SELECT p.id, p.nombre, p.descripcion, p.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       p.area_id AS categoria_id, p.subarea_slug AS "subareaId", p.anio, p.prioridad,
       p.presupuesto, p.estado, p.version,
       CASE WHEN p.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(p.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion
FROM sigat.proyectos p JOIN sigat.comunas c ON c.cut = p.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = p.ubicacion_fuente_id;

CREATE FUNCTION sigat_api.identidad_login(p_email text)
RETURNS TABLE (id uuid, name text, email text, role text, "comunaId" text, "comunaNombre" text,
               estado text, "passwordHash" text)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
    SELECT u.id, u.nombre::text, u.email::text, u.rol_codigo, u.comuna_cut::text, c.nombre::text,
           u.estado, u.password_hash::text
    FROM usuarios u LEFT JOIN comunas c ON c.cut = u.comuna_cut
    WHERE u.email = p_email;
$$;

CREATE FUNCTION sigat_api.crear_sesion(p_usuario uuid, p_hash text, p_ttl integer)
RETURNS TABLE (jti uuid, iat bigint, exp bigint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    cuenta usuarios;
    emitida bigint;
BEGIN
    IF p_ttl IS NULL OR p_ttl NOT BETWEEN 60 AND 86400 THEN
        RAISE EXCEPTION 'Duración de sesión inválida' USING ERRCODE = '22023';
    END IF;
    SELECT u.* INTO cuenta FROM usuarios u WHERE u.id = p_usuario FOR SHARE;
    IF NOT FOUND OR cuenta.estado <> 'Activa' OR cuenta.password_hash IS DISTINCT FROM p_hash THEN
        RAISE EXCEPTION 'Identidad no disponible' USING ERRCODE = '28000';
    END IF;
    emitida := floor(extract(epoch FROM clock_timestamp()));
    RETURN QUERY INSERT INTO sesiones AS s (usuario_id, emitida_en, expira_en)
        VALUES (p_usuario, to_timestamp(emitida), to_timestamp(emitida + p_ttl))
        RETURNING s.id, emitida, emitida + p_ttl;
END
$$;

CREATE FUNCTION sigat_api.sesion_vigente(p_jti uuid, p_usuario uuid)
RETURNS SETOF sigat_api.usuarios LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
    SELECT u.* FROM sesiones s JOIN sigat_api.usuarios u ON u.id = s.usuario_id
    WHERE s.id = p_jti AND s.usuario_id = p_usuario AND u.estado = 'Activa'
      AND s.expira_en > statement_timestamp() AND s.revocada_en IS NULL;
$$;

CREATE FUNCTION sigat_api.revocar_sesion(p_jti uuid, p_usuario uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
    UPDATE sesiones SET revocada_en = greatest(clock_timestamp(), emitida_en)
    WHERE id = p_jti AND usuario_id = p_usuario AND revocada_en IS NULL;
$$;

CREATE FUNCTION sigat.revocar_por_cambio_de_cuenta()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR
       (NEW.estado <> 'Activa' AND NEW.estado IS DISTINCT FROM OLD.estado) THEN
        UPDATE sesiones SET revocada_en = greatest(clock_timestamp(), emitida_en)
        WHERE usuario_id = NEW.id AND revocada_en IS NULL AND expira_en > clock_timestamp();
    END IF;
    NEW.actualizado_en := greatest(clock_timestamp(), OLD.actualizado_en);
    RETURN NEW;
END
$$;
CREATE TRIGGER revocar_por_cambio_de_cuenta BEFORE UPDATE ON sigat.usuarios
    FOR EACH ROW EXECUTE FUNCTION sigat.revocar_por_cambio_de_cuenta();

CREATE FUNCTION sigat.autorizar_actor(p_jti uuid, p_correlacion uuid, p_admin boolean DEFAULT false)
RETURNS sigat.usuarios LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    cuenta usuarios;
BEGIN
    SELECT u.* INTO cuenta FROM usuarios u JOIN sesiones s ON s.usuario_id = u.id
    WHERE s.id = p_jti FOR SHARE OF u;
    IF NOT FOUND OR cuenta.estado <> 'Activa' THEN
        RAISE EXCEPTION 'Sesión inválida' USING ERRCODE = '28000';
    END IF;
    PERFORM FROM sesiones WHERE id = p_jti AND usuario_id = cuenta.id
        AND revocada_en IS NULL AND expira_en > clock_timestamp() FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sesión inválida' USING ERRCODE = '28000';
    END IF;
    IF cuenta.rol_codigo <> 'administrador' AND (p_admin OR cuenta.rol_codigo <> 'funcionario') THEN
        RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('sigat.actor', cuenta.id::text, true);
    PERFORM set_config('sigat.correlacion', coalesce(p_correlacion::text, ''), true);
    RETURN cuenta;
END
$$;

CREATE FUNCTION sigat.validar_alcance(p_actor sigat.usuarios, p_comuna sigat.cut_comuna)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    IF p_actor.rol_codigo = 'funcionario' AND p_actor.comuna_cut IS DISTINCT FROM p_comuna THEN
        RAISE EXCEPTION 'La comuna está fuera del alcance municipal' USING ERRCODE = '42501';
    END IF;
END
$$;

CREATE FUNCTION sigat_api.guardar_inversion(
    p_jti uuid, p_tipo text, p_id bigint, p_version bigint, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_correlacion uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    actor usuarios;
    comuna cut_comuna;
    version_actual bigint;
    estado_actual text;
    registro_id bigint := p_id;
    respuesta jsonb;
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
       OR (p_tipo = 'recursos' AND (p_zona IS NULL OR p_estado IS NOT NULL))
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

    IF p_tipo = 'recursos' THEN
        IF p_id IS NULL THEN
            INSERT INTO recursos (nombre,descripcion,comuna_cut,area_id,subarea_slug,zona_id,anio,
                                  prioridad,monto_asignado,creado_por,actualizado_por)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_zona,p_anio,
                    p_prioridad,p_clp::bigint,actor.id,actor.id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE recursos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, zona_id=p_zona, anio=p_anio, prioridad=p_prioridad,
                monto_asignado=p_clp::bigint, actualizado_por=actor.id WHERE id=p_id;
        END IF;
        SELECT to_jsonb(r) INTO respuesta FROM sigat_api.recursos r WHERE r.id = registro_id;
    ELSE
        IF p_id IS NULL THEN
            INSERT INTO proyectos (nombre,descripcion,comuna_cut,area_id,subarea_slug,anio,
                                   prioridad,presupuesto,estado,creado_por,actualizado_por)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_anio,p_prioridad,
                    p_clp::bigint,p_estado,actor.id,actor.id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE proyectos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, anio=p_anio, prioridad=p_prioridad,
                presupuesto=p_clp::bigint, estado=p_estado, actualizado_por=actor.id WHERE id=p_id;
        END IF;
        SELECT to_jsonb(p) INTO respuesta FROM sigat_api.proyectos p WHERE p.id = registro_id;
    END IF;
    RETURN respuesta;
END
$$;

CREATE FUNCTION sigat_api.solicitar_cancelacion(
    p_jti uuid, p_recurso bigint, p_justificacion text, p_correlacion uuid DEFAULT NULL
)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    actor usuarios;
    recurso recursos;
    solicitud bigint;
BEGIN
    actor := autorizar_actor(p_jti, p_correlacion);
    SELECT r.* INTO recurso FROM recursos r WHERE r.id = p_recurso FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El recurso no existe' USING ERRCODE = 'P0002';
    END IF;
    PERFORM validar_alcance(actor, recurso.comuna_cut);
    IF recurso.estado <> 'Activo' OR EXISTS (
        SELECT FROM cancelaciones WHERE recurso_id = p_recurso AND estado = 'Pendiente'
    ) THEN
        RAISE EXCEPTION 'El recurso está cancelado o tiene cancelación pendiente' USING ERRCODE = 'SG409';
    END IF;
    INSERT INTO cancelaciones (recurso_id, solicitante_id, justificacion)
    VALUES (p_recurso, actor.id, p_justificacion) RETURNING id INTO solicitud;
    RETURN solicitud;
END
$$;

CREATE FUNCTION sigat_api.resolver_cancelacion(
    p_jti uuid, p_id bigint, p_aprobada boolean, p_resolucion text, p_correlacion uuid DEFAULT NULL
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    actor usuarios;
    solicitud cancelaciones;
    resultado text;
BEGIN
    actor := autorizar_actor(p_jti, p_correlacion, true);
    IF p_aprobada IS NULL THEN
        RAISE EXCEPTION 'Falta indicar el resultado' USING ERRCODE = '22023';
    END IF;
    SELECT c.* INTO solicitud FROM cancelaciones c WHERE c.id = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud no existe' USING ERRCODE = 'P0002';
    END IF;
    PERFORM FROM recursos WHERE id = solicitud.recurso_id FOR UPDATE;
    SELECT c.* INTO STRICT solicitud FROM cancelaciones c WHERE c.id = p_id FOR UPDATE;
    IF solicitud.estado <> 'Pendiente' THEN
        RAISE EXCEPTION 'La solicitud ya fue resuelta' USING ERRCODE = 'SG409';
    END IF;
    resultado := CASE WHEN p_aprobada THEN 'Aprobada' ELSE 'Rechazada' END;
    UPDATE cancelaciones SET estado=resultado, revisor_id=actor.id, resolucion=p_resolucion,
        revisada_en=greatest(clock_timestamp(), solicitud.solicitada_en) WHERE id=p_id;
    IF p_aprobada THEN
        UPDATE recursos SET estado='Cancelado', actualizado_por=actor.id WHERE id=solicitud.recurso_id;
    END IF;
    RETURN resultado;
END
$$;

CREATE FUNCTION sigat_api.listar_cancelaciones(
    p_jti uuid, p_comuna text DEFAULT NULL, p_estado text DEFAULT NULL
)
RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE actor usuarios;
BEGIN
    actor := autorizar_actor(p_jti, NULL);
    IF p_comuna IS NOT NULL THEN
        IF p_comuna !~ '^[0-9]{5}$' THEN
            RAISE EXCEPTION 'CUT comunal inválido' USING ERRCODE = '22023';
        END IF;
        PERFORM validar_alcance(actor, p_comuna::cut_comuna);
    END IF;
    RETURN QUERY SELECT jsonb_build_object(
        'id', s.id, 'recursoId',r.id, 'comunaId',r.comuna_cut, 'justificacion',s.justificacion,
        'solicitanteId',s.solicitante_id, 'solicitante',u.nombre, 'solicitadaEn',s.solicitada_en,
        'estado',s.estado, 'revisor',v.nombre, 'revisorId',s.revisor_id,
        'resolucion',s.resolucion, 'revisadaEn',s.revisada_en)
    FROM cancelaciones s JOIN recursos r ON r.id = s.recurso_id
    JOIN usuarios u ON u.id = s.solicitante_id LEFT JOIN usuarios v ON v.id = s.revisor_id
    WHERE (p_comuna IS NULL OR r.comuna_cut = p_comuna)
      AND (actor.rol_codigo = 'administrador' OR r.comuna_cut = actor.comuna_cut)
      AND (p_estado IS NULL OR s.estado = p_estado)
    ORDER BY s.solicitada_en DESC, s.id DESC;
END
$$;

CREATE FUNCTION sigat_api.listar_usuarios(p_jti uuid)
RETURNS SETOF sigat_api.usuarios LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    PERFORM autorizar_actor(p_jti, NULL, true);
    RETURN QUERY SELECT * FROM sigat_api.usuarios;
END
$$;

CREATE FUNCTION sigat_api.cambiar_catalogo(
    p_jti uuid, p_area bigint, p_subarea text, p_activa boolean, p_correlacion uuid DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    PERFORM autorizar_actor(p_jti, p_correlacion, true);
    IF p_subarea IS NULL THEN
        UPDATE areas SET activa = p_activa WHERE id = p_area;
    ELSE
        PERFORM FROM areas WHERE id = p_area FOR SHARE;
        UPDATE subareas SET activa = p_activa WHERE (area_id, slug) = (p_area, p_subarea);
    END IF;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La clasificación no existe' USING ERRCODE = 'P0002';
    END IF;
END
$$;

CREATE FUNCTION sigat.poligono_analisis(p_geojson jsonb)
RETURNS public.geometry LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE g geometry;
BEGIN
    IF jsonb_typeof(p_geojson) <> 'object' OR p_geojson ->> 'type' IS DISTINCT FROM 'Polygon'
        OR p_geojson ? 'crs'
    THEN
        RAISE EXCEPTION 'Se requiere GeoJSON Polygon WGS84' USING ERRCODE = '22023';
    END IF;
    BEGIN
        g := ST_GeomFromGeoJSON(p_geojson);
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'GeoJSON inválido' USING ERRCODE = '22023';
    END;
    IF g IS NULL OR ST_NDims(g) <> 2 OR ST_SRID(g) <> 4326 OR ST_NPoints(g) > 5000
       OR NOT sigat.geometria_valida(g)
       OR NOT ST_Covers(ST_MakeEnvelope(-72.057540752,-35.005198572,-70.009244897,-33.850685881,4326), g)
    THEN
        RAISE EXCEPTION 'Polígono inválido o fuera del encuadre de O’Higgins' USING ERRCODE = '22023';
    END IF;
    RETURN g;
END
$$;

CREATE VIEW sigat.inversiones_vigentes AS
SELECT 'recursos'::text AS tipo, r.id, r.comuna_cut, r.area_id, r.anio, r.zona_id,
       r.monto_asignado AS clp, r.ubicacion_geom, r.ubicacion_verificada_en
FROM sigat.recursos r WHERE r.estado = 'Activo'
UNION ALL
SELECT 'proyectos', p.id, p.comuna_cut, p.area_id, p.anio, NULL::bigint,
       p.presupuesto, p.ubicacion_geom, p.ubicacion_verificada_en
FROM sigat.proyectos p;

CREATE FUNCTION sigat_api.resumen(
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
    ), filas AS (
        SELECT CASE p_vista WHEN 'area' THEN i.area_id::text WHEN 'comuna' THEN i.comuna_cut::text
                    WHEN 'anual' THEN i.anio::text ELSE i.zona_id::text END AS clave,
               i.tipo, i.clp
        FROM inversiones_vigentes i
        WHERE (p_comuna IS NULL OR i.comuna_cut = p_comuna)
          AND (p_area IS NULL OR i.area_id = p_area) AND (p_anio IS NULL OR i.anio = p_anio)
          AND (p_zona IS NULL OR i.zona_id = p_zona)
          AND (g IS NULL OR (i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NOT NULL
               AND ST_Covers(g, i.ubicacion_geom)
               AND NOT EXISTS (SELECT FROM huecos h WHERE ST_Intersects(h.borde, i.ubicacion_geom))))
    )
    SELECT clave, count(*) FILTER (WHERE tipo = 'recursos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'recursos'), 0)::text,
           count(*) FILTER (WHERE tipo = 'proyectos'),
           coalesce(sum(clp) FILTER (WHERE tipo = 'proyectos'), 0)::text
    FROM filas WHERE clave IS NOT NULL GROUP BY clave ORDER BY clave;
END
$$;

CREATE FUNCTION sigat_api.reporte_anual(
    p_jti uuid, p_anio integer, p_comparar integer, p_comuna text DEFAULT NULL, p_area bigint DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    resultado jsonb;
BEGIN
    IF NOT EXISTS (SELECT FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
        WHERE s.id = p_jti AND s.revocada_en IS NULL AND s.expira_en > statement_timestamp() AND u.estado = 'Activa')
    THEN
        RAISE EXCEPTION 'Sesión inválida' USING ERRCODE = '28000';
    END IF;
    IF p_anio IS NULL OR p_comparar IS NULL OR p_anio NOT BETWEEN 1900 AND 2100
       OR p_comparar NOT BETWEEN 1900 AND 2100
    THEN
        RAISE EXCEPTION 'Años de reporte inválidos' USING ERRCODE = '22023';
    END IF;
    WITH totales AS (
        SELECT r.grupo::integer AS anio, r.recursos, r.monto, r.proyectos, r.presupuesto
        FROM sigat_api.resumen(p_comuna, p_area, NULL, NULL, 'anual') r
    ), anios AS (
        SELECT anio FROM totales UNION SELECT p_anio UNION SELECT p_comparar
    ), serie AS (
        SELECT a.anio, coalesce(t.recursos,0) AS recursos, coalesce(t.monto,'0') AS monto,
               coalesce(t.proyectos,0) AS proyectos, coalesce(t.presupuesto,'0') AS presupuesto
        FROM anios a LEFT JOIN totales t USING (anio)
    ), por_area AS (
        SELECT a.id, a.nombre, a.color,
               coalesce(act.monto,'0') AS actual, coalesce(ant.monto,'0') AS anterior,
               coalesce(act.presupuesto,'0') AS "presupuestoActual",
               coalesce(ant.presupuesto,'0') AS "presupuestoAnterior"
        FROM areas a LEFT JOIN sigat_api.resumen(p_comuna,p_area,p_anio) act ON act.grupo = a.id::text
        LEFT JOIN sigat_api.resumen(p_comuna,p_area,p_comparar) ant ON ant.grupo = a.id::text
        WHERE p_area IS NULL OR p_area = a.id
    )
    SELECT jsonb_build_object(
        'annual', (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.anio) FROM serie s),
        'current', to_jsonb(actual), 'previous', to_jsonb(anterior),
        'byArea', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]'::jsonb) FROM por_area a),
        'variation', (actual.monto::numeric - anterior.monto::numeric) / nullif(anterior.monto::numeric,0))
    INTO resultado FROM serie actual CROSS JOIN serie anterior
    WHERE actual.anio = p_anio AND anterior.anio = p_comparar;
    RETURN resultado;
END
$$;

GRANT SELECT ON sigat_api.areas, sigat_api.subareas, sigat_api.zonas_referencia,
    sigat_api.municipalidades, sigat_api.limites_comunales, sigat_api.distritos_censales,
    sigat_api.recursos, sigat_api.proyectos TO sigat_app;
GRANT EXECUTE ON FUNCTION sigat_api.identidad_login(text), sigat_api.crear_sesion(uuid,text,integer),
    sigat_api.sesion_vigente(uuid,uuid), sigat_api.revocar_sesion(uuid,uuid),
    sigat_api.guardar_inversion(uuid,text,bigint,bigint,text,text,text,bigint,text,smallint,text,numeric,bigint,text,uuid),
    sigat_api.solicitar_cancelacion(uuid,bigint,text,uuid),
    sigat_api.resolver_cancelacion(uuid,bigint,boolean,text,uuid),
    sigat_api.listar_cancelaciones(uuid,text,text), sigat_api.listar_usuarios(uuid),
    sigat_api.cambiar_catalogo(uuid,bigint,text,boolean,uuid),
    sigat_api.resumen(text,bigint,integer,bigint,text,jsonb),
    sigat_api.reporte_anual(uuid,integer,integer,text,bigint) TO sigat_app;
