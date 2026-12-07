ALTER DOMAIN sigat.estado_proyecto DROP CONSTRAINT estado_proyecto_check;
ALTER DOMAIN sigat.estado_proyecto ADD CONSTRAINT estado_proyecto_check
    CHECK (VALUE IN ('En formulación','En ejecución','Finalizado','Suspendido','Cancelado'));

CREATE OR REPLACE VIEW sigat.inversiones_vigentes AS
SELECT 'recursos'::text AS tipo, r.id,r.comuna_cut,r.area_id,r.anio,r.zona_id,
       r.monto_asignado AS clp,r.ubicacion_geom,r.ubicacion_verificada_en
FROM sigat.recursos r WHERE r.estado='Activo'
UNION ALL
SELECT 'proyectos',p.id,p.comuna_cut,p.area_id,p.anio,NULL::bigint,p.presupuesto,
       p.ubicacion_geom,p.ubicacion_verificada_en
FROM sigat.proyectos p WHERE p.estado <> 'Cancelado';

CREATE TABLE sigat.solicitudes_inversion (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recurso_id bigint REFERENCES sigat.recursos(id),
    proyecto_id bigint REFERENCES sigat.proyectos(id),
    cancelacion_id bigint UNIQUE REFERENCES sigat.cancelaciones(id),
    tipo text NOT NULL CHECK (tipo IN ('modificacion','cancelacion')),
    version_original bigint NOT NULL CHECK (version_original > 0),
    original jsonb NOT NULL CHECK (jsonb_typeof(original)='object'),
    propuesta jsonb NOT NULL CHECK (jsonb_typeof(propuesta)='object'),
    aplicado jsonb CHECK (jsonb_typeof(aplicado)='object'),
    solicitante uuid NOT NULL REFERENCES sigat.usuarios(id),
    creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    justificacion text NOT NULL CHECK (length(btrim(justificacion)) BETWEEN 1 AND 4000),
    prioridad sigat.prioridad NOT NULL,
    prioridad_sugerida sigat.prioridad NOT NULL,
    estado text NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente','Aprobada','Rechazada')),
    revisor uuid REFERENCES sigat.usuarios(id),
    resuelta_en timestamptz,
    motivo text CHECK (length(btrim(motivo)) BETWEEN 1 AND 4000),
    leida_en timestamptz,
    correlacion uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    CHECK (num_nonnulls(recurso_id,proyecto_id)=1),
    CHECK ((cancelacion_id IS NOT NULL) = (tipo='cancelacion' AND recurso_id IS NOT NULL)),
    CHECK ((estado='Pendiente' AND num_nonnulls(revisor,resuelta_en,motivo)=0)
        OR (estado<>'Pendiente' AND num_nonnulls(revisor,resuelta_en,motivo)=3)),
    CHECK (estado='Aprobada' OR aplicado IS NULL),
    CHECK (leida_en IS NULL OR resuelta_en IS NOT NULL)
);
CREATE UNIQUE INDEX solicitud_recurso_pendiente ON sigat.solicitudes_inversion(recurso_id)
    WHERE estado='Pendiente' AND recurso_id IS NOT NULL;
CREATE UNIQUE INDEX solicitud_proyecto_pendiente ON sigat.solicitudes_inversion(proyecto_id)
    WHERE estado='Pendiente' AND proyecto_id IS NOT NULL;
CREATE INDEX solicitudes_solicitante ON sigat.solicitudes_inversion(solicitante,creada_en DESC,id);
CREATE INDEX solicitudes_estado ON sigat.solicitudes_inversion(estado,creada_en DESC,id);

CREATE TRIGGER aud_solicitudes_inversion AFTER INSERT OR UPDATE OF prioridad,estado,aplicado
    ON sigat.solicitudes_inversion FOR EACH ROW EXECUTE FUNCTION sigat.auditar('id');

CREATE FUNCTION sigat.bloquear_edicion_con_solicitud()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sigat,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente'
        AND ((TG_TABLE_NAME='recursos' AND s.recurso_id=OLD.id) OR (TG_TABLE_NAME='proyectos' AND s.proyecto_id=OLD.id)))
    THEN RAISE EXCEPTION 'El registro tiene una solicitud pendiente' USING ERRCODE='SG409'; END IF;
    IF TG_TABLE_NAME='proyectos' AND OLD.estado='Cancelado' THEN
        RAISE EXCEPTION 'El proyecto está cancelado' USING ERRCODE='SG409';
    END IF;
    RETURN NEW;
END
$$;

CREATE FUNCTION sigat.coordinar_cancelacion()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sigat,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente'
        AND (CASE WHEN TG_OP='INSERT' THEN s.recurso_id=NEW.recurso_id ELSE s.cancelacion_id=OLD.id END))
    THEN RAISE EXCEPTION 'Usa la solicitud de inversión para resolver la cancelación' USING ERRCODE='SG409'; END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER solicitud_bloquea_recurso BEFORE UPDATE ON sigat.recursos
    FOR EACH ROW EXECUTE FUNCTION sigat.bloquear_edicion_con_solicitud();
CREATE TRIGGER solicitud_bloquea_proyecto BEFORE UPDATE ON sigat.proyectos
    FOR EACH ROW EXECUTE FUNCTION sigat.bloquear_edicion_con_solicitud();
CREATE TRIGGER solicitud_coordina_cancelacion BEFORE INSERT OR UPDATE ON sigat.cancelaciones
    FOR EACH ROW EXECUTE FUNCTION sigat.coordinar_cancelacion();

CREATE FUNCTION sigat.inversion_para_solicitud(p_tipo text,p_id bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE resultado jsonb;
BEGIN
    IF p_tipo='recursos' THEN
        PERFORM FROM recursos WHERE id=p_id FOR UPDATE;
        SELECT to_jsonb(v) - 'comunaNombre' || jsonb_build_object('ubicacion',
            CASE WHEN r.ubicacion_geom IS NOT NULL THEN ST_AsGeoJSON(r.ubicacion_geom)::jsonb ||
                jsonb_build_object('verificada',r.ubicacion_verificada_en IS NOT NULL,'fuente',f.url) END)
        INTO resultado FROM sigat_api.recursos v JOIN recursos r USING(id)
            LEFT JOIN fuentes f ON f.id=r.ubicacion_fuente_id WHERE v.id=p_id;
    ELSIF p_tipo='proyectos' THEN
        PERFORM FROM proyectos WHERE id=p_id FOR UPDATE;
        SELECT to_jsonb(v) - 'comunaNombre' || jsonb_build_object('ubicacion',
            CASE WHEN r.ubicacion_geom IS NOT NULL THEN ST_AsGeoJSON(r.ubicacion_geom)::jsonb ||
                jsonb_build_object('verificada',r.ubicacion_verificada_en IS NOT NULL,'fuente',f.url) END)
        INTO resultado FROM sigat_api.proyectos v JOIN proyectos r USING(id)
            LEFT JOIN fuentes f ON f.id=r.ubicacion_fuente_id WHERE v.id=p_id;
    END IF;
    IF resultado IS NULL THEN RAISE EXCEPTION 'Registro no encontrado' USING ERRCODE='P0002'; END IF;
    RETURN resultado;
END
$$;

CREATE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    anterior jsonb;
    propuesta jsonb;
    diferencia jsonb;
    prioridad sigat.prioridad;
    legado bigint;
    resultado bigint;
    ubicacion jsonb;
    correlacion_solicitud uuid := gen_random_uuid();
BEGIN
    cuenta := sigat.autorizar_actor(p_jti,correlacion_solicitud);
    anterior := sigat.inversion_para_solicitud(p_kind,p_id);
    PERFORM sigat.validar_alcance(cuenta,(anterior->>'comunaId')::sigat.cut_comuna);
    IF p_version IS DISTINCT FROM (anterior->>'version')::bigint THEN
        RAISE EXCEPTION 'El registro cambió desde que se abrió el formulario' USING ERRCODE='SG412'; END IF;
    IF anterior->>'estado'='Cancelado' OR EXISTS (
       SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente' AND
       (CASE WHEN p_kind='recursos' THEN s.recurso_id=p_id ELSE s.proyecto_id=p_id END))
       OR (p_kind='recursos' AND EXISTS (SELECT FROM cancelaciones WHERE recurso_id=p_id AND estado='Pendiente'))
    THEN RAISE EXCEPTION 'El registro está cancelado o tiene una solicitud pendiente' USING ERRCODE='SG409'; END IF;
    IF p_tipo='cancelacion' THEN
        propuesta := anterior || '{"estado":"Cancelado"}';
        IF p_kind='recursos' THEN legado := sigat_api.solicitar_cancelacion(p_jti,p_id,p_justificacion,correlacion_solicitud); END IF;
        prioridad := 'Alta';
    ELSIF p_tipo='modificacion' AND jsonb_typeof(p_campos)='object' THEN
        SELECT coalesce(jsonb_object_agg(key,value),'{}') INTO diferencia FROM jsonb_each(p_campos)
        WHERE key=ANY(ARRAY['nombre','descripcion','comunaId','categoria_id','subareaId','anio','prioridad','ubicacion']
            || CASE WHEN p_kind='recursos' THEN ARRAY['monto_asignado','zona_id'] ELSE ARRAY['estado','presupuesto'] END)
            AND value IS DISTINCT FROM anterior->key;
        propuesta := anterior || diferencia;
        IF propuesta->>'comunaId' IS DISTINCT FROM anterior->>'comunaId' AND NOT diferencia ? 'ubicacion' THEN
            propuesta := propuesta || '{"ubicacion":null}';
        END IF;
        PERFORM sigat.validar_alcance(cuenta,(propuesta->>'comunaId')::sigat.cut_comuna);
        IF NOT EXISTS (SELECT FROM comunas WHERE cut=propuesta->>'comunaId')
            OR NOT EXISTS (SELECT FROM subareas WHERE area_id=(propuesta->>'categoria_id')::bigint AND slug=propuesta->>'subareaId')
            OR (p_kind='recursos' AND NOT EXISTS (SELECT FROM zonas_referencia z
                WHERE z.id=(propuesta->>'zona_id')::bigint AND (z.tipo='generica' OR z.comuna_cut=propuesta->>'comunaId')))
        THEN RAISE EXCEPTION 'La propuesta contiene referencias territoriales o de catálogo inválidas' USING ERRCODE='23503'; END IF;
        IF propuesta->>'estado'='Cancelado' OR anterior=propuesta THEN
            RAISE EXCEPTION 'La propuesta no modifica campos válidos' USING ERRCODE='22023'; END IF;
        IF diferencia ? 'ubicacion' THEN
            ubicacion := diferencia->'ubicacion';
            IF jsonb_typeof(ubicacion)<>'object' OR ubicacion->>'tipo' IS DISTINCT FROM 'propuesta'
                OR NOT coalesce(ubicacion->>'fuente' ~ '^https?://[^[:space:]]+$',false)
                OR NOT coalesce((ubicacion->>'latitud')::float8 BETWEEN -35.005198572 AND -33.850685881
                    AND (ubicacion->>'longitud')::float8 BETWEEN -72.057540752 AND -70.009244897,false)
            THEN RAISE EXCEPTION 'Ubicación propuesta inválida' USING ERRCODE='22023'; END IF;
            propuesta := jsonb_set(propuesta,'{ubicacion}',jsonb_build_object('type','Point','coordinates',
                jsonb_build_array((ubicacion->>'longitud')::float8,(ubicacion->>'latitud')::float8),
                'fuente',ubicacion->>'fuente','verificada',false));
        END IF;
        prioridad := CASE WHEN diferencia ?| ARRAY['comunaId','anio','monto_asignado','presupuesto','zona_id'] THEN 'Alta'
            WHEN diferencia ?| ARRAY['estado','categoria_id','subareaId','ubicacion','prioridad'] THEN 'Media' ELSE 'Baja' END;
    ELSE
        RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE='22023';
    END IF;
    INSERT INTO solicitudes_inversion(recurso_id,proyecto_id,cancelacion_id,tipo,version_original,original,
        propuesta,solicitante,justificacion,prioridad,prioridad_sugerida,correlacion)
    VALUES (CASE WHEN p_kind='recursos' THEN p_id END,CASE WHEN p_kind='proyectos' THEN p_id END,
        legado,p_tipo,p_version,anterior,propuesta,cuenta.id,btrim(p_justificacion),prioridad,prioridad,correlacion_solicitud)
    RETURNING id INTO resultado;
    RETURN resultado;
END
$$;

CREATE FUNCTION sigat_api.resolver_solicitud_inversion(p_jti uuid,p_id bigint,p_aprobada boolean,p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    solicitud sigat.solicitudes_inversion;
    clase text;
    registro bigint;
    actual jsonb;
    propuesta jsonb;
    punto jsonb;
    fuente bigint;
BEGIN
    cuenta := sigat.autorizar_actor(p_jti,NULL,true);
    SELECT * INTO solicitud FROM solicitudes_inversion WHERE id=p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no encontrada' USING ERRCODE='P0002'; END IF;
    clase := CASE WHEN solicitud.recurso_id IS NULL THEN 'proyectos' ELSE 'recursos' END;
    registro := coalesce(solicitud.recurso_id,solicitud.proyecto_id);
    actual := sigat.inversion_para_solicitud(clase,registro);
    SELECT * INTO STRICT solicitud FROM solicitudes_inversion WHERE id=p_id FOR UPDATE;
    IF solicitud.estado<>'Pendiente' THEN RAISE EXCEPTION 'La solicitud ya fue resuelta' USING ERRCODE='SG409'; END IF;
    IF p_aprobada AND ((actual->>'version')::bigint<>solicitud.version_original OR actual<>solicitud.original) THEN
        RAISE EXCEPTION 'El registro cambió desde que se presentó la solicitud' USING ERRCODE='SG412';
    END IF;
    cuenta := sigat.autorizar_actor(p_jti,solicitud.correlacion,true);
    UPDATE solicitudes_inversion SET estado=CASE WHEN p_aprobada THEN 'Aprobada' ELSE 'Rechazada' END,
        revisor=cuenta.id,resuelta_en=clock_timestamp(),motivo=btrim(p_motivo) WHERE id=p_id;
    IF solicitud.cancelacion_id IS NOT NULL THEN
        PERFORM sigat_api.resolver_cancelacion(p_jti,solicitud.cancelacion_id,p_aprobada,p_motivo,solicitud.correlacion);
    ELSIF p_aprobada AND solicitud.tipo='cancelacion' THEN
        UPDATE proyectos SET estado='Cancelado',actualizado_por=cuenta.id WHERE id=registro;
    ELSIF p_aprobada THEN
        propuesta := solicitud.propuesta;
        PERFORM sigat_api.guardar_inversion(p_jti,clase,registro,solicitud.version_original,
            propuesta->>'nombre',propuesta->>'descripcion',propuesta->>'comunaId',(propuesta->>'categoria_id')::bigint,
            propuesta->>'subareaId',(propuesta->>'anio')::smallint,propuesta->>'prioridad',
            coalesce(propuesta->>'monto_asignado',propuesta->>'presupuesto')::numeric,(propuesta->>'zona_id')::bigint,
            CASE WHEN clase='proyectos' THEN propuesta->>'estado' END,solicitud.correlacion);
        punto := propuesta->'ubicacion';
        IF jsonb_typeof(punto)='object' AND punto IS DISTINCT FROM actual->'ubicacion' THEN
            INSERT INTO fuentes(conjunto,revision,clase,titulo,publicador,url,obtenida_el)
            VALUES ('ubicacion-solicitada',solicitud.correlacion::text,'operativa','Fuente declarada en la solicitud',
                'Solicitante SIGAT',punto->>'fuente',clock_timestamp()) RETURNING id INTO fuente;
            IF clase='recursos' THEN
                UPDATE recursos SET ubicacion_geom=ST_SetSRID(ST_MakePoint((punto->'coordinates'->>0)::float8,
                    (punto->'coordinates'->>1)::float8),4326),ubicacion_fuente_id=fuente,
                    ubicacion_verificada_en=NULL,actualizado_por=cuenta.id WHERE id=registro;
            ELSE
                UPDATE proyectos SET ubicacion_geom=ST_SetSRID(ST_MakePoint((punto->'coordinates'->>0)::float8,
                    (punto->'coordinates'->>1)::float8),4326),ubicacion_fuente_id=fuente,
                    ubicacion_verificada_en=NULL,actualizado_por=cuenta.id WHERE id=registro;
            END IF;
        END IF;
    END IF;
    IF p_aprobada THEN
        UPDATE solicitudes_inversion SET aplicado=sigat.inversion_para_solicitud(clase,registro) WHERE id=p_id;
    END IF;
END
$$;

CREATE FUNCTION sigat_api.leer_solicitudes_inversion(p_jti uuid)
RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    cuenta := sigat.actor_lectura(p_jti);
    RETURN QUERY SELECT jsonb_build_object(
        'id',s.id,'kind',CASE WHEN s.recurso_id IS NULL THEN 'proyectos' ELSE 'recursos' END,
        'registroId',coalesce(s.recurso_id,s.proyecto_id),'tipo',s.tipo,'original',s.original,
        'propuesto',s.propuesta,'aplicado',s.aplicado,'fecha',s.creada_en,'justificacion',s.justificacion,
        'estado',s.estado,'prioridad',s.prioridad,'prioridadSugerida',s.prioridad_sugerida,'leidaEn',s.leida_en,
        'solicitante',jsonb_build_object('id',u.id,'nombre',u.nombre),
        'resolucion',CASE WHEN s.revisor IS NOT NULL THEN jsonb_build_object('fecha',s.resuelta_en,
            'motivo',s.motivo,'administrador',jsonb_build_object('id',v.id,'nombre',v.nombre)) END)
    FROM solicitudes_inversion s JOIN usuarios u ON u.id=s.solicitante LEFT JOIN usuarios v ON v.id=s.revisor
    WHERE cuenta.role='administrador' OR (s.solicitante=cuenta.id AND s.original->>'comunaId'=cuenta."comunaId")
    ORDER BY s.creada_en DESC,s.id DESC;
END
$$;

CREATE FUNCTION sigat_api.priorizar_solicitud(p_jti uuid,p_id bigint,p_prioridad sigat.prioridad)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE correlacion_solicitud uuid;
BEGIN
    PERFORM sigat.actor_lectura(p_jti,true);
    SELECT correlacion INTO correlacion_solicitud FROM solicitudes_inversion WHERE id=p_id;
    PERFORM sigat.autorizar_actor(p_jti,correlacion_solicitud,true);
    UPDATE solicitudes_inversion SET prioridad=p_prioridad WHERE id=p_id AND estado='Pendiente';
    IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud ya no está pendiente' USING ERRCODE='SG409'; END IF;
END
$$;

CREATE FUNCTION sigat_api.marcar_solicitud_leida(p_jti uuid,p_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    cuenta := sigat.actor_lectura(p_jti);
    UPDATE solicitudes_inversion SET leida_en=coalesce(leida_en,clock_timestamp())
    WHERE id=p_id AND solicitante=cuenta.id AND estado<>'Pendiente'
        AND (cuenta.role='administrador' OR original->>'comunaId'=cuenta."comunaId");
    IF NOT FOUND THEN RAISE EXCEPTION 'Notificación no disponible' USING ERRCODE='P0002'; END IF;
END
$$;

CREATE FUNCTION sigat_api.identidad_sesion(p_jti uuid,p_usuario uuid)
RETURNS SETOF sigat_api.usuarios LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog,sigat,pg_temp AS $$
    SELECT u.* FROM sigat_api.usuarios u WHERE u.id=p_usuario AND u.estado='Activa'
        AND EXISTS (SELECT FROM sigat_api.sesion_vigente(p_jti,p_usuario))
$$;

REVOKE ALL ON sigat.solicitudes_inversion FROM PUBLIC,sigat_app;
REVOKE EXECUTE ON FUNCTION sigat_api.crear_solicitud_inversion(uuid,text,bigint,text,bigint,text,jsonb),
    sigat_api.resolver_solicitud_inversion(uuid,bigint,boolean,text),sigat_api.leer_solicitudes_inversion(uuid),
    sigat_api.priorizar_solicitud(uuid,bigint,sigat.prioridad),sigat_api.marcar_solicitud_leida(uuid,bigint),
    sigat_api.identidad_sesion(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.crear_solicitud_inversion(uuid,text,bigint,text,bigint,text,jsonb),
    sigat_api.resolver_solicitud_inversion(uuid,bigint,boolean,text),sigat_api.leer_solicitudes_inversion(uuid),
    sigat_api.priorizar_solicitud(uuid,bigint,sigat.prioridad),sigat_api.marcar_solicitud_leida(uuid,bigint),
    sigat_api.identidad_sesion(uuid,uuid) TO sigat_app;
