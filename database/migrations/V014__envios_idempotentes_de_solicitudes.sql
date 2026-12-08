CREATE TABLE sigat.envios_solicitud (
    actor_id uuid NOT NULL REFERENCES sigat.usuarios(id),
    clave uuid NOT NULL,
    huella bytea NOT NULL,
    solicitud_id bigint REFERENCES sigat.solicitudes_inversion(id),
    PRIMARY KEY (actor_id,clave)
);

CREATE FUNCTION sigat_api.enviar_solicitud_inversion(p_jti uuid,p_clave uuid,p_kind text,p_id bigint,p_tipo text,
    p_version bigint,p_justificacion text,p_campos jsonb,p_correccion text,p_revision_origen bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE
    cuenta sigat.usuarios;
    huella_envio bytea;
    envio sigat.envios_solicitud;
    solicitud sigat.solicitudes_inversion;
BEGIN
    cuenta := sigat.autorizar_actor(p_jti,NULL,false,p_tipo IS NOT DISTINCT FROM 'revision');
    huella_envio := sha256(convert_to(jsonb_build_array(p_kind,p_id,p_tipo,p_version,btrim(p_justificacion),
        p_campos,btrim(p_correccion),p_revision_origen)::text,'UTF8'));

    -- La confirmación y la solicitud se guardan juntas. La clave serializa los reintentos concurrentes.
    INSERT INTO envios_solicitud(actor_id,clave,huella) VALUES (cuenta.id,p_clave,huella_envio)
    ON CONFLICT (actor_id,clave) DO NOTHING;
    SELECT * INTO STRICT envio FROM envios_solicitud WHERE actor_id=cuenta.id AND clave=p_clave FOR UPDATE;
    IF envio.huella IS DISTINCT FROM huella_envio THEN
        RAISE EXCEPTION 'La clave ya se utilizó para otra solicitud' USING ERRCODE='SG410';
    END IF;
    IF envio.solicitud_id IS NOT NULL THEN
        SELECT * INTO STRICT solicitud FROM solicitudes_inversion WHERE id=envio.solicitud_id;
        PERFORM sigat.validar_alcance(cuenta,(solicitud.original->>'comunaId')::sigat.cut_comuna);
        PERFORM sigat.validar_alcance(cuenta,(solicitud.propuesta->>'comunaId')::sigat.cut_comuna);
        RETURN envio.solicitud_id;
    END IF;

    envio.solicitud_id := sigat_api.crear_solicitud_inversion(p_jti,p_kind,p_id,p_tipo,p_version,p_justificacion,
        p_campos,p_correccion,p_revision_origen);
    UPDATE envios_solicitud SET solicitud_id=envio.solicitud_id WHERE actor_id=cuenta.id AND clave=p_clave;
    RETURN envio.solicitud_id;
END
$$;

REVOKE ALL ON sigat.envios_solicitud FROM PUBLIC,sigat_app;
REVOKE EXECUTE ON FUNCTION sigat_api.enviar_solicitud_inversion(uuid,uuid,text,bigint,text,bigint,text,jsonb,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.enviar_solicitud_inversion(uuid,uuid,text,bigint,text,bigint,text,jsonb,text,bigint) TO sigat_app;
