CREATE TABLE sigat.altas_inversion (
    actor_id uuid NOT NULL REFERENCES sigat.usuarios(id) ON DELETE RESTRICT,
    clave uuid NOT NULL,
    datos jsonb NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
    resultado jsonb CHECK (jsonb_typeof(resultado) = 'object'),
    creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (actor_id, clave)
);

CREATE FUNCTION sigat_api.alta_inversion(
    p_jti uuid, p_clave uuid, p_tipo text, p_nombre text, p_descripcion text,
    p_comuna text, p_area bigint, p_subarea text, p_anio smallint, p_prioridad text,
    p_clp numeric, p_zona bigint, p_estado text, p_fechas jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    cuenta usuarios;
    solicitud jsonb;
    anterior altas_inversion;
    registro jsonb;
BEGIN
    cuenta := autorizar_actor(p_jti, NULL);
    PERFORM validar_alcance(cuenta, p_comuna::cut_comuna);
    solicitud := jsonb_build_object(
        'tipo',p_tipo,'nombre',p_nombre,'descripcion',p_descripcion,'comuna',p_comuna,
        'area',p_area,'subarea',p_subarea,'anio',p_anio,'prioridad',p_prioridad,
        'clp',p_clp,'zona',p_zona,'estado',p_estado,'fechas',p_fechas
    );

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

    registro := sigat_api.guardar_inversion(p_jti,p_tipo,NULL,NULL,p_nombre,p_descripcion,p_comuna,
        p_area,p_subarea,p_anio,p_prioridad,p_clp,p_zona,p_estado,gen_random_uuid(),p_fechas);
    UPDATE altas_inversion SET resultado=registro WHERE actor_id=cuenta.id AND clave=p_clave;
    RETURN registro;
END
$$;

REVOKE ALL ON sigat.altas_inversion FROM PUBLIC,sigat_app;
REVOKE EXECUTE ON FUNCTION sigat_api.alta_inversion(uuid,uuid,text,text,text,text,bigint,text,smallint,text,numeric,bigint,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.alta_inversion(uuid,uuid,text,text,text,text,bigint,text,smallint,text,numeric,bigint,text,jsonb) TO sigat_app;
