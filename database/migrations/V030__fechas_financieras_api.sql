-- Se amplían las vistas al final y se mantienen las firmas y permisos de las funciones.
CREATE OR REPLACE VIEW sigat_api.recursos AS
SELECT r.id, r.nombre, r.descripcion, r.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       r.area_id AS categoria_id, r.subarea_slug AS "subareaId", r.zona_id, r.anio, r.prioridad,
       r.monto_asignado, r.estado, r.version,
       CASE WHEN r.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(r.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion, r.creado_en AS "creadoEn",
       r.fecha_asignacion AS "fechaAsignacion"
FROM sigat.recursos r JOIN sigat.comunas c ON c.cut = r.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = r.ubicacion_fuente_id;

CREATE OR REPLACE VIEW sigat_api.proyectos AS
SELECT p.id, p.nombre, p.descripcion, p.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       p.area_id AS categoria_id, p.subarea_slug AS "subareaId", p.anio, p.prioridad,
       p.presupuesto, p.estado, p.version,
       CASE WHEN p.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(p.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion, p.creado_en AS "creadoEn",
       p.fecha_inicio AS "fechaInicio", p.fecha_termino AS "fechaTermino",
       p.fecha_presupuestaria AS "fechaPresupuestaria"
FROM sigat.proyectos p JOIN sigat.comunas c ON c.cut = p.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = p.ubicacion_fuente_id;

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
       OR (p_tipo = 'recursos' AND (p_estado IS NOT NULL OR (p_fechas - 'fechaAsignacion') <> '{}'::jsonb))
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
                                  fecha_asignacion,prioridad,monto_asignado,creado_por,actualizado_por,ubicacion_geom,ubicacion_fuente_id)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_zona,p_anio,
                    (p_fechas->>'fechaAsignacion')::date,p_prioridad,p_clp::bigint,actor.id,actor.id,vinculacion.punto,vinculacion.fuente_id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE recursos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, zona_id=p_zona, anio=p_anio, prioridad=p_prioridad,
                fecha_asignacion=CASE WHEN p_fechas ? 'fechaAsignacion'
                    THEN (p_fechas->>'fechaAsignacion')::date ELSE fecha_asignacion END,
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
                                   prioridad,presupuesto,estado,creado_por,actualizado_por,fecha_presupuestaria,
                                   fecha_inicio,fecha_termino,
                                   ubicacion_geom,ubicacion_fuente_id)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_anio,p_prioridad,
                    p_clp::bigint,p_estado,actor.id,actor.id,(p_fechas->>'fechaPresupuestaria')::date,
                    (p_fechas->>'fechaInicio')::date,(p_fechas->>'fechaTermino')::date,vinculacion.punto,vinculacion.fuente_id)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE proyectos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, anio=p_anio, prioridad=p_prioridad,
                presupuesto=p_clp::bigint, estado=p_estado, actualizado_por=actor.id,
                fecha_presupuestaria=CASE WHEN p_fechas ? 'fechaPresupuestaria'
                    THEN (p_fechas->>'fechaPresupuestaria')::date ELSE fecha_presupuestaria END,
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

CREATE OR REPLACE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb,p_correccion text,p_revision_origen bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    anterior jsonb;
    propuesta jsonb;
    diferencia jsonb;
    campo_fecha text := CASE WHEN p_kind='recursos' THEN 'fechaAsignacion' ELSE 'fechaPresupuestaria' END;
    ubicacion jsonb;
    vinculacion vinculacion_de_inversion;
    retiro boolean := false;
    prioridad sigat.prioridad;
    legado bigint;
    resultado bigint;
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
            WHERE key=ANY(ARRAY[campo_fecha,'nombre','descripcion','comunaId','categoria_id','subareaId','anio','prioridad']
                || CASE WHEN p_kind='recursos' THEN ARRAY['monto_asignado','zona_id'] ELSE ARRAY['estado','presupuesto','fechaInicio','fechaTermino'] END)
                AND CASE WHEN key='descripcion' THEN coalesce(value #>> '{}','') IS DISTINCT FROM coalesce(anterior->>key,'')
                         ELSE value IS DISTINCT FROM coalesce(anterior->key,'null'::jsonb) END;
            propuesta := anterior || diferencia;
            PERFORM sigat.validar_alcance(cuenta,(propuesta->>'comunaId')::sigat.cut_comuna);
            IF NOT EXISTS (SELECT FROM comunas WHERE cut=propuesta->>'comunaId') THEN
                RAISE EXCEPTION 'Comuna inexistente' USING ERRCODE='23503', CONSTRAINT='inversion_comuna';
            END IF;
            PERFORM sigat.validar_catalogo_inversion(p_kind,(propuesta->>'comunaId')::sigat.cut_comuna,
                (propuesta->>'categoria_id')::bigint,propuesta->>'subareaId',(propuesta->>'zona_id')::bigint,
                diferencia ? 'categoria_id', diferencia ?| ARRAY['categoria_id','subareaId'], diferencia ? 'zona_id');
            -- La propuesta ya incluye la fecha original si se omitió en los cambios.
            IF (anterior->>campo_fecha IS NOT NULL AND propuesta->>campo_fecha IS NULL)
                OR EXTRACT(YEAR FROM (propuesta->>campo_fecha)::date) <> (propuesta->>'anio')::integer THEN
                RAISE EXCEPTION 'La fecha financiera no se puede eliminar y debe corresponder al año de inversión'
                    USING ERRCODE='23514', CONSTRAINT='inversion_fecha_propuesta', COLUMN=campo_fecha;
            END IF;
            IF p_kind='proyectos' AND (propuesta->>'fechaInicio')::date > (propuesta->>'fechaTermino')::date THEN
                RAISE EXCEPTION 'El término precede al inicio' USING ERRCODE='23514', CONSTRAINT='proyecto_orden_fechas';
            END IF;
            IF p_campos ? 'ubicacion' THEN
                ubicacion := CASE WHEN p_campos->'ubicacion'='null'::jsonb THEN 'null'::jsonb
                                  ELSE normalizar_ubicacion_de_inversion(p_campos->'ubicacion') END;
            END IF;
            vinculacion := resolver_vinculacion_de_inversion(p_kind,p_id,anterior->>'comunaId',
                propuesta->>'comunaId',ubicacion);
            IF vinculacion.cambia THEN
                retiro := ubicacion IS NOT DISTINCT FROM 'null'::jsonb;
                propuesta := propuesta || jsonb_build_object('ubicacion',CASE WHEN vinculacion.punto IS NOT NULL THEN
                    jsonb_build_object('type','Point','coordinates',jsonb_build_array(ST_X(vinculacion.punto),ST_Y(vinculacion.punto)),
                        'fuente',vinculacion.enlace,'verificada',false) END);
            END IF;
            IF propuesta->>'estado'='Cancelado' OR (anterior=propuesta AND NOT vinculacion.cambia) THEN
                RAISE EXCEPTION 'La propuesta no modifica campos válidos' USING ERRCODE='22023', CONSTRAINT='inversion_sin_cambios';
            END IF;
            prioridad := CASE WHEN diferencia ?| ARRAY['comunaId','anio','monto_asignado','presupuesto','zona_id'] THEN 'Alta'
                WHEN vinculacion.cambia OR diferencia ?| ARRAY[campo_fecha,'estado','categoria_id','subareaId','prioridad','fechaInicio','fechaTermino'] THEN 'Media'
                ELSE 'Baja' END;
        ELSE
            RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE='22023';
        END IF;
    END IF;
    INSERT INTO solicitudes_inversion(recurso_id,proyecto_id,cancelacion_id,tipo,version_original,original,
        propuesta,solicitante,justificacion,prioridad,prioridad_sugerida,correlacion,rol_solicitante,correccion_sugerida,revision_origen_id,retiro_ubicacion)
    VALUES (CASE WHEN p_kind='recursos' THEN p_id END,CASE WHEN p_kind='proyectos' THEN p_id END,
        legado,p_tipo,p_version,anterior,propuesta,cuenta.id,btrim(p_justificacion),prioridad,prioridad,correlacion_solicitud,cuenta.rol_codigo,nullif(btrim(p_correccion),''),p_revision_origen,retiro)
    RETURNING id INTO resultado;
    RETURN resultado;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.resolver_solicitud_inversion(p_jti uuid,p_id bigint,p_aprobada boolean,p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    solicitud sigat.solicitudes_inversion;
    clase text;
    campo_fecha text;
    registro bigint;
    actual jsonb;
    propuesta jsonb;
    ubicacion jsonb;
    vinculacion vinculacion_de_inversion;
BEGIN
    cuenta := sigat.autorizar_actor(p_jti,NULL,true);
    SELECT * INTO solicitud FROM solicitudes_inversion WHERE id=p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no encontrada' USING ERRCODE='P0002'; END IF;
    clase := CASE WHEN solicitud.recurso_id IS NULL THEN 'proyectos' ELSE 'recursos' END;
    campo_fecha := CASE WHEN clase='recursos' THEN 'fechaAsignacion' ELSE 'fechaPresupuestaria' END;
    registro := coalesce(solicitud.recurso_id,solicitud.proyecto_id);
    IF solicitud.tipo <> 'revision' THEN actual := sigat.inversion_para_solicitud(clase,registro); END IF;
    SELECT * INTO STRICT solicitud FROM solicitudes_inversion WHERE id=p_id FOR UPDATE;
    IF solicitud.estado<>'Pendiente' THEN RAISE EXCEPTION 'La solicitud ya fue resuelta' USING ERRCODE='SG409'; END IF;
    -- Las solicitudes anteriores a V030 carecen de la clave financiera.
    -- Se conserva el control de versión y se comparan todos los campos originales.
    IF p_aprobada AND solicitud.tipo <> 'revision' AND (
        (actual->>'version')::bigint<>solicitud.version_original
        OR (CASE WHEN solicitud.original ? campo_fecha THEN actual ELSE actual - campo_fecha END) <> solicitud.original
    ) THEN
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
        IF NOT propuesta ? campo_fecha THEN
            propuesta := propuesta || jsonb_build_object(campo_fecha,actual->campo_fecha);
        END IF;
        IF solicitud.retiro_ubicacion THEN
            ubicacion := 'null'::jsonb;
        ELSIF jsonb_typeof(propuesta->'ubicacion')='object'
            AND propuesta->'ubicacion' IS DISTINCT FROM actual->'ubicacion' THEN
            ubicacion := propuesta->'ubicacion';
        END IF;
        vinculacion := resolver_vinculacion_de_inversion(clase,registro,actual->>'comunaId',
            propuesta->>'comunaId',ubicacion);
        IF propuesta - 'ubicacion'=actual - 'ubicacion' AND NOT vinculacion.cambia THEN
            RAISE EXCEPTION 'La propuesta no modifica campos válidos' USING ERRCODE='22023', CONSTRAINT='inversion_sin_cambios';
        END IF;
        PERFORM sigat.guardar_inversion_con_ubicacion(p_jti,clase,registro,solicitud.version_original,
            propuesta->>'nombre',propuesta->>'descripcion',propuesta->>'comunaId',(propuesta->>'categoria_id')::bigint,
            propuesta->>'subareaId',(propuesta->>'anio')::smallint,propuesta->>'prioridad',
            coalesce(propuesta->>'monto_asignado',propuesta->>'presupuesto')::numeric,(propuesta->>'zona_id')::bigint,
            CASE WHEN clase='proyectos' THEN propuesta->>'estado' END,solicitud.correlacion,
            CASE WHEN clase='proyectos' THEN jsonb_build_object(
                'fechaInicio',propuesta->'fechaInicio','fechaTermino',propuesta->'fechaTermino',
                'fechaPresupuestaria',propuesta->'fechaPresupuestaria')
            ELSE jsonb_build_object('fechaAsignacion',propuesta->'fechaAsignacion') END,
            vinculacion);
    END IF;
    IF p_aprobada THEN
        UPDATE solicitudes_inversion SET aplicado=sigat.inversion_para_solicitud(clase,registro) WHERE id=p_id;
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.guardar_financiamiento(
    p_jti uuid, p_clave uuid, p_proyecto bigint, p_alta jsonb, p_agregar bigint[], p_retirar bigint[]
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog,sigat,pg_temp AS $$
DECLARE
    cuenta usuarios;
    proyecto proyectos;
    recurso recursos;
    movimiento proyecto_recursos;
    anterior altas_inversion;
    datos_operacion jsonb;
    respuesta jsonb;
    registro jsonb;
    campos jsonb;
    nuevo jsonb;
    id_recurso bigint;
    proyecto_id bigint := p_proyecto;
    agregar bigint[] := coalesce(p_agregar,ARRAY[]::bigint[]);
    retirar bigint[] := coalesce(p_retirar,ARRAY[]::bigint[]);
BEGIN
    cuenta := autorizar_actor(p_jti,p_clave);
    IF num_nonnulls(p_proyecto,p_alta) <> 1
       OR cardinality(agregar) > 100 OR cardinality(retirar) > 100
       OR agregar && retirar
       OR (p_alta IS NOT NULL AND cardinality(retirar) > 0)
    THEN
        RAISE EXCEPTION 'Operación de financiamiento inválida' USING ERRCODE='22023';
    END IF;
    IF p_proyecto IS NOT NULL THEN
        SELECT * INTO proyecto FROM proyectos WHERE id=p_proyecto FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Proyecto inexistente' USING ERRCODE='P0002'; END IF;
        PERFORM validar_alcance(cuenta,proyecto.comuna_cut);
    ELSE
        campos := p_alta->'proyecto';
        PERFORM validar_alcance(cuenta,(campos->>'comunaId')::cut_comuna);
        IF jsonb_typeof(p_alta->'nuevos') IS DISTINCT FROM 'array'
           OR jsonb_array_length(p_alta->'nuevos') > 30 THEN
            RAISE EXCEPTION 'Recursos nuevos inválidos' USING ERRCODE='22023';
        END IF;
    END IF;

    datos_operacion := jsonb_build_object('financiamiento',p_alta,'proyecto',p_proyecto,'agregar',agregar,'retirar',retirar);
    INSERT INTO altas_inversion(actor_id,clave,datos) VALUES (cuenta.id,p_clave,datos_operacion)
        ON CONFLICT(actor_id,clave) DO NOTHING;
    SELECT * INTO STRICT anterior FROM altas_inversion
        WHERE actor_id=cuenta.id AND clave=p_clave FOR UPDATE;
    IF anterior.datos IS DISTINCT FROM datos_operacion THEN
        RAISE EXCEPTION 'La clave ya se utilizó para otra operación' USING ERRCODE='SG410';
    END IF;
    IF anterior.resultado IS NOT NULL THEN RETURN anterior.resultado; END IF;

    IF p_alta IS NOT NULL THEN
        registro := sigat_api.alta_inversion(p_jti,gen_random_uuid(),'proyectos',campos->>'nombre',
            coalesce(campos->>'descripcion',''),campos->>'comunaId',(campos->>'categoria_id')::bigint,
            campos->>'subareaId',(campos->>'anio')::smallint,campos->>'prioridad',(campos->>'presupuesto')::numeric,
            NULL,campos->>'estado',jsonb_build_object('fechaPresupuestaria',campos->'fechaPresupuestaria',
                'fechaInicio',campos->'fechaInicio','fechaTermino',campos->'fechaTermino'),
            campos->'ubicacion');
        proyecto_id := (registro->>'id')::bigint;
        SELECT * INTO STRICT proyecto FROM proyectos WHERE id=proyecto_id;
        FOR nuevo IN SELECT value FROM jsonb_array_elements(p_alta->'nuevos') LOOP
            registro := sigat_api.alta_inversion(p_jti,gen_random_uuid(),'recursos',nuevo->>'nombre','',
                proyecto.comuna_cut::text,proyecto.area_id,proyecto.subarea_slug,proyecto.anio::smallint,
                proyecto.prioridad::text,(nuevo->>'monto_asignado')::numeric,NULL,NULL,
                jsonb_build_object('fechaAsignacion',nuevo->'fechaAsignacion'),NULL);
            agregar := array_append(agregar,(registro->>'id')::bigint);
        END LOOP;
        PERFORM autorizar_actor(p_jti,p_clave);
    ELSIF proyecto.estado = 'Cancelado' THEN
        RAISE EXCEPTION 'Proyecto cancelado' USING ERRCODE='SG409';
    END IF;

    -- El orden de bloqueo es común para las altas y los cambios de vínculos.
    FOR id_recurso IN SELECT DISTINCT id FROM unnest(agregar || retirar) ids(id) ORDER BY id LOOP
        SELECT * INTO recurso FROM recursos r WHERE r.id=id_recurso FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Recurso inexistente' USING ERRCODE='P0002'; END IF;
        PERFORM validar_alcance(cuenta,recurso.comuna_cut);
        IF id_recurso = ANY(retirar) THEN
            DELETE FROM proyecto_recursos v WHERE v.proyecto_id=proyecto.id AND v.recurso_id=recurso.id
                RETURNING * INTO movimiento;
            IF NOT FOUND THEN RAISE EXCEPTION 'El vínculo cambió' USING ERRCODE='SG412'; END IF;
            INSERT INTO eventos_auditoria(actor_usuario_id,actor_rol,actor_comuna_cut,entidad,entidad_clave,
                accion,antes,despues,correlacion_id)
            VALUES (cuenta.id,cuenta.rol_codigo,cuenta.comuna_cut,'proyecto_recursos',
                jsonb_build_array(proyecto.id,recurso.id)::text,'cambio',to_jsonb(movimiento),
                jsonb_build_object('proyecto_id',proyecto.id,'recurso_id',recurso.id,'retirado',true),p_clave);
        ELSE
            IF recurso.estado <> 'Activo' THEN
                RAISE EXCEPTION 'Recurso cancelado' USING ERRCODE='SG409';
            END IF;
            IF (recurso.comuna_cut,recurso.area_id,recurso.anio)
               IS DISTINCT FROM (proyecto.comuna_cut,proyecto.area_id,proyecto.anio) THEN
                RAISE EXCEPTION 'El recurso y el proyecto deben compartir comuna, área y año' USING ERRCODE='SG421';
            END IF;
            INSERT INTO proyecto_recursos(recurso_id,proyecto_id,comuna_cut,area_id,anio,creado_por)
            VALUES (recurso.id,proyecto.id,proyecto.comuna_cut,proyecto.area_id,proyecto.anio,cuenta.id)
            ON CONFLICT (recurso_id) DO NOTHING;
            IF NOT FOUND THEN RAISE EXCEPTION 'El recurso ya está asociado' USING ERRCODE='SG411'; END IF;
        END IF;
    END LOOP;

    respuesta := jsonb_build_object('id',proyecto.id);
    UPDATE altas_inversion SET resultado=respuesta WHERE actor_id=cuenta.id AND clave=p_clave;
    RETURN respuesta;
END
$$;
