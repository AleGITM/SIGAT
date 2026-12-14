BEGIN;
DO $$
BEGIN
    IF current_database() !~ '^sigat_pruebas_[a-z0-9_]+$' THEN
        RAISE EXCEPTION 'La regresión de V018 requiere una base aislada';
    END IF;
END
$$;

SET LOCAL ROLE sigat_owner;
SET LOCAL search_path=pg_catalog,sigat,public,pg_temp;
DO $$
DECLARE
    admin uuid;
    actor uuid := (SELECT id FROM usuarios WHERE email='admin@fixtures.invalid');
    fuente bigint := (SELECT id FROM fuentes WHERE conjunto='fixture');
    enlace_anterior text := (SELECT f.url FROM fuentes f WHERE f.id=fuente);
    fecha timestamptz := '2020-01-01T00:00:00Z';
    compatible geometry := ST_Point(-70.990,-34.586,4326);
    incompatible geometry := ST_Point(-70.740,-34.170,4326);
    superficie jsonb := jsonb_build_array(ST_AsGeoJSON(ST_MakeEnvelope(-71,-34.59,-70.98,-34.58,4326))::jsonb);
    verificado bigint;
    historico bigint;
    sin_punto bigint;
    con_borde bigint;
    borde record;
    compartido geometry;
    folio bigint;
    clave uuid := gen_random_uuid();
    campos jsonb;
    entrada jsonb := '{"tipo":"propuesta","latitud":-34.586,"longitud":-70.9900000}';
    otra_comuna jsonb := '{"tipo":"propuesta","latitud":-34.170,"longitud":-70.740}';
    registro recursos;
    restriccion text;
BEGIN
    SELECT s.jti INTO STRICT admin FROM sigat_api.identidad_login('admin@fixtures.invalid') i
        CROSS JOIN LATERAL sigat_api.crear_sesion(i.id,i."revisionCredencial",3600) s;
    INSERT INTO recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
    VALUES ('Verificado V018','06301',2,'espacios-plazas',1,2095,'2095-01-01','Media',10,compatible,fuente,fecha,actor,actor)
    RETURNING id INTO verificado;
    INSERT INTO recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
    VALUES ('Inconsistencia histórica V018','06301',2,'espacios-plazas',1,2095,'2095-01-01','Media',10,incompatible,fuente,fecha,actor,actor)
    RETURNING id INTO historico;
    INSERT INTO recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,creado_por,actualizado_por)
    VALUES ('Sin punto V018','06301',2,'espacios-plazas',1,2095,'2095-01-01','Media',10,actor,actor)
    RETURNING id INTO sin_punto;

    -- Una edición ordinaria conserva las ubicaciones existentes, incluida la histórica.
    FOREACH folio IN ARRAY ARRAY[verificado,historico] LOOP
        PERFORM sigat_api.resolver_solicitud_inversion(admin,
            sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',folio,
                'modificacion',1,'Editar descripción','{"descripcion":"Editado"}',NULL,NULL),
            true,'Aprobada');
        SELECT * INTO STRICT registro FROM recursos WHERE id=folio;
        ASSERT registro.version=2 AND registro.ubicacion_fuente_id=fuente AND registro.ubicacion_verificada_en=fecha;
        ASSERT registro.ubicacion_geom=CASE WHEN folio=verificado THEN compatible ELSE incompatible END;
    END LOOP;

    -- Reenviar el punto exacto sin fuente conserva la referencia original.
    BEGIN
        PERFORM sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
            'modificacion',2,'Repetir punto',jsonb_build_object('ubicacion',entrada),NULL,NULL);
        RAISE EXCEPTION 'Se creó una solicitud sin cambios para un punto verificado';
    EXCEPTION WHEN invalid_parameter_value THEN
        GET STACKED DIAGNOSTICS restriccion=CONSTRAINT_NAME;
        ASSERT restriccion='inversion_sin_cambios';
    END;
    campos := jsonb_build_object('descripcion','Editado otra vez','ubicacion',entrada || jsonb_build_object('fuente',enlace_anterior));
    folio := sigat_api.enviar_solicitud_inversion(admin,clave,'recursos',verificado,
        'modificacion',2,'Editar sin desplazar',campos,NULL,NULL);
    UPDATE fuentes SET url='https://fixtures.invalid/fuente-concurrente' WHERE id=fuente;
    BEGIN
        PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Intentar con una instantánea obsoleta');
        RAISE EXCEPTION 'Se aprobó una solicitud con la fuente original obsoleta';
    EXCEPTION WHEN SQLSTATE 'SG412' THEN NULL;
    END;
    ASSERT (SELECT estado FROM solicitudes_inversion WHERE id=folio)='Pendiente';
    ASSERT (SELECT version FROM recursos WHERE id=verificado)=2;
    UPDATE fuentes SET url=enlace_anterior WHERE id=fuente;
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT folio=sigat_api.enviar_solicitud_inversion(admin,clave,'recursos',verificado,
        'modificacion',2,'Editar sin desplazar',campos,NULL,NULL);
    ASSERT EXISTS (SELECT FROM recursos WHERE id=verificado AND version=3 AND ubicacion_geom=compatible
        AND ubicacion_fuente_id=fuente AND ubicacion_verificada_en=fecha);
    ASSERT sigat_api.analizar_inversiones_espaciales(superficie,'06301',NULL,2095,NULL,NULL)->>'cantidad'='1';

    -- Una propuesta obsoleta y una incompatibilidad no deben guardar datos parciales.
    BEGIN
        PERFORM sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
            'modificacion',2,'Solicitud obsoleta',jsonb_build_object('ubicacion',otra_comuna),NULL,NULL);
        RAISE EXCEPTION 'Se admitió una versión obsoleta';
    EXCEPTION WHEN SQLSTATE 'SG412' THEN NULL;
    END;
    BEGIN
        PERFORM sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
            'modificacion',3,'Cambiar comuna sin un punto compatible','{"comunaId":"06101"}',NULL,NULL);
        RAISE EXCEPTION 'Se descartó implícitamente el punto incompatible';
    EXCEPTION WHEN check_violation THEN
        GET STACKED DIAGNOSTICS restriccion=CONSTRAINT_NAME;
        ASSERT restriccion='inversion_ubicacion_comuna';
    END;
    ASSERT EXISTS (SELECT FROM recursos WHERE id=verificado AND comuna_cut='06301' AND version=3
        AND ubicacion_geom=compatible AND ubicacion_verificada_en=fecha);

    -- Cambiar la fuente del mismo punto invalida la verificación.
    entrada := entrada || '{"fuente":"https://fixtures.invalid/fuente-nueva"}'::jsonb;
    folio := sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
        'modificacion',3,'Corregir fuente',jsonb_build_object('ubicacion',entrada),NULL,NULL);
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=verificado AND version=4 AND ubicacion_geom=compatible
        AND ubicacion_fuente_id<>fuente AND ubicacion_verificada_en IS NULL);
    ASSERT sigat_api.analizar_inversiones_espaciales(superficie,'06301',NULL,2095,NULL,NULL)->>'cantidad'='0';

    BEGIN
        PERFORM sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
            'modificacion',4,'Repetir punto pendiente',jsonb_build_object('ubicacion',entrada),NULL,NULL);
        RAISE EXCEPTION 'Se creó una solicitud sin cambios para un punto sin verificar';
    EXCEPTION WHEN invalid_parameter_value THEN
        GET STACKED DIAGNOSTICS restriccion=CONSTRAINT_NAME;
        ASSERT restriccion='inversion_sin_cambios';
    END;

    -- Se permite el traslado con nuevas coordenadas compatibles y el retiro explícito.
    folio := sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
        'modificacion',4,'Cambiar CUT y coordenadas',jsonb_build_object('comunaId','06101','ubicacion',otra_comuna),NULL,NULL);
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=verificado AND comuna_cut='06101' AND version=5
        AND ubicacion_geom=incompatible AND ubicacion_verificada_en IS NULL);
    folio := sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',verificado,
        'modificacion',5,'Retirar punto','{"ubicacion":null}',NULL,NULL);
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=verificado AND version=6 AND ubicacion_geom IS NULL
        AND ubicacion_fuente_id IS NULL AND ubicacion_verificada_en IS NULL);
    folio := sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',sin_punto,
        'modificacion',1,'Cambiar CUT sin punto anterior','{"comunaId":"06101"}',NULL,NULL);
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=sin_punto AND comuna_cut='06101' AND ubicacion_geom IS NULL);

    -- Conserva el punto exacto y su fuente en un traslado sobre un límite compartido.
    SELECT a.cut AS origen,b.cut AS destino,a.geom AS ga,b.geom AS gb INTO STRICT borde
    FROM comunas_geoespaciales a JOIN comunas_geoespaciales b ON a.cut<b.cut AND ST_Touches(a.geom,b.geom)
    ORDER BY a.cut,b.cut LIMIT 1;
    SELECT p.geom INTO STRICT compartido FROM ST_DumpPoints(ST_Intersection(borde.ga,borde.gb)) p
    WHERE ST_Covers(borde.ga,p.geom) AND ST_Covers(borde.gb,p.geom) LIMIT 1;
    INSERT INTO recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,fecha_asignacion,prioridad,monto_asignado,
        ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
    VALUES ('Punto de borde V018',borde.origen,2,'espacios-plazas',1,2095,'2095-01-01','Media',10,compartido,fuente,fecha,actor,actor)
    RETURNING id INTO con_borde;
    folio := sigat_api.enviar_solicitud_inversion(admin,gen_random_uuid(),'recursos',con_borde,
        'modificacion',1,'Trasladar punto compartido',jsonb_build_object('comunaId',borde.destino),NULL,NULL);
    PERFORM sigat_api.resolver_solicitud_inversion(admin,folio,true,'Aprobada');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=con_borde AND comuna_cut=borde.destino AND version=2
        AND ubicacion_geom=compartido AND ubicacion_fuente_id=fuente AND ubicacion_verificada_en IS NULL);
END
$$;
ROLLBACK;
