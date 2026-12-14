-- Ejecutar con ON_ERROR_STOP en una base aislada con las migraciones y fixtures.
BEGIN;
DO $$
BEGIN
    IF current_database() !~ '^sigat_pruebas_' THEN
        RAISE EXCEPTION 'Esta regresión requiere una base aislada';
    END IF;
END
$$;
SET LOCAL ROLE sigat_owner;
SET LOCAL search_path=pg_catalog,sigat,pg_temp;
DO $$
DECLARE
    actor uuid := (SELECT id FROM usuarios ORDER BY id LIMIT 1);
    restriccion text;
BEGIN
    ASSERT (SELECT count(*)=8 FROM areas);
    ASSERT (SELECT count(*)=50 AND count(DISTINCT slug)=50 AND count(DISTINCT nombre)=50 FROM subareas);
    ASSERT (SELECT array_agg(n ORDER BY area_id) = ARRAY[7,6,6,6,6,5,7,7]::bigint[]
            FROM (SELECT area_id,count(*) n FROM subareas GROUP BY area_id) t);
    ASSERT NOT EXISTS (SELECT FROM subareas GROUP BY area_id HAVING min(orden)<>1 OR max(orden)<>count(*));
    ASSERT (SELECT nombre='Prevención del delito' FROM subareas WHERE area_id=5 AND slug='seguridad-prevencion');
    ASSERT actor IS NOT NULL, 'Faltan los usuarios de prueba';
    BEGIN
        INSERT INTO subareas VALUES (2,'salud-atencion','Duplicado',true,99);
        RAISE EXCEPTION 'Se permitió duplicar el identificador en otra área';
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
        ASSERT restriccion='subareas_slug_unico';
    END;
    BEGIN
        INSERT INTO recursos(nombre,comuna_cut,area_id,subarea_slug,anio,prioridad,monto_asignado,fecha_asignacion,creado_por,actualizado_por)
        VALUES ('Prueba cruzada','06301',2,'salud-atencion',2027,'Media',10,'2027-01-01',actor,actor);
        RAISE EXCEPTION 'Se aceptó una subárea incompatible en recursos';
    EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
        ASSERT restriccion='inversion_subarea';
    END;
    BEGIN
        INSERT INTO proyectos(nombre,comuna_cut,area_id,subarea_slug,anio,prioridad,presupuesto,estado,fecha_presupuestaria,creado_por,actualizado_por)
        VALUES ('Prueba cruzada','06301',5,'espacios-plazas',2027,'Media',10,'En formulación','2027-01-01',actor,actor);
        RAISE EXCEPTION 'Se aceptó una subárea incompatible en proyectos';
    EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
        ASSERT restriccion='inversion_subarea';
    END;
END
$$;
ROLLBACK;
