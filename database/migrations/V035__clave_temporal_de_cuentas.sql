ALTER TABLE sigat.usuarios ADD COLUMN debe_cambiar_clave boolean NOT NULL DEFAULT false;

DO $$
DECLARE restriccion text;
BEGIN
    SELECT conname INTO STRICT restriccion FROM pg_constraint
    WHERE conrelid = 'sigat.solicitudes_cuenta'::regclass AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%password_hash IS NOT NULL%';
    EXECUTE format('ALTER TABLE sigat.solicitudes_cuenta DROP CONSTRAINT %I', restriccion);
END
$$;

ALTER TABLE sigat.solicitudes_cuenta ADD CONSTRAINT solicitud_cuenta_resolucion CHECK (
    (estado = 'Pendiente' AND resuelta_en IS NULL AND revisor_id IS NULL)
    OR (estado <> 'Pendiente' AND password_hash IS NULL AND resuelta_en IS NOT NULL AND revisor_id IS NOT NULL)
);

CREATE FUNCTION sigat_api.resolver_solicitud_cuenta(p_jti uuid,p_id uuid,p_aprobada boolean,p_rol text,p_comuna text,p_clave_temporal text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,sigat,pg_temp AS $$
DECLARE
    actor usuarios;
    solicitud solicitudes_cuenta;
    nueva_cuenta uuid;
BEGIN
    actor := sigat.autorizar_actor(p_jti,p_id,true);
    IF p_aprobada IS NULL OR
        (p_aprobada AND (p_rol IS NULL OR NOT EXISTS (SELECT FROM roles WHERE codigo = p_rol)
            OR (p_rol = 'funcionario') IS DISTINCT FROM (p_comuna IS NOT NULL)
            OR p_clave_temporal IS NULL OR p_clave_temporal !~ '^\$2[ab]\$12\$[./A-Za-z0-9]{53}$')) OR
        (NOT p_aprobada AND (p_rol IS NOT NULL OR p_comuna IS NOT NULL OR p_clave_temporal IS NOT NULL)) THEN
        RAISE EXCEPTION 'Selecciona un rol y, para un funcionario, su comuna' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO solicitud FROM solicitudes_cuenta WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud de cuenta no encontrada' USING ERRCODE = 'P0002'; END IF;
    IF solicitud.estado <> 'Pendiente' THEN
        IF NOT p_aprobada AND solicitud.estado = 'Rechazada' THEN RETURN; END IF;
        IF p_aprobada AND solicitud.estado = 'Aprobada' THEN
            UPDATE usuarios SET password_hash = p_clave_temporal
            WHERE id = solicitud.usuario_id AND rol_codigo = p_rol
                AND comuna_cut::text IS NOT DISTINCT FROM p_comuna AND debe_cambiar_clave;
            IF FOUND THEN RETURN; END IF;
        END IF;
        RAISE EXCEPTION 'La solicitud de cuenta ya fue resuelta' USING ERRCODE = 'SG409';
    END IF;

    IF p_aprobada THEN
        INSERT INTO usuarios(nombre,email,password_hash,rol_codigo,comuna_cut,debe_cambiar_clave)
        VALUES (solicitud.nombre,solicitud.email,p_clave_temporal,p_rol,p_comuna,true)
        ON CONFLICT (email) DO NOTHING RETURNING id INTO nueva_cuenta;
        IF nueva_cuenta IS NULL THEN
            RAISE EXCEPTION 'Ya existe una cuenta con ese correo' USING ERRCODE = '23505';
        END IF;
    END IF;

    UPDATE solicitudes_cuenta
    SET estado = CASE WHEN p_aprobada THEN 'Aprobada' ELSE 'Rechazada' END,
        resuelta_en = clock_timestamp(), revisor_id = actor.id, usuario_id = nueva_cuenta, password_hash = NULL
    WHERE id = p_id;
END
$$;

CREATE FUNCTION sigat_api.debe_cambiar_clave(p_usuario uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = pg_catalog,sigat,pg_temp AS $$
    SELECT coalesce((SELECT debe_cambiar_clave FROM usuarios WHERE id = p_usuario AND estado = 'Activa'), false)
$$;

CREATE FUNCTION sigat_api.cambiar_clave(p_jti uuid,p_usuario uuid,p_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,sigat,pg_temp AS $$
BEGIN
    IF p_hash IS NULL OR p_hash !~ '^\$2[ab]\$12\$[./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'Contraseña inválida' USING ERRCODE = '22023';
    END IF;
    PERFORM FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.id = p_jti AND s.usuario_id = p_usuario AND u.estado = 'Activa'
        AND s.revocada_en IS NULL AND s.expira_en > clock_timestamp()
    FOR SHARE OF s;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sesión inválida' USING ERRCODE = '28000'; END IF;
    PERFORM set_config('sigat.actor', p_usuario::text, true);
    UPDATE usuarios SET password_hash = p_hash, debe_cambiar_clave = false WHERE id = p_usuario;
END
$$;

REVOKE ALL ON FUNCTION sigat_api.resolver_solicitud_cuenta(uuid,uuid,boolean,text,text,text),
    sigat_api.debe_cambiar_clave(uuid), sigat_api.cambiar_clave(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.resolver_solicitud_cuenta(uuid,uuid,boolean,text,text,text),
    sigat_api.debe_cambiar_clave(uuid), sigat_api.cambiar_clave(uuid,uuid,text) TO sigat_app;
GRANT EXECUTE ON FUNCTION sigat_api.debe_cambiar_clave(uuid) TO sigat_auth;
