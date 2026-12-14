-- Ejecutar con psql -v ON_ERROR_STOP=1 tras cargar fixtures/pruebas.sql.
BEGIN;
DO $$
BEGIN
    IF current_database() !~ '^sigat_pruebas_[a-z0-9_]+$' THEN
        RAISE EXCEPTION 'Se requiere una base aislada de pruebas';
    END IF;
END
$$;
SET LOCAL ROLE sigat_owner;
SET LOCAL search_path = pg_catalog, sigat, pg_temp;

DO $$
DECLARE
    actor uuid;
    caso record;
    alta text;
    registro bigint;
    historico bigint;
    restriccion text;
    prueba record;
BEGIN
    SELECT id INTO STRICT actor FROM usuarios WHERE email = 'admin@fixtures.invalid';
    FOR caso IN SELECT * FROM (VALUES
        ('recursos', 'fecha_asignacion', 'recurso_anio_asignacion', 'monto_asignado', 'Activo'),
        ('proyectos', 'fecha_presupuestaria', 'proyecto_anio_presupuestario', 'presupuesto', 'En ejecución')
    ) AS casos(tabla, fecha, control, importe, estado) LOOP
        alta := format('INSERT INTO %I (nombre, comuna_cut, area_id, subarea_slug, prioridad,
            creado_por, actualizado_por, %I, estado, anio, %I)
            VALUES (''Prueba V029'', ''06301'', 2, ''espacios-plazas'', ''Media'', %L, %L, 100, %L, ',
            caso.tabla, caso.importe, caso.fecha, actor, actor, caso.estado);
        EXECUTE alta || '2028, DATE ''2028-02-29'') RETURNING id' INTO STRICT registro;

        FOR prueba IN SELECT * FROM (VALUES
            (alta || '2027, NULL)', 'inversion_fecha_obligatoria'),
            (alta || '2027, DATE ''2026-12-31'')', caso.control),
            (alta || '2026, DATE ''2026-01-01'')', 'inversion_anio'),
            (format('UPDATE %I SET %I = NULL WHERE id = %s', caso.tabla, caso.fecha, registro),
                'inversion_fecha_obligatoria'),
            (format('UPDATE %I SET anio = 2029 WHERE id = %s', caso.tabla, registro), caso.control),
            (format('UPDATE %I SET %I = DATE ''2027-12-31'' WHERE id = %s',
                caso.tabla, caso.fecha, registro), caso.control)
        ) AS pruebas(sentencia, esperada) LOOP
            BEGIN
                EXECUTE prueba.sentencia;
                RAISE EXCEPTION 'Se aceptó una operación inválida: %', prueba.sentencia;
            EXCEPTION WHEN check_violation THEN
                GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
                IF restriccion IS DISTINCT FROM prueba.esperada THEN RAISE; END IF;
            END;
        END LOOP;

        EXECUTE format('UPDATE %I SET anio = 2027, %I = DATE ''2027-01-01'' WHERE id = %s',
            caso.tabla, caso.fecha, registro);
        IF caso.tabla = 'proyectos' THEN
            UPDATE proyectos SET fecha_inicio = DATE '2020-03-12', fecha_termino = DATE '2039-10-20'
            WHERE id = registro;
        END IF;

        -- Una instalación limpia no incluye históricos.
        EXECUTE format('SELECT id FROM %I WHERE anio = 2026 AND estado <> ''Cancelado''
            AND %I IS NULL ORDER BY id LIMIT 1', caso.tabla, caso.fecha) INTO historico;
        IF historico IS NOT NULL THEN
            EXECUTE format('UPDATE %I SET nombre = ''Histórico V029'', %I = NULL
                WHERE id = %s RETURNING id', caso.tabla, caso.fecha, historico) INTO STRICT historico;
            EXECUTE format('UPDATE %I SET %I = DATE ''2026-12-31'' WHERE id = %s',
                caso.tabla, caso.fecha, historico);
        END IF;
        RAISE NOTICE 'V029 % OK, histórico editado: %', caso.tabla, historico IS NOT NULL;
    END LOOP;
END
$$;
ROLLBACK;
