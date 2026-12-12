-- Las filas previas a V029 conservan NULL sin inferir fechas de ejecución o de alta.
ALTER TABLE sigat.recursos
    ADD COLUMN fecha_asignacion date,
    ADD CONSTRAINT recurso_anio_asignacion CHECK (EXTRACT(YEAR FROM fecha_asignacion) = anio);

ALTER TABLE sigat.proyectos
    ADD COLUMN fecha_presupuestaria date,
    ADD CONSTRAINT proyecto_anio_presupuestario CHECK (EXTRACT(YEAR FROM fecha_presupuestaria) = anio);

-- Un CHECK admite NULL en los históricos. Los disparadores impiden nuevas
-- ausencias, tanto al insertar como al retirar una fecha ya informada.
CREATE FUNCTION sigat.exigir_fecha_financiera()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'La fecha financiera es obligatoria: %', TG_ARGV[0]
        USING ERRCODE = '23514', CONSTRAINT = 'inversion_fecha_obligatoria',
              TABLE = TG_TABLE_NAME, COLUMN = TG_ARGV[0];
END
$$;

CREATE TRIGGER fecha_asignacion_alta BEFORE INSERT ON sigat.recursos
FOR EACH ROW WHEN (NEW.fecha_asignacion IS NULL)
EXECUTE FUNCTION sigat.exigir_fecha_financiera('fecha_asignacion');

CREATE TRIGGER fecha_asignacion_conservar BEFORE UPDATE ON sigat.recursos
FOR EACH ROW WHEN (OLD.fecha_asignacion IS NOT NULL AND NEW.fecha_asignacion IS NULL)
EXECUTE FUNCTION sigat.exigir_fecha_financiera('fecha_asignacion');

CREATE TRIGGER fecha_presupuestaria_alta BEFORE INSERT ON sigat.proyectos
FOR EACH ROW WHEN (NEW.fecha_presupuestaria IS NULL)
EXECUTE FUNCTION sigat.exigir_fecha_financiera('fecha_presupuestaria');

CREATE TRIGGER fecha_presupuestaria_conservar BEFORE UPDATE ON sigat.proyectos
FOR EACH ROW WHEN (OLD.fecha_presupuestaria IS NOT NULL AND NEW.fecha_presupuestaria IS NULL)
EXECUTE FUNCTION sigat.exigir_fecha_financiera('fecha_presupuestaria');
