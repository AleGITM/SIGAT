CREATE TABLE sigat.solicitudes_cuenta (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre sigat.nombre NOT NULL CHECK (length(nombre) <= 100),
    email varchar(254) NOT NULL CHECK (
        email = lower(email) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ),
    password_hash varchar(255) CHECK (
        password_hash ~ '^\$2[ab]\$12\$[./A-Za-z0-9]{53}$'
    ),
    estado text NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente','Aprobada','Rechazada')),
    creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    resuelta_en timestamptz,
    revisor_id uuid REFERENCES sigat.usuarios(id) ON DELETE RESTRICT,
    usuario_id uuid UNIQUE REFERENCES sigat.usuarios(id) ON DELETE RESTRICT,
    CHECK ((estado = 'Pendiente' AND password_hash IS NOT NULL AND resuelta_en IS NULL AND revisor_id IS NULL)
        OR (estado <> 'Pendiente' AND password_hash IS NULL AND resuelta_en IS NOT NULL AND revisor_id IS NOT NULL)),
    CHECK ((estado = 'Aprobada') = (usuario_id IS NOT NULL))
);
CREATE UNIQUE INDEX solicitud_cuenta_pendiente ON sigat.solicitudes_cuenta(email) WHERE estado = 'Pendiente';
CREATE INDEX bandeja_solicitudes_cuenta ON sigat.solicitudes_cuenta(creada_en,id) WHERE estado = 'Pendiente';

CREATE FUNCTION sigat_api.solicitar_cuenta(p_nombre text,p_email text,p_hash text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,sigat,pg_temp AS $$
    INSERT INTO solicitudes_cuenta(nombre,email,password_hash)
    SELECT btrim(p_nombre),lower(btrim(p_email)),p_hash
    WHERE NOT EXISTS (SELECT FROM usuarios WHERE email = lower(btrim(p_email)))
    ON CONFLICT (email) WHERE estado = 'Pendiente' DO NOTHING
$$;

CREATE FUNCTION sigat_api.listar_solicitudes_cuenta(p_jti uuid)
RETURNS TABLE(id uuid,nombre text,email text,"creadaEn" timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,sigat,pg_temp AS $$
BEGIN
    PERFORM sigat.actor_lectura(p_jti,true);
    RETURN QUERY SELECT s.id,s.nombre::text,s.email::text,s.creada_en
        FROM solicitudes_cuenta s WHERE s.estado = 'Pendiente' ORDER BY s.creada_en,s.id;
END
$$;

CREATE FUNCTION sigat_api.resolver_solicitud_cuenta(p_jti uuid,p_id uuid,p_aprobada boolean,p_rol text,p_comuna text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,sigat,pg_temp AS $$
DECLARE
    actor usuarios;
    solicitud solicitudes_cuenta;
    nueva_cuenta uuid;
BEGIN
    actor := sigat.autorizar_actor(p_jti,p_id,true);
    IF p_aprobada IS NULL OR
        (p_aprobada AND (p_rol IS NULL OR NOT EXISTS (SELECT FROM roles WHERE codigo = p_rol)
            OR (p_rol = 'funcionario') IS DISTINCT FROM (p_comuna IS NOT NULL))) OR
        (NOT p_aprobada AND (p_rol IS NOT NULL OR p_comuna IS NOT NULL)) THEN
        RAISE EXCEPTION 'Selecciona un rol y, para un funcionario, su comuna' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO solicitud FROM solicitudes_cuenta WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud de cuenta no encontrada' USING ERRCODE = 'P0002'; END IF;
    IF solicitud.estado <> 'Pendiente' THEN
        IF p_aprobada = (solicitud.estado = 'Aprobada') AND (NOT p_aprobada OR EXISTS (
            SELECT FROM usuarios WHERE id = solicitud.usuario_id AND rol_codigo = p_rol
                AND comuna_cut::text IS NOT DISTINCT FROM p_comuna
        )) THEN RETURN; END IF;
        RAISE EXCEPTION 'La solicitud de cuenta ya fue resuelta' USING ERRCODE = 'SG409';
    END IF;

    IF p_aprobada THEN
        INSERT INTO usuarios(nombre,email,password_hash,rol_codigo,comuna_cut)
        VALUES (solicitud.nombre,solicitud.email,solicitud.password_hash,p_rol,p_comuna)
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

REVOKE ALL ON FUNCTION sigat_api.solicitar_cuenta(text,text,text),
    sigat_api.listar_solicitudes_cuenta(uuid), sigat_api.resolver_solicitud_cuenta(uuid,uuid,boolean,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.solicitar_cuenta(text,text,text),
    sigat_api.listar_solicitudes_cuenta(uuid), sigat_api.resolver_solicitud_cuenta(uuid,uuid,boolean,text,text) TO sigat_app;
