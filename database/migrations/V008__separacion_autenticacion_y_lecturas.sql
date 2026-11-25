ALTER TABLE sigat.usuarios ADD COLUMN revision_credencial uuid NOT NULL DEFAULT gen_random_uuid();

CREATE OR REPLACE FUNCTION sigat.revocar_por_cambio_de_cuenta()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.estado IS DISTINCT FROM OLD.estado THEN
        NEW.revision_credencial := gen_random_uuid();
        IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.estado <> 'Activa' THEN
            UPDATE sesiones SET revocada_en = greatest(clock_timestamp(), emitida_en)
            WHERE usuario_id = NEW.id AND revocada_en IS NULL AND expira_en > clock_timestamp();
        END IF;
    ELSE
        NEW.revision_credencial := OLD.revision_credencial;
    END IF;
    NEW.actualizado_en := greatest(clock_timestamp(), OLD.actualizado_en);
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION sigat.auditar()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE
    actor uuid := nullif(current_setting('sigat.actor', true), '')::uuid;
    rol text;
    comuna sigat.cut_comuna;
    antes jsonb;
    despues jsonb := to_jsonb(NEW) - ARRAY['password_hash','revision_credencial'];
    clave jsonb := '[]'::jsonb;
    campo text;
BEGIN
    IF actor IS NOT NULL THEN
        SELECT u.rol_codigo, u.comuna_cut INTO STRICT rol, comuna FROM usuarios u WHERE u.id = actor;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        antes := to_jsonb(OLD) - ARRAY['password_hash','revision_credencial'];
    END IF;
    FOREACH campo IN ARRAY TG_ARGV LOOP
        clave := clave || jsonb_build_array(despues -> campo);
    END LOOP;
    INSERT INTO eventos_auditoria (
        actor_usuario_id, actor_rol, actor_comuna_cut, actor_sistema, entidad, entidad_clave,
        accion, antes, despues, correlacion_id
    ) VALUES (
        actor, rol, comuna, CASE WHEN actor IS NULL THEN session_user END, TG_TABLE_NAME, clave::text,
        CASE WHEN TG_OP = 'INSERT' THEN 'alta' ELSE 'cambio' END, antes, despues,
        nullif(current_setting('sigat.correlacion', true), '')::uuid
    );
    RETURN NULL;
END
$$;

DROP FUNCTION sigat_api.crear_sesion(uuid,text,integer);
DROP FUNCTION sigat_api.identidad_login(text);

CREATE FUNCTION sigat_api.identidad_login(p_email text)
RETURNS TABLE (id uuid, name text, email text, role text, "comunaId" text, "comunaNombre" text,
               estado text, "passwordHash" text, "revisionCredencial" uuid)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
    SELECT u.id, u.nombre::text, u.email::text, u.rol_codigo, u.comuna_cut::text, c.nombre::text,
           u.estado, u.password_hash::text, u.revision_credencial
    FROM usuarios u LEFT JOIN comunas c ON c.cut = u.comuna_cut
    WHERE u.email=p_email AND u.estado='Activa';
$$;

CREATE FUNCTION sigat_api.crear_sesion(p_usuario uuid, p_revision uuid, p_ttl integer)
RETURNS TABLE (jti uuid, iat bigint, exp bigint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE emitida bigint;
BEGIN
    IF p_ttl IS NULL OR p_ttl NOT BETWEEN 60 AND 86400 THEN
        RAISE EXCEPTION 'Duración de sesión inválida' USING ERRCODE='22023';
    END IF;
    PERFORM FROM usuarios u WHERE u.id=p_usuario AND u.estado='Activa'
        AND u.revision_credencial=p_revision FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Identidad no disponible' USING ERRCODE='28000';
    END IF;
    emitida := floor(extract(epoch FROM clock_timestamp()));
    RETURN QUERY INSERT INTO sesiones AS s (usuario_id,emitida_en,expira_en)
        VALUES (p_usuario,to_timestamp(emitida),to_timestamp(emitida+p_ttl))
        RETURNING s.id,emitida,emitida+p_ttl;
END
$$;

GRANT USAGE ON SCHEMA sigat_api TO sigat_auth;
GRANT EXECUTE ON FUNCTION sigat_api.identidad_login(text), sigat_api.crear_sesion(uuid,uuid,integer) TO sigat_auth;

CREATE FUNCTION sigat.actor_lectura(p_jti uuid,p_admin boolean DEFAULT false)
RETURNS sigat_api.usuarios LANGUAGE plpgsql STABLE SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE cuenta sigat_api.usuarios;
BEGIN
    SELECT u.* INTO cuenta
    FROM sesiones s JOIN sigat_api.usuarios u ON u.id=s.usuario_id
    WHERE s.id=p_jti AND s.revocada_en IS NULL AND s.expira_en>statement_timestamp() AND u.estado='Activa';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sesión inválida' USING ERRCODE='28000';
    END IF;
    IF cuenta.role <> 'administrador' AND (p_admin OR cuenta.role <> 'funcionario') THEN
        RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE='42501';
    END IF;
    RETURN cuenta;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.listar_cancelaciones(
    p_jti uuid,p_comuna text DEFAULT NULL,p_estado text DEFAULT NULL
)
RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE actor sigat_api.usuarios;
BEGIN
    actor := actor_lectura(p_jti);
    IF p_comuna IS NOT NULL AND p_comuna !~ '^[0-9]{5}$' THEN
        RAISE EXCEPTION 'CUT comunal inválido' USING ERRCODE='22023';
    END IF;
    IF p_comuna IS NOT NULL AND actor.role='funcionario' AND actor."comunaId" IS DISTINCT FROM p_comuna THEN
        RAISE EXCEPTION 'La comuna está fuera del alcance municipal' USING ERRCODE='42501';
    END IF;
    RETURN QUERY SELECT jsonb_build_object(
        'id',s.id,'recursoId',r.id,'comunaId',r.comuna_cut,'justificacion',s.justificacion,
        'solicitanteId',s.solicitante_id,'solicitante',u.nombre,'solicitadaEn',s.solicitada_en,
        'estado',s.estado,'revisor',v.nombre,'revisorId',s.revisor_id,
        'resolucion',s.resolucion,'revisadaEn',s.revisada_en)
    FROM cancelaciones s JOIN recursos r ON r.id=s.recurso_id
    JOIN usuarios u ON u.id=s.solicitante_id LEFT JOIN usuarios v ON v.id=s.revisor_id
    WHERE (p_comuna IS NULL OR r.comuna_cut=p_comuna)
      AND (actor.role='administrador' OR r.comuna_cut=actor."comunaId")
      AND (p_estado IS NULL OR s.estado=p_estado)
    ORDER BY s.solicitada_en DESC,s.id DESC;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.listar_usuarios(p_jti uuid)
RETURNS SETOF sigat_api.usuarios LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    PERFORM actor_lectura(p_jti,true);
    RETURN QUERY SELECT * FROM sigat_api.usuarios;
END
$$;
