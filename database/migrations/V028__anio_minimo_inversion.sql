-- El dominio admite años históricos para consultas y ediciones sin cambio de año.
CREATE FUNCTION sigat.validar_anio_inversion()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    anterior integer;
    nuevo integer;
BEGIN
    IF TG_TABLE_NAME = 'solicitudes_inversion' THEN
        IF NEW.tipo <> 'modificacion' THEN RETURN NEW; END IF;
        anterior := (NEW.original->>'anio')::integer;
        nuevo := (NEW.propuesta->>'anio')::integer;
    ELSE
        IF TG_OP = 'UPDATE' THEN anterior := OLD.anio; END IF;
        nuevo := NEW.anio;
    END IF;
    IF nuevo IS DISTINCT FROM anterior AND nuevo NOT BETWEEN 2027 AND 2100 THEN
        RAISE EXCEPTION 'El año de inversión debe estar entre 2027 y 2100'
            USING ERRCODE = '23514', CONSTRAINT = 'inversion_anio';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER validar_anio_inversion BEFORE INSERT OR UPDATE OF anio ON sigat.recursos
FOR EACH ROW EXECUTE FUNCTION sigat.validar_anio_inversion();
CREATE TRIGGER validar_anio_inversion BEFORE INSERT OR UPDATE OF anio ON sigat.proyectos
FOR EACH ROW EXECUTE FUNCTION sigat.validar_anio_inversion();
CREATE TRIGGER validar_anio_propuesto BEFORE INSERT OR UPDATE OF propuesta ON sigat.solicitudes_inversion
FOR EACH ROW EXECUTE FUNCTION sigat.validar_anio_inversion();
-- Incluye solicitudes pendientes anteriores a V028 sin impedir su rechazo.
CREATE TRIGGER validar_anio_aprobado BEFORE UPDATE OF estado ON sigat.solicitudes_inversion
FOR EACH ROW WHEN (NEW.estado = 'Aprobada' AND OLD.estado = 'Pendiente')
EXECUTE FUNCTION sigat.validar_anio_inversion();
