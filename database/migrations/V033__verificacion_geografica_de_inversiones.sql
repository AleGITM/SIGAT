-- La cartera pública solo muestra ubicaciones verificadas (V030).
-- La lectura de la propuesta y su confirmación requieren una sesión administrativa.
CREATE FUNCTION sigat_api.ubicacion_propuesta(p_jti uuid, p_tipo text, p_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, public, pg_temp AS $$
DECLARE
    resultado jsonb;
BEGIN
    PERFORM autorizar_actor(p_jti, NULL, true);
    SELECT jsonb_build_object('version',i.version, 'comunaId',i.comuna_cut,
        'ubicacion',CASE WHEN i.ubicacion_geom IS NOT NULL AND i.ubicacion_verificada_en IS NULL
            THEN jsonb_build_object('longitud',ST_X(i.ubicacion_geom),'latitud',ST_Y(i.ubicacion_geom),
                'fuente',f.url) END)
    INTO resultado
    FROM (
        SELECT version,comuna_cut,ubicacion_geom,ubicacion_verificada_en,ubicacion_fuente_id
        FROM recursos WHERE p_tipo='recursos' AND id=p_id AND estado='Activo'
        UNION ALL
        SELECT version,comuna_cut,ubicacion_geom,ubicacion_verificada_en,ubicacion_fuente_id
        FROM proyectos WHERE p_tipo='proyectos' AND id=p_id AND estado<>'Cancelado'
    ) i LEFT JOIN fuentes f ON f.id=i.ubicacion_fuente_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inversión no disponible' USING ERRCODE='P0002';
    END IF;
    RETURN resultado;
END
$$;

CREATE FUNCTION sigat_api.verificar_ubicacion(p_jti uuid, p_tipo text, p_id bigint,
    p_version bigint, p_fuente text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, public, pg_temp AS $$
DECLARE
    correlacion uuid := gen_random_uuid();
    actor usuarios;
    inversion record;
    fuente_verificada bigint;
BEGIN
    actor := autorizar_actor(p_jti, correlacion, true);
    -- Bloquear la misma fila que las solicitudes. Nunca aceptar el punto ni el CUT del cliente.
    IF p_tipo='recursos' THEN
        SELECT version,estado::text AS estado,comuna_cut,ubicacion_geom,ubicacion_verificada_en,ubicacion_fuente_id
        INTO STRICT inversion FROM recursos WHERE id=p_id FOR UPDATE;
    ELSIF p_tipo='proyectos' THEN
        SELECT version,estado::text AS estado,comuna_cut,ubicacion_geom,ubicacion_verificada_en,ubicacion_fuente_id
        INTO STRICT inversion FROM proyectos WHERE id=p_id FOR UPDATE;
    ELSE
        RAISE EXCEPTION 'Tipo de inversión inválido' USING ERRCODE='22023';
    END IF;
    IF inversion.version IS DISTINCT FROM p_version THEN
        RAISE EXCEPTION 'La inversión cambió' USING ERRCODE='SG412';
    END IF;
    IF inversion.estado='Cancelado' OR (p_tipo='recursos' AND EXISTS (
        SELECT FROM cancelaciones WHERE recurso_id=p_id AND estado='Pendiente'
    )) THEN
        RAISE EXCEPTION 'La inversión está cancelada o en cancelación' USING ERRCODE='SG409';
    END IF;
    IF inversion.ubicacion_geom IS NULL OR inversion.ubicacion_verificada_en IS NOT NULL THEN
        RAISE EXCEPTION 'No hay ubicación pendiente de verificación' USING ERRCODE='SG413';
    END IF;
    PERFORM validar_punto_de_inversion(inversion.comuna_cut, inversion.ubicacion_geom);
    IF p_fuente IS NULL OR length(p_fuente)>2048 OR p_fuente !~* '^https?://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'Se requiere una fuente pública' USING ERRCODE='22023';
    END IF;
    -- Conservar la procedencia original. Una nueva referencia no modifica fuentes compartidas.
    SELECT id INTO fuente_verificada FROM fuentes WHERE id=inversion.ubicacion_fuente_id AND url=p_fuente;
    IF NOT FOUND THEN
        INSERT INTO fuentes(conjunto,revision,clase,titulo,publicador,url,obtenida_el)
        VALUES ('ubicacion-verificada',correlacion::text,'operativa','Verificación de ubicación',
            'Administración SIGAT',p_fuente,clock_timestamp()) RETURNING id INTO fuente_verificada;
    END IF;
    -- Los triggers existentes controlan solicitudes pendientes, versión y auditoría.
    IF p_tipo='recursos' THEN
        UPDATE recursos SET ubicacion_verificada_en=clock_timestamp(),
            ubicacion_fuente_id=fuente_verificada, actualizado_por=actor.id WHERE id=p_id;
    ELSE
        UPDATE proyectos SET ubicacion_verificada_en=clock_timestamp(),
            ubicacion_fuente_id=fuente_verificada, actualizado_por=actor.id WHERE id=p_id;
    END IF;
END
$$;

REVOKE ALL ON FUNCTION sigat_api.ubicacion_propuesta(uuid,text,bigint),
    sigat_api.verificar_ubicacion(uuid,text,bigint,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.ubicacion_propuesta(uuid,text,bigint),
    sigat_api.verificar_ubicacion(uuid,text,bigint,bigint,text) TO sigat_app;
