ALTER TABLE sigat.proyectos
    ADD COLUMN fecha_inicio date,
    ADD COLUMN fecha_termino date,
    ADD CONSTRAINT proyecto_orden_fechas CHECK (fecha_termino >= fecha_inicio),
    ADD CONSTRAINT proyecto_formato_fechas CHECK (
        (fecha_inicio IS NULL OR fecha_inicio BETWEEN DATE '0001-01-01' AND DATE '9999-12-31')
        AND (fecha_termino IS NULL OR fecha_termino BETWEEN DATE '0001-01-01' AND DATE '9999-12-31')
    );

CREATE OR REPLACE VIEW sigat_api.recursos AS
SELECT r.id, r.nombre, r.descripcion, r.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       r.area_id AS categoria_id, r.subarea_slug AS "subareaId", r.zona_id, r.anio, r.prioridad,
       r.monto_asignado, r.estado, r.version,
       CASE WHEN r.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(r.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion, r.creado_en AS "creadoEn"
FROM sigat.recursos r JOIN sigat.comunas c ON c.cut = r.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = r.ubicacion_fuente_id;

CREATE OR REPLACE VIEW sigat_api.proyectos AS
SELECT p.id, p.nombre, p.descripcion, p.comuna_cut AS "comunaId", c.nombre AS "comunaNombre",
       p.area_id AS categoria_id, p.subarea_slug AS "subareaId", p.anio, p.prioridad,
       p.presupuesto, p.estado, p.version,
       CASE WHEN p.ubicacion_verificada_en IS NOT NULL THEN public.ST_AsGeoJSON(p.ubicacion_geom)::jsonb
           || jsonb_build_object('verificada',true,'fuente',f.url) END AS ubicacion, p.creado_en AS "creadoEn",
       p.fecha_inicio AS "fechaInicio", p.fecha_termino AS "fechaTermino"
FROM sigat.proyectos p JOIN sigat.comunas c ON c.cut = p.comuna_cut
LEFT JOIN sigat.fuentes f ON f.id = p.ubicacion_fuente_id;

CREATE FUNCTION sigat_api.guardar_inversion(
    p_jti uuid, p_tipo text, p_id bigint, p_version bigint, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_correlacion uuid, p_fechas jsonb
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
                                   prioridad,presupuesto,estado,creado_por,actualizado_por,fecha_inicio,fecha_termino)
            VALUES (p_nombre,p_descripcion,p_comuna,p_area,p_subarea,p_anio,p_prioridad,
                    p_clp::bigint,p_estado,actor.id,actor.id,
                    (p_fechas->>'fechaInicio')::date,(p_fechas->>'fechaTermino')::date)
            RETURNING id INTO registro_id;
        ELSE
            UPDATE proyectos SET nombre=p_nombre, descripcion=p_descripcion, comuna_cut=p_comuna,
                area_id=p_area, subarea_slug=p_subarea, anio=p_anio, prioridad=p_prioridad,
                presupuesto=p_clp::bigint, estado=p_estado, actualizado_por=actor.id,
                fecha_inicio=CASE WHEN p_fechas ? 'fechaInicio' THEN (p_fechas->>'fechaInicio')::date ELSE fecha_inicio END,
                fecha_termino=CASE WHEN p_fechas ? 'fechaTermino' THEN (p_fechas->>'fechaTermino')::date ELSE fecha_termino END
            WHERE id=p_id;
        END IF;
        SELECT to_jsonb(p) INTO respuesta FROM sigat_api.proyectos p WHERE p.id = registro_id;
    END IF;
    RETURN respuesta;
END
$$;

-- Conserva el contrato anterior y las fechas si el llamador omite el nuevo argumento.
CREATE OR REPLACE FUNCTION sigat_api.guardar_inversion(
    p_jti uuid, p_tipo text, p_id bigint, p_version bigint, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_correlacion uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
    SELECT sigat_api.guardar_inversion(p_jti,p_tipo,p_id,p_version,p_nombre,p_descripcion,p_comuna,
        p_area,p_subarea,p_anio,p_prioridad,p_clp,p_zona,p_estado,p_correlacion,NULL::jsonb)
$$;

REVOKE ALL ON FUNCTION sigat_api.guardar_inversion(uuid,text,bigint,bigint,text,text,text,bigint,text,smallint,text,numeric,bigint,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.guardar_inversion(uuid,text,bigint,bigint,text,text,text,bigint,text,smallint,text,numeric,bigint,text,uuid,jsonb) TO sigat_app;

-- Las instantáneas previas a V011 siguen siendo comparables cuando el proyecto no tiene fechas.
CREATE OR REPLACE FUNCTION sigat.inversion_para_solicitud(p_tipo text,p_id bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE resultado jsonb;
BEGIN
    IF p_tipo='recursos' THEN
        PERFORM FROM recursos WHERE id=p_id FOR UPDATE;
        SELECT to_jsonb(v) - ARRAY['comunaNombre','creadoEn'] || jsonb_build_object('ubicacion',
            CASE WHEN r.ubicacion_geom IS NOT NULL THEN ST_AsGeoJSON(r.ubicacion_geom)::jsonb ||
                jsonb_build_object('verificada',r.ubicacion_verificada_en IS NOT NULL,'fuente',f.url) END)
        INTO resultado FROM sigat_api.recursos v JOIN recursos r USING(id)
            LEFT JOIN fuentes f ON f.id=r.ubicacion_fuente_id WHERE v.id=p_id;
    ELSIF p_tipo='proyectos' THEN
        PERFORM FROM proyectos WHERE id=p_id FOR UPDATE;
        SELECT to_jsonb(v) - ARRAY['comunaNombre','creadoEn','fechaInicio','fechaTermino']
            || jsonb_strip_nulls(jsonb_build_object('fechaInicio',r.fecha_inicio,'fechaTermino',r.fecha_termino))
            || jsonb_build_object('ubicacion',
            CASE WHEN r.ubicacion_geom IS NOT NULL THEN ST_AsGeoJSON(r.ubicacion_geom)::jsonb ||
                jsonb_build_object('verificada',r.ubicacion_verificada_en IS NOT NULL,'fuente',f.url) END)
        INTO resultado FROM sigat_api.proyectos v JOIN proyectos r USING(id)
            LEFT JOIN fuentes f ON f.id=r.ubicacion_fuente_id WHERE v.id=p_id;
    END IF;
    IF resultado IS NULL THEN RAISE EXCEPTION 'Registro no encontrado' USING ERRCODE='P0002'; END IF;
    RETURN resultado;
END
$$;

-- Las propuestas y el guardado validan el mismo catálogo. Los cambios de disponibilidad
-- realizados después de la solicitud se vuelven a comprobar al aplicar la resolución.
CREATE FUNCTION sigat.validar_catalogo_inversion(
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
    IF p_tipo = 'recursos' THEN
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

REVOKE EXECUTE ON FUNCTION sigat.validar_catalogo_inversion(text,sigat.cut_comuna,bigint,text,bigint,boolean,boolean,boolean) FROM PUBLIC;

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
            NEW.ubicacion_geom := NULL;
            NEW.ubicacion_fuente_id := NULL;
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

CREATE OR REPLACE FUNCTION sigat_api.crear_solicitud_inversion(p_jti uuid,p_kind text,p_id bigint,p_tipo text,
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
    INSERT INTO solicitudes_inversion(recurso_id,proyecto_id,cancelacion_id,tipo,version_original,original,
        propuesta,solicitante,justificacion,prioridad,prioridad_sugerida,correlacion)
    VALUES (CASE WHEN p_kind='recursos' THEN p_id END,CASE WHEN p_kind='proyectos' THEN p_id END,
        legado,p_tipo,p_version,anterior,propuesta,cuenta.id,btrim(p_justificacion),prioridad,prioridad,correlacion_solicitud)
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
