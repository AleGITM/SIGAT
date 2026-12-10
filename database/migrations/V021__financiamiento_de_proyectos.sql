ALTER TABLE sigat.recursos ADD CONSTRAINT recursos_contexto_financiero UNIQUE (id,comuna_cut,area_id,anio);
ALTER TABLE sigat.proyectos ADD CONSTRAINT proyectos_contexto_financiero UNIQUE (id,comuna_cut,area_id,anio);

CREATE TABLE sigat.proyecto_recursos (
    recurso_id bigint PRIMARY KEY,
    proyecto_id bigint NOT NULL,
    comuna_cut sigat.cut_comuna NOT NULL,
    area_id bigint NOT NULL,
    anio sigat.anio NOT NULL,
    creado_por uuid NOT NULL REFERENCES sigat.usuarios(id),
    creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT financiamiento_contexto_recurso FOREIGN KEY (recurso_id,comuna_cut,area_id,anio)
        REFERENCES sigat.recursos(id,comuna_cut,area_id,anio),
    CONSTRAINT financiamiento_contexto_proyecto FOREIGN KEY (proyecto_id,comuna_cut,area_id,anio)
        REFERENCES sigat.proyectos(id,comuna_cut,area_id,anio)
);
CREATE INDEX financiamiento_por_proyecto ON sigat.proyecto_recursos(proyecto_id,recurso_id);
CREATE TRIGGER aud_proyecto_recursos AFTER INSERT ON sigat.proyecto_recursos
    FOR EACH ROW EXECUTE FUNCTION sigat.auditar('proyecto_id','recurso_id');

CREATE VIEW sigat_api.proyecto_recursos AS
SELECT proyecto_id AS "proyectoId", recurso_id AS "recursoId" FROM sigat.proyecto_recursos;
GRANT SELECT ON sigat_api.proyecto_recursos TO sigat_app;

CREATE FUNCTION sigat_api.guardar_financiamiento(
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
            NULL,campos->>'estado',jsonb_build_object('fechaInicio',campos->'fechaInicio','fechaTermino',campos->'fechaTermino'),
            campos->'ubicacion');
        proyecto_id := (registro->>'id')::bigint;
        SELECT * INTO STRICT proyecto FROM proyectos WHERE id=proyecto_id;
        FOR nuevo IN SELECT value FROM jsonb_array_elements(p_alta->'nuevos') LOOP
            registro := sigat_api.alta_inversion(p_jti,gen_random_uuid(),'recursos',nuevo->>'nombre','',
                proyecto.comuna_cut::text,proyecto.area_id,proyecto.subarea_slug,proyecto.anio::smallint,
                proyecto.prioridad::text,(nuevo->>'monto_asignado')::numeric,NULL,NULL,NULL,NULL);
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
REVOKE ALL ON FUNCTION sigat_api.guardar_financiamiento(uuid,uuid,bigint,jsonb,bigint[],bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.guardar_financiamiento(uuid,uuid,bigint,jsonb,bigint[],bigint[]) TO sigat_app;
