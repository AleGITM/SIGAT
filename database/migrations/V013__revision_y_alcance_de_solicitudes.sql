ALTER TABLE sigat.solicitudes_inversion
    DROP CONSTRAINT solicitudes_inversion_tipo_check,
    ADD CONSTRAINT solicitudes_inversion_tipo_check CHECK (tipo IN ('modificacion','cancelacion','revision')),
    ADD COLUMN correccion_sugerida text CHECK (length(btrim(correccion_sugerida)) BETWEEN 1 AND 4000),
    ADD COLUMN revision_origen_id bigint REFERENCES sigat.solicitudes_inversion(id),
    ADD COLUMN rol_solicitante text REFERENCES sigat.roles(codigo),
    ADD CONSTRAINT revision_no_aplica CHECK (tipo <> 'revision' OR aplicado IS NULL),
    ADD CONSTRAINT solo_revision_sugiere CHECK (tipo = 'revision' OR correccion_sugerida IS NULL),
    ADD CONSTRAINT revision_origen_de_modificacion CHECK (tipo = 'modificacion' OR revision_origen_id IS NULL);

-- La auditoría conserva el rol vigente al crear la solicitud, incluso si la cuenta cambió después.
UPDATE sigat.solicitudes_inversion s SET rol_solicitante = coalesce(
    (SELECT e.actor_rol FROM sigat.eventos_auditoria e
     WHERE e.entidad='solicitudes_inversion' AND e.entidad_clave=jsonb_build_array(s.id)::text AND e.accion='alta'
     ORDER BY e.id LIMIT 1), u.rol_codigo)
FROM sigat.usuarios u WHERE u.id=s.solicitante;
ALTER TABLE sigat.solicitudes_inversion ALTER COLUMN rol_solicitante SET NOT NULL;

DROP INDEX sigat.solicitud_recurso_pendiente;
DROP INDEX sigat.solicitud_proyecto_pendiente;
CREATE UNIQUE INDEX solicitud_recurso_pendiente ON sigat.solicitudes_inversion(recurso_id)
    WHERE estado='Pendiente' AND tipo<>'revision' AND recurso_id IS NOT NULL;
CREATE UNIQUE INDEX solicitud_proyecto_pendiente ON sigat.solicitudes_inversion(proyecto_id)
    WHERE estado='Pendiente' AND tipo<>'revision' AND proyecto_id IS NOT NULL;
CREATE UNIQUE INDEX revision_recurso_pendiente ON sigat.solicitudes_inversion(solicitante,recurso_id)
    WHERE estado='Pendiente' AND tipo='revision' AND recurso_id IS NOT NULL;
CREATE UNIQUE INDEX revision_proyecto_pendiente ON sigat.solicitudes_inversion(solicitante,proyecto_id)
    WHERE estado='Pendiente' AND tipo='revision' AND proyecto_id IS NOT NULL;
CREATE INDEX solicitudes_comuna ON sigat.solicitudes_inversion((original->>'comunaId'),creada_en DESC,id);

CREATE OR REPLACE FUNCTION sigat.bloquear_edicion_con_solicitud()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sigat,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente' AND s.tipo<>'revision'
        AND ((TG_TABLE_NAME='recursos' AND s.recurso_id=OLD.id) OR (TG_TABLE_NAME='proyectos' AND s.proyecto_id=OLD.id)))
    THEN RAISE EXCEPTION 'El registro tiene una solicitud pendiente' USING ERRCODE='SG409'; END IF;
    IF TG_TABLE_NAME='proyectos' AND OLD.estado='Cancelado' THEN
        RAISE EXCEPTION 'El proyecto está cancelado' USING ERRCODE='SG409';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION sigat.coordinar_cancelacion()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sigat,pg_temp AS $$
BEGIN
    IF EXISTS (SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente' AND s.tipo<>'revision'
        AND (CASE WHEN TG_OP='INSERT' THEN s.recurso_id=NEW.recurso_id ELSE s.cancelacion_id=OLD.id END))
    THEN RAISE EXCEPTION 'Usa la solicitud de inversión para resolver la cancelación' USING ERRCODE='SG409'; END IF;
    RETURN NEW;
END
$$;

CREATE FUNCTION sigat.autorizar_actor(p_jti uuid, p_correlacion uuid, p_admin boolean, p_revision boolean)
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
    IF cuenta.rol_codigo <> 'administrador' AND (p_admin OR (cuenta.rol_codigo <> 'funcionario' AND NOT (p_revision AND cuenta.rol_codigo='consultor'))) THEN
        RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('sigat.actor', cuenta.id::text, true);
    PERFORM set_config('sigat.correlacion', coalesce(p_correlacion::text, ''), true);
    RETURN cuenta;
END
$$;

CREATE OR REPLACE FUNCTION sigat.autorizar_actor(p_jti uuid,p_correlacion uuid,p_admin boolean DEFAULT false)
RETURNS sigat.usuarios LANGUAGE sql SET search_path=pg_catalog,sigat,pg_temp AS $$
    SELECT sigat.autorizar_actor(p_jti,p_correlacion,p_admin,false)
$$;
REVOKE EXECUTE ON FUNCTION sigat.autorizar_actor(uuid,uuid,boolean,boolean) FROM PUBLIC;

CREATE FUNCTION sigat.actor_solicitudes(p_jti uuid)
RETURNS sigat_api.usuarios LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    SELECT u.* INTO cuenta FROM sesiones s JOIN sigat_api.usuarios u ON u.id=s.usuario_id
    WHERE s.id=p_jti AND s.revocada_en IS NULL AND s.expira_en>statement_timestamp() AND u.estado='Activa';
    IF NOT FOUND THEN RAISE EXCEPTION 'Sesión inválida' USING ERRCODE='28000'; END IF;
    RETURN cuenta;
END
$$;
REVOKE EXECUTE ON FUNCTION sigat.actor_solicitudes(uuid) FROM PUBLIC;

CREATE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb,p_correccion text,p_revision_origen bigint)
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
    cuenta := sigat.autorizar_actor(p_jti,correlacion_solicitud,false,p_tipo IS NOT DISTINCT FROM 'revision');
    anterior := sigat.inversion_para_solicitud(p_kind,p_id);
    PERFORM sigat.validar_alcance(cuenta,(anterior->>'comunaId')::sigat.cut_comuna);
    IF p_version IS DISTINCT FROM (anterior->>'version')::bigint THEN
        RAISE EXCEPTION 'El registro cambió desde que se abrió el formulario' USING ERRCODE='SG412'; END IF;
    IF p_correccion IS NOT NULL AND p_tipo IS DISTINCT FROM 'revision' THEN
        RAISE EXCEPTION 'La sugerencia corresponde a una revisión' USING ERRCODE='22023';
    END IF;
    IF p_revision_origen IS NOT NULL AND (p_tipo IS DISTINCT FROM 'modificacion' OR NOT EXISTS (
        SELECT FROM solicitudes_inversion s WHERE s.id=p_revision_origen AND s.tipo='revision' AND s.estado='Aprobada'
        AND (cuenta.rol_codigo='administrador' OR s.solicitante=cuenta.id OR s.original->>'comunaId'=cuenta.comuna_cut)
        AND CASE WHEN p_kind='recursos' THEN s.recurso_id=p_id ELSE s.proyecto_id=p_id END
    )) THEN RAISE EXCEPTION 'La revisión de origen no corresponde al registro' USING ERRCODE='22023'; END IF;
    IF p_tipo='revision' THEN
        IF p_campos IS NOT NULL THEN RAISE EXCEPTION 'La revisión no admite cambios oficiales' USING ERRCODE='22023'; END IF;
        propuesta := anterior;
        prioridad := 'Media';
    ELSE
        IF anterior->>'estado'='Cancelado' OR EXISTS (
           SELECT FROM solicitudes_inversion s WHERE s.estado='Pendiente' AND s.tipo<>'revision' AND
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
                || CASE WHEN p_kind='recursos' THEN ARRAY['monto_asignado','zona_id'] ELSE ARRAY['estado','presupuesto','fechaInicio','fechaTermino'] END)
                AND value IS DISTINCT FROM coalesce(anterior->key,'null'::jsonb);
            propuesta := anterior || diferencia;
            IF propuesta->>'comunaId' IS DISTINCT FROM anterior->>'comunaId' AND NOT diferencia ? 'ubicacion' THEN
                propuesta := propuesta || '{"ubicacion":null}';
            END IF;
            PERFORM sigat.validar_alcance(cuenta,(propuesta->>'comunaId')::sigat.cut_comuna);
            IF NOT EXISTS (SELECT FROM comunas WHERE cut=propuesta->>'comunaId') THEN
                RAISE EXCEPTION 'Comuna inexistente' USING ERRCODE='23503', CONSTRAINT='inversion_comuna';
            END IF;
            PERFORM sigat.validar_catalogo_inversion(p_kind,(propuesta->>'comunaId')::sigat.cut_comuna,
                (propuesta->>'categoria_id')::bigint,propuesta->>'subareaId',(propuesta->>'zona_id')::bigint,
                diferencia ? 'categoria_id', diferencia ?| ARRAY['categoria_id','subareaId'], diferencia ? 'zona_id');
            IF p_kind='proyectos' AND (propuesta->>'fechaInicio')::date > (propuesta->>'fechaTermino')::date THEN
                RAISE EXCEPTION 'El término precede al inicio' USING ERRCODE='23514', CONSTRAINT='proyecto_orden_fechas';
            END IF;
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
                WHEN diferencia ?| ARRAY['estado','categoria_id','subareaId','ubicacion','prioridad','fechaInicio','fechaTermino'] THEN 'Media' ELSE 'Baja' END;
        ELSE
            RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE='22023';
        END IF;
    END IF;
    INSERT INTO solicitudes_inversion(recurso_id,proyecto_id,cancelacion_id,tipo,version_original,original,
        propuesta,solicitante,justificacion,prioridad,prioridad_sugerida,correlacion,rol_solicitante,correccion_sugerida,revision_origen_id)
    VALUES (CASE WHEN p_kind='recursos' THEN p_id END,CASE WHEN p_kind='proyectos' THEN p_id END,
        legado,p_tipo,p_version,anterior,propuesta,cuenta.id,btrim(p_justificacion),prioridad,prioridad,correlacion_solicitud,cuenta.rol_codigo,nullif(btrim(p_correccion),''),p_revision_origen)
    RETURNING id INTO resultado;
    RETURN resultado;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb)
RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
    SELECT sigat_api.crear_solicitud_inversion(p_jti,p_kind,p_id,p_tipo,p_version,p_justificacion,p_campos,NULL,NULL)
$$;
REVOKE EXECUTE ON FUNCTION sigat_api.crear_solicitud_inversion(uuid,text,bigint,text,bigint,text,jsonb,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.crear_solicitud_inversion(uuid,text,bigint,text,bigint,text,jsonb,text,bigint) TO sigat_app;

CREATE OR REPLACE FUNCTION sigat_api.resolver_solicitud_inversion(p_jti uuid,p_id bigint,p_aprobada boolean,p_motivo text)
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
    IF solicitud.tipo <> 'revision' THEN actual := sigat.inversion_para_solicitud(clase,registro); END IF;
    SELECT * INTO STRICT solicitud FROM solicitudes_inversion WHERE id=p_id FOR UPDATE;
    IF solicitud.estado<>'Pendiente' THEN RAISE EXCEPTION 'La solicitud ya fue resuelta' USING ERRCODE='SG409'; END IF;
    IF p_aprobada AND solicitud.tipo <> 'revision' AND ((actual->>'version')::bigint<>solicitud.version_original OR actual<>solicitud.original) THEN
        RAISE EXCEPTION 'El registro cambió desde que se presentó la solicitud' USING ERRCODE='SG412';
    END IF;
    cuenta := sigat.autorizar_actor(p_jti,solicitud.correlacion,true);
    UPDATE solicitudes_inversion SET estado=CASE WHEN p_aprobada THEN 'Aprobada' ELSE 'Rechazada' END,
        revisor=cuenta.id,resuelta_en=clock_timestamp(),motivo=btrim(p_motivo) WHERE id=p_id;
    IF solicitud.tipo='revision' THEN RETURN; END IF;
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
            CASE WHEN clase='proyectos' THEN propuesta->>'estado' END,solicitud.correlacion,
            CASE WHEN clase='proyectos' THEN jsonb_build_object(
                'fechaInicio',propuesta->'fechaInicio','fechaTermino',propuesta->'fechaTermino') END);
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

CREATE OR REPLACE FUNCTION sigat_api.leer_solicitudes_inversion(p_jti uuid)
RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    cuenta := sigat.actor_solicitudes(p_jti);
    RETURN QUERY SELECT jsonb_build_object(
        'id',s.id,'kind',CASE WHEN s.recurso_id IS NULL THEN 'proyectos' ELSE 'recursos' END,
        'registroId',coalesce(s.recurso_id,s.proyecto_id),'tipo',s.tipo,'original',CASE WHEN visible.completa THEN s.original ELSE s.original - ARRAY['ubicacion','descripcion'] END,
        'propuesto',CASE WHEN visible.completa THEN s.propuesta ELSE s.original - ARRAY['ubicacion','descripcion'] END,
        'aplicado',CASE WHEN visible.completa THEN s.aplicado ELSE s.aplicado - ARRAY['ubicacion','descripcion'] END,
        'fecha',s.creada_en,'justificacion',CASE WHEN visible.completa THEN s.justificacion END,
        'correccionSugerida',CASE WHEN visible.completa THEN s.correccion_sugerida END,
        'revisionOrigenId',CASE WHEN cuenta.role='administrador' OR (origen.solicitante=cuenta.id
            OR (cuenta.role='funcionario' AND origen.original->>'comunaId'=cuenta."comunaId")) THEN s.revision_origen_id END,
        'restringida',NOT visible.completa,'propia',s.solicitante=cuenta.id,
        'estado',s.estado,'prioridad',CASE WHEN visible.completa THEN s.prioridad END,
        'prioridadSugerida',CASE WHEN visible.completa THEN s.prioridad_sugerida END,'leidaEn',CASE WHEN s.solicitante=cuenta.id THEN s.leida_en END,
        'solicitante',CASE WHEN visible.completa THEN jsonb_build_object('id',u.id,'nombre',u.nombre,'role',s.rol_solicitante) END,
        'resolucion',CASE WHEN s.revisor IS NOT NULL THEN jsonb_build_object('fecha',s.resuelta_en,
            'motivo',CASE WHEN visible.completa THEN s.motivo END,
            'administrador',CASE WHEN cuenta.role='administrador' THEN jsonb_build_object('id',v.id,'nombre',v.nombre) END) END)
    FROM solicitudes_inversion s JOIN usuarios u ON u.id=s.solicitante LEFT JOIN usuarios v ON v.id=s.revisor
    LEFT JOIN solicitudes_inversion origen ON origen.id=s.revision_origen_id
    CROSS JOIN LATERAL (SELECT cuenta.role='administrador' OR s.solicitante=cuenta.id AS completa) visible
    WHERE visible.completa OR (cuenta.role='funcionario' AND (
        s.original->>'comunaId'=cuenta."comunaId"
        OR (s.estado='Aprobada' AND s.aplicado->>'comunaId'=cuenta."comunaId")
    ))
    ORDER BY s.creada_en DESC,s.id DESC;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.marcar_solicitud_leida(p_jti uuid,p_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    cuenta := sigat.actor_solicitudes(p_jti);
    UPDATE solicitudes_inversion SET leida_en=coalesce(leida_en,clock_timestamp())
    WHERE id=p_id AND solicitante=cuenta.id AND estado<>'Pendiente';
    IF NOT FOUND THEN RAISE EXCEPTION 'Notificación no disponible' USING ERRCODE='P0002'; END IF;
END
$$;
