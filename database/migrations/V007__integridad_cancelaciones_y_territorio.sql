CREATE FUNCTION sigat.comprobar_cancelaciones(p_previo bigint DEFAULT NULL, p_actual bigint DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE inconsistente bigint;
BEGIN
    -- Con un snapshot fijo, bloquear la fila detecta si el estado leído
    -- cambió desde que comenzó la transacción.
    IF current_setting('transaction_isolation') IN ('repeatable read','serializable') THEN
        PERFORM FROM recursos r
        WHERE (p_previo IS NULL AND p_actual IS NULL) OR r.id IN (p_previo,p_actual)
        ORDER BY r.id FOR SHARE;
    END IF;
    SELECT r.id INTO inconsistente
    FROM recursos r
    WHERE ((p_previo IS NULL AND p_actual IS NULL) OR r.id IN (p_previo,p_actual))
      AND (r.estado = 'Cancelado') IS DISTINCT FROM EXISTS (
          SELECT FROM cancelaciones c WHERE c.recurso_id=r.id AND c.estado='Aprobada'
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'El estado del recurso % requiere una resolución coherente', inconsistente
            USING ERRCODE='23514', CONSTRAINT='recurso_cancelacion_coherente';
    END IF;
END
$$;

SELECT sigat.comprobar_cancelaciones();

CREATE FUNCTION sigat.comprobar_cambio_cancelacion()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        PERFORM comprobar_cancelaciones();
    ELSIF TG_TABLE_NAME = 'recursos' THEN
        PERFORM comprobar_cancelaciones(NEW.id);
    ELSE
        PERFORM comprobar_cancelaciones(
            CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN OLD.recurso_id END,
            CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN NEW.recurso_id END
        );
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER recurso_cancelacion_alta
AFTER INSERT ON sigat.recursos DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (NEW.estado = 'Cancelado') EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE CONSTRAINT TRIGGER recurso_cancelacion_estado
AFTER UPDATE ON sigat.recursos DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado) EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE CONSTRAINT TRIGGER solicitud_cancelacion_insercion
AFTER INSERT ON sigat.cancelaciones DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (NEW.estado = 'Aprobada') EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE CONSTRAINT TRIGGER solicitud_cancelacion_actualizacion
AFTER UPDATE ON sigat.cancelaciones DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (OLD.estado = 'Aprobada' OR NEW.estado = 'Aprobada')
EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE CONSTRAINT TRIGGER solicitud_cancelacion_borrado
AFTER DELETE ON sigat.cancelaciones DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (OLD.estado = 'Aprobada') EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE TRIGGER solicitud_cancelacion_truncado
AFTER TRUNCATE ON sigat.cancelaciones
FOR EACH STATEMENT EXECUTE FUNCTION sigat.comprobar_cambio_cancelacion();

CREATE FUNCTION sigat.comprobar_zonas_geograficas(p_zona bigint DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sigat, public, pg_temp AS $$
DECLARE inconsistente bigint;
BEGIN
    SELECT z.id INTO inconsistente
    FROM zonas_referencia z
    WHERE z.tipo='geografica' AND (p_zona IS NULL OR z.id=p_zona)
      AND NOT EXISTS (
          SELECT FROM limites_comunales l JOIN fuentes f ON f.id=l.fuente_id
          WHERE l.comuna_cut=z.comuna_cut AND f.conjunto='dpa-ohiggins' AND f.vigente
            AND ST_CoveredBy(z.geom,l.geom)
      )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'La zona % excede el límite oficial vigente de su comuna o carece de límite', inconsistente
            USING ERRCODE='23514', CONSTRAINT='zona_cubierta_por_comuna';
    END IF;
END
$$;

SELECT sigat.comprobar_zonas_geograficas();

-- Las ediciones territoriales son administrativas y poco frecuentes. El mismo
-- bloqueo se adquiere antes de cambiar la zona o la revisión de su límite.
CREATE FUNCTION sigat.serializar_edicion_territorial()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
        RAISE EXCEPTION 'La edición territorial requiere READ COMMITTED'
            USING ERRCODE='0A000';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('sigat/zonas-y-limites',0));
    RETURN NULL;
END
$$;

CREATE TRIGGER zonas_serializar_edicion
BEFORE INSERT OR UPDATE OF geom ON sigat.zonas_referencia
FOR EACH STATEMENT EXECUTE FUNCTION sigat.serializar_edicion_territorial();

CREATE TRIGGER limites_serializar_edicion
BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON sigat.limites_comunales
FOR EACH STATEMENT EXECUTE FUNCTION sigat.serializar_edicion_territorial();

CREATE TRIGGER fuentes_serializar_edicion
BEFORE INSERT OR UPDATE OF conjunto,vigente ON sigat.fuentes
FOR EACH STATEMENT EXECUTE FUNCTION sigat.serializar_edicion_territorial();

CREATE FUNCTION sigat.comprobar_cambio_territorial()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
BEGIN
    IF TG_TABLE_NAME = 'zonas_referencia' THEN
        PERFORM comprobar_zonas_geograficas(NEW.id);
    ELSE
        PERFORM comprobar_zonas_geograficas();
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER zonas_comprobar_pertenencia
AFTER INSERT OR UPDATE ON sigat.zonas_referencia DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (NEW.tipo = 'geografica') EXECUTE FUNCTION sigat.comprobar_cambio_territorial();

CREATE CONSTRAINT TRIGGER limites_comprobar_zonas
AFTER INSERT OR UPDATE OR DELETE ON sigat.limites_comunales DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION sigat.comprobar_cambio_territorial();

CREATE TRIGGER limites_comprobar_truncado
AFTER TRUNCATE ON sigat.limites_comunales
FOR EACH STATEMENT EXECUTE FUNCTION sigat.comprobar_cambio_territorial();

CREATE CONSTRAINT TRIGGER fuentes_comprobar_dpa_alta
AFTER INSERT ON sigat.fuentes DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (NEW.conjunto='dpa-ohiggins' AND NEW.vigente)
EXECUTE FUNCTION sigat.comprobar_cambio_territorial();

CREATE CONSTRAINT TRIGGER fuentes_comprobar_dpa_cambio
AFTER UPDATE ON sigat.fuentes DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN ((OLD.conjunto,OLD.vigente) IS DISTINCT FROM (NEW.conjunto,NEW.vigente)
    AND ((OLD.conjunto='dpa-ohiggins' AND OLD.vigente) OR (NEW.conjunto='dpa-ohiggins' AND NEW.vigente)))
EXECUTE FUNCTION sigat.comprobar_cambio_territorial();

CREATE FUNCTION sigat.comprobar_referencias_historicas(p_esperadas text[])
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, sigat, pg_temp AS $$
DECLARE observadas text[];
BEGIN
    SELECT array_agg(e.comuna_cut::text ORDER BY e.comuna_cut) INTO observadas
    FROM edificios_municipales e JOIN fuentes f ON f.id=e.fuente_id
    WHERE f.conjunto='sedes-subdere' AND f.revision='1494058'
      AND e.estado='pendiente' AND e.geom_historica IS NOT NULL;
    IF p_esperadas IS NULL OR observadas IS DISTINCT FROM p_esperadas THEN
        RAISE EXCEPTION 'Las referencias históricas de sedes difieren del manifiesto'
            USING ERRCODE='23514', CONSTRAINT='sedes_historicas_manifiesto';
    END IF;
END
$$;

SELECT sigat.comprobar_referencias_historicas(ARRAY['06106','06115','06305']);
