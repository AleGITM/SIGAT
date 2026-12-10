-- Compatibilidad con la comuna declarada según la misma cartografía y
-- semántica de borde que usa la identificación pública de puntos.
CREATE FUNCTION sigat.validar_punto_de_inversion(p_comuna text,p_punto public.geometry)
RETURNS void LANGUAGE plpgsql
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
BEGIN
    -- Mantiene la revisión utilizada hasta finalizar la escritura.
    PERFORM FROM comunas_geoespaciales c
        WHERE c.cut=p_comuna AND ST_Covers(c.geom,p_punto) FOR SHARE OF c;
    IF NOT FOUND THEN
        IF NOT EXISTS (SELECT FROM comunas_geoespaciales) THEN
            RAISE EXCEPTION 'No hay cartografía comunal vigente disponible' USING ERRCODE='SG503';
        END IF;
        RAISE EXCEPTION 'La ubicación no pertenece a la comuna declarada'
            USING ERRCODE='23514', CONSTRAINT='inversion_ubicacion_comuna';
    END IF;
END
$$;

CREATE FUNCTION sigat.normalizar_ubicacion_de_inversion(p_datos jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    punto geometry;
    fuente text := p_datos->>'fuente';
BEGIN
    IF jsonb_typeof(p_datos) IS DISTINCT FROM 'object'
        OR p_datos->>'tipo' IS DISTINCT FROM 'propuesta'
        OR jsonb_typeof(p_datos->'latitud') IS DISTINCT FROM 'number'
        OR jsonb_typeof(p_datos->'longitud') IS DISTINCT FROM 'number'
        OR (p_datos - ARRAY['tipo','latitud','longitud','fuente'])<>'{}'::jsonb
        OR (fuente IS NOT NULL AND (jsonb_typeof(p_datos->'fuente')<>'string'
            OR length(fuente)>2048 OR fuente !~ '^https?://[^[:space:]]+$')) THEN
        RAISE EXCEPTION 'Ingresa coordenadas WGS 84 y un enlace válido si informas una fuente'
            USING ERRCODE='22023', CONSTRAINT='inversion_ubicacion_formato';
    END IF;
    BEGIN
        punto := punto_consulta((p_datos->>'longitud')::float8,(p_datos->>'latitud')::float8);
    EXCEPTION WHEN data_exception THEN
        RAISE EXCEPTION 'Las coordenadas están fuera del rango WGS 84'
            USING ERRCODE='22023', CONSTRAINT='inversion_ubicacion_formato';
    END;
    RETURN jsonb_build_object('coordinates',jsonb_build_array(ST_X(punto),ST_Y(punto)))
        || CASE WHEN p_datos ? 'fuente' THEN jsonb_build_object('fuente',fuente) ELSE '{}'::jsonb END;
END
$$;

-- Marca el retiro explícito sin reinterpretar los null de solicitudes previas.
ALTER TABLE sigat.solicitudes_inversion ADD COLUMN retiro_ubicacion boolean NOT NULL DEFAULT false;

CREATE TYPE sigat.vinculacion_de_inversion AS (
    cambia boolean,
    punto public.geometry,
    fuente_id bigint,
    enlace text
);

-- SQL NULL conserva el punto anterior. JSON null solicita su retiro.
-- La comparación usa la geometría almacenada, sin el redondeo de las vistas.
CREATE FUNCTION sigat.resolver_vinculacion_de_inversion(p_tipo text,p_id bigint,p_comuna_anterior text,
    p_comuna_destino text,p_ubicacion jsonb)
RETURNS sigat.vinculacion_de_inversion LANGUAGE plpgsql
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    anterior geometry;
    fuente_anterior bigint;
    enlace_anterior text;
    resultado vinculacion_de_inversion;
    mismo_punto boolean;
BEGIN
    IF p_id IS NOT NULL AND p_ubicacion IS NULL AND p_comuna_anterior=p_comuna_destino THEN
        RETURN (false,NULL,NULL,NULL)::vinculacion_de_inversion;
    END IF;
    IF p_id IS NOT NULL THEN
        IF p_tipo='recursos' THEN
            SELECT r.ubicacion_geom,r.ubicacion_fuente_id,f.url
            INTO anterior,fuente_anterior,enlace_anterior
            FROM recursos r LEFT JOIN fuentes f ON f.id=r.ubicacion_fuente_id WHERE r.id=p_id;
        ELSE
            SELECT p.ubicacion_geom,p.ubicacion_fuente_id,f.url
            INTO anterior,fuente_anterior,enlace_anterior
            FROM proyectos p LEFT JOIN fuentes f ON f.id=p.ubicacion_fuente_id WHERE p.id=p_id;
        END IF;
    END IF;
    IF p_ubicacion='null'::jsonb THEN
        RETURN (anterior IS NOT NULL,NULL,NULL,NULL)::vinculacion_de_inversion;
    END IF;
    IF p_ubicacion IS NULL THEN
        resultado.punto := anterior;
    ELSE
        resultado.punto := punto_consulta((p_ubicacion->'coordinates'->>0)::float8,
            (p_ubicacion->'coordinates'->>1)::float8);
    END IF;
    IF resultado.punto IS NULL THEN
        RETURN (false,NULL,NULL,NULL)::vinculacion_de_inversion;
    END IF;

    mismo_punto := resultado.punto IS NOT DISTINCT FROM anterior;
    resultado.enlace := CASE WHEN p_ubicacion ? 'fuente' THEN p_ubicacion->>'fuente'
                             WHEN mismo_punto THEN enlace_anterior END;
    IF mismo_punto AND resultado.enlace IS NOT DISTINCT FROM enlace_anterior THEN
        resultado.fuente_id := fuente_anterior;
    END IF;
    resultado.cambia := NOT mismo_punto OR resultado.enlace IS DISTINCT FROM enlace_anterior
        OR p_comuna_anterior IS DISTINCT FROM p_comuna_destino;
    IF resultado.cambia THEN
        PERFORM validar_punto_de_inversion(p_comuna_destino,resultado.punto);
    END IF;
    RETURN resultado;
END
$$;

CREATE OR REPLACE FUNCTION sigat.preparar_inversion()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    cambia_area boolean := true;
    cambia_subarea boolean := true;
    cambia_zona boolean := true;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        NEW.version := OLD.version + 1;
        NEW.actualizado_en := greatest(clock_timestamp(), OLD.actualizado_en);
        cambia_area := NEW.area_id IS DISTINCT FROM OLD.area_id;
        cambia_subarea := cambia_area OR NEW.subarea_slug IS DISTINCT FROM OLD.subarea_slug;
        IF NEW.comuna_cut IS DISTINCT FROM OLD.comuna_cut THEN
            NEW.ubicacion_verificada_en := NULL;
        END IF;
        IF TG_TABLE_NAME = 'recursos' THEN
            cambia_zona := NEW.zona_id IS DISTINCT FROM OLD.zona_id;
        END IF;
    END IF;
    PERFORM validar_catalogo_inversion(TG_TABLE_NAME,NEW.comuna_cut,NEW.area_id,NEW.subarea_slug,
        CASE WHEN TG_TABLE_NAME='recursos' THEN (to_jsonb(NEW)->>'zona_id')::bigint END,
        cambia_area,cambia_subarea,cambia_zona);
    IF NEW.ubicacion_verificada_en IS NOT NULL AND NOT EXISTS (
        SELECT FROM fuentes f WHERE f.id = NEW.ubicacion_fuente_id AND f.url IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Una ubicación verificada requiere una fuente pública' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE FUNCTION sigat.guardar_inversion_con_ubicacion(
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
       OR (p_tipo = 'recursos' AND (p_zona IS NULL OR p_estado IS NOT NULL OR p_fechas IS NOT NULL))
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

CREATE OR REPLACE FUNCTION sigat_api.guardar_inversion(
    p_jti uuid, p_tipo text, p_id bigint, p_version bigint, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_correlacion uuid, p_fechas jsonb
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,sigat,pg_temp AS $$
    SELECT sigat.guardar_inversion_con_ubicacion(p_jti,p_tipo,p_id,p_version,p_nombre,p_descripcion,
        p_comuna,p_area,p_subarea,p_anio,p_prioridad,p_clp,p_zona,p_estado,p_correlacion,p_fechas,NULL::sigat.vinculacion_de_inversion)
$$;

CREATE FUNCTION sigat_api.alta_inversion(
    p_jti uuid, p_clave uuid, p_tipo text, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_fechas jsonb, p_ubicacion jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    cuenta usuarios;
    solicitud jsonb;
    anterior altas_inversion;
    registro jsonb;
    vinculacion vinculacion_de_inversion;
BEGIN
    cuenta := autorizar_actor(p_jti, NULL);
    PERFORM validar_alcance(cuenta, p_comuna::cut_comuna);
    solicitud := jsonb_build_object(
        'tipo',p_tipo,'nombre',p_nombre,'descripcion',p_descripcion,'comuna',p_comuna,
        'area',p_area,'subarea',p_subarea,'anio',p_anio,'prioridad',p_prioridad,
        'clp',p_clp,'zona',p_zona,'estado',p_estado,'fechas',p_fechas
    );
    IF p_ubicacion IS NOT NULL THEN
        solicitud := solicitud || jsonb_build_object('ubicacion',p_ubicacion);
    END IF;

    -- La clave única serializa los reintentos. El alta y su respuesta se confirman juntas.
    INSERT INTO altas_inversion(actor_id,clave,datos) VALUES (cuenta.id,p_clave,solicitud)
    ON CONFLICT (actor_id,clave) DO NOTHING;
    SELECT * INTO STRICT anterior FROM altas_inversion
        WHERE actor_id=cuenta.id AND clave=p_clave FOR UPDATE;
    IF anterior.datos IS DISTINCT FROM solicitud THEN
        RAISE EXCEPTION 'La clave ya se utilizó para otra alta' USING ERRCODE='SG410';
    END IF;
    IF anterior.resultado IS NOT NULL THEN
        RETURN anterior.resultado;
    END IF;

    vinculacion := resolver_vinculacion_de_inversion(p_tipo,NULL,NULL,p_comuna,
        CASE WHEN p_ubicacion IS NOT NULL THEN normalizar_ubicacion_de_inversion(p_ubicacion) END);
    registro := sigat.guardar_inversion_con_ubicacion(p_jti,p_tipo,NULL,NULL,p_nombre,p_descripcion,p_comuna,
        p_area,p_subarea,p_anio,p_prioridad,p_clp,p_zona,p_estado,gen_random_uuid(),p_fechas,vinculacion);
    UPDATE altas_inversion SET resultado=registro WHERE actor_id=cuenta.id AND clave=p_clave;
    RETURN registro;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.alta_inversion(
    p_jti uuid, p_clave uuid, p_tipo text, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_fechas jsonb
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,sigat,pg_temp AS $$
    SELECT sigat_api.alta_inversion(p_jti,p_clave,p_tipo,p_nombre,p_descripcion,p_comuna,p_area,p_subarea,
        p_anio,p_prioridad,p_clp,p_zona,p_estado,p_fechas,NULL::jsonb)
$$;

CREATE OR REPLACE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb,p_correccion text,p_revision_origen bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    anterior jsonb;
    propuesta jsonb;
    diferencia jsonb;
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
            WHERE key=ANY(ARRAY['nombre','descripcion','comunaId','categoria_id','subareaId','anio','prioridad']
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
                WHEN vinculacion.cambia OR diferencia ?| ARRAY['estado','categoria_id','subareaId','prioridad','fechaInicio','fechaTermino'] THEN 'Media'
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
                'fechaInicio',propuesta->'fechaInicio','fechaTermino',propuesta->'fechaTermino') END,
            vinculacion);
    END IF;
    IF p_aprobada THEN
        UPDATE solicitudes_inversion SET aplicado=sigat.inversion_para_solicitud(clase,registro) WHERE id=p_id;
    END IF;
END
$$;

REVOKE ALL ON FUNCTION sigat.validar_punto_de_inversion(text,public.geometry),
    sigat.normalizar_ubicacion_de_inversion(jsonb),sigat.resolver_vinculacion_de_inversion(text,bigint,text,text,jsonb),
    sigat.guardar_inversion_con_ubicacion(uuid,text,bigint,bigint,text,text,text,bigint,text,smallint,text,numeric,bigint,text,uuid,jsonb,sigat.vinculacion_de_inversion),
    sigat_api.alta_inversion(uuid,uuid,text,text,text,text,bigint,text,smallint,text,numeric,bigint,text,jsonb,jsonb)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.alta_inversion(uuid,uuid,text,text,text,text,bigint,text,smallint,text,numeric,bigint,text,jsonb,jsonb)
TO sigat_app;
