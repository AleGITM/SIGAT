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
    funcionario uuid;
    id_recurso bigint;
    id_proyecto bigint;
    id_solicitud bigint;
    clave uuid := gen_random_uuid();
    corte bigint;
    correlacion uuid;
    version_anterior bigint;
    previo jsonb;
    propuesto jsonb;
    vecino record;
    compartido geometry;
    limite_previo geometry;
    nueva_ubicacion jsonb := '{"tipo":"propuesta","longitud":-70.990,"latitud":-34.586}';
    otra_comuna jsonb := '{"tipo":"propuesta","longitud":-70.740,"latitud":-34.170}';
BEGIN
    SELECT s.jti INTO STRICT admin FROM sigat_api.identidad_login('admin@fixtures.invalid') i
        CROSS JOIN LATERAL sigat_api.crear_sesion(i.id,i."revisionCredencial",3600) s;
    SELECT s.jti INTO STRICT funcionario FROM sigat_api.identidad_login('funcionario@fixtures.invalid') i
        CROSS JOIN LATERAL sigat_api.crear_sesion(i.id,i."revisionCredencial",3600) s;

    previo := sigat_api.alta_inversion(funcionario,clave,'recursos','Recurso con ubicación','',
        '06301',2,'espacios-plazas',2096::smallint,'Media',500,1,NULL,'{"fechaAsignacion":"2096-01-01"}',nueva_ubicacion);
    id_recurso := (previo->>'id')::bigint;
    ASSERT (previo->>'version')::bigint=1 AND previo->'ubicacion'='null'::jsonb, previo::text;
    ASSERT EXISTS (SELECT FROM recursos r JOIN fuentes f ON f.id=r.ubicacion_fuente_id
        WHERE r.id=id_recurso AND ST_Equals(r.ubicacion_geom,ST_Point(-70.990,-34.586,4326))
          AND r.ubicacion_verificada_en IS NULL AND f.url IS NULL);
    ASSERT previo=sigat_api.alta_inversion(funcionario,clave,'recursos','Recurso con ubicación','',
        '06301',2,'espacios-plazas',2096::smallint,'Media',500,1,NULL,'{"fechaAsignacion":"2096-01-01"}',nueva_ubicacion);
    BEGIN
        PERFORM sigat_api.alta_inversion(funcionario,clave,'recursos','Recurso con ubicación','',
            '06301',2,'espacios-plazas',2096::smallint,'Media',500,1,NULL,'{"fechaAsignacion":"2096-01-01"}',otra_comuna);
        RAISE EXCEPTION 'El reintento modificó las coordenadas';
    EXCEPTION WHEN SQLSTATE 'SG410' THEN NULL;
    END;

    BEGIN
        PERFORM sigat_api.alta_inversion(admin,gen_random_uuid(),'recursos','Recurso incompatible','',
            '06301',2,'espacios-plazas',2096::smallint,'Media',500,1,NULL,'{"fechaAsignacion":"2096-01-01"}',otra_comuna);
        RAISE EXCEPTION 'Se admitió una ubicación de otra comuna';
    EXCEPTION WHEN check_violation THEN
        ASSERT SQLERRM='La ubicación no pertenece a la comuna declarada';
    END;
    BEGIN
        PERFORM sigat_api.alta_inversion(admin,gen_random_uuid(),'proyectos','Proyecto fuera de cobertura','',
            '06301',2,'espacios-plazas',2096::smallint,'Media',500,NULL,'En formulación','{"fechaPresupuestaria":"2096-01-01"}',
            '{"tipo":"propuesta","longitud":-73,"latitud":-34.586}');
        RAISE EXCEPTION 'Se admitió un punto fuera de cobertura';
    EXCEPTION WHEN check_violation THEN
        ASSERT SQLERRM='La ubicación no pertenece a la comuna declarada';
    END;
    BEGIN
        PERFORM sigat_api.alta_inversion(funcionario,gen_random_uuid(),'proyectos','Proyecto de otra comuna','',
            '06101',2,'espacios-plazas',2096::smallint,'Media',500,NULL,'En formulación','{"fechaPresupuestaria":"2096-01-01"}',otra_comuna);
        RAISE EXCEPTION 'Se omitió la restricción del funcionario';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    SELECT a.cut AS primera,a.geom AS ga,b.geom AS gb INTO STRICT vecino
    FROM comunas_geoespaciales a JOIN comunas_geoespaciales b
      ON a.cut<b.cut AND ST_Touches(a.geom,b.geom)
    ORDER BY a.cut,b.cut LIMIT 1;
    SELECT p.geom INTO STRICT compartido FROM ST_DumpPoints(ST_Intersection(vecino.ga,vecino.gb)) p
    WHERE ST_Covers(vecino.ga,p.geom) AND ST_Covers(vecino.gb,p.geom) LIMIT 1;
    propuesto := jsonb_build_object('tipo','propuesta','longitud',ST_X(compartido),'latitud',ST_Y(compartido),
        'fuente','https://fixtures.invalid/coordenadas');
    id_proyecto := (sigat_api.alta_inversion(admin,gen_random_uuid(),'proyectos','Proyecto en límite','',
        vecino.primera,2,'espacios-plazas',2096::smallint,'Media',500,NULL,'En formulación','{"fechaPresupuestaria":"2096-01-01"}',propuesto)->>'id')::bigint;
    ASSERT EXISTS (SELECT FROM proyectos p WHERE p.id=id_proyecto AND p.comuna_cut=vecino.primera
        AND ST_Equals(p.ubicacion_geom,compartido) AND p.ubicacion_verificada_en IS NULL);

    BEGIN
        PERFORM sigat_api.enviar_solicitud_inversion(funcionario,gen_random_uuid(),'recursos',id_recurso,
            'modificacion',1,'Mover fuera de la comuna',jsonb_build_object('ubicacion',otra_comuna),NULL,NULL);
        RAISE EXCEPTION 'Se admitió la modificación incompatible';
    EXCEPTION WHEN check_violation THEN
        ASSERT SQLERRM='La ubicación no pertenece a la comuna declarada';
    END;
    nueva_ubicacion := '{"tipo":"propuesta","longitud":-70.989,"latitud":-34.586}';
    id_solicitud := sigat_api.enviar_solicitud_inversion(funcionario,gen_random_uuid(),'recursos',id_recurso,
        'modificacion',1,'Corregir el punto',jsonb_build_object('ubicacion',nueva_ubicacion),NULL,NULL);
    ASSERT EXISTS (SELECT FROM recursos WHERE id=id_recurso AND ST_Equals(ubicacion_geom,ST_Point(-70.990,-34.586,4326)));
    SELECT version INTO STRICT version_anterior FROM recursos WHERE id=id_recurso;
    SELECT s.correlacion INTO STRICT correlacion FROM solicitudes_inversion s WHERE s.id=id_solicitud;
    SELECT id INTO STRICT corte FROM fuentes WHERE conjunto='dpa-ohiggins' AND vigente;
    UPDATE fuentes SET vigente=false WHERE id=corte;
    BEGIN
        PERFORM sigat_api.resolver_solicitud_inversion(admin,id_solicitud,true,'Revalidar antes de aprobar');
        RAISE EXCEPTION 'Se aprobó sin cartografía vigente';
    EXCEPTION WHEN SQLSTATE 'SG503' THEN NULL;
    END;
    ASSERT (SELECT estado FROM solicitudes_inversion WHERE id=id_solicitud)='Pendiente';
    ASSERT (SELECT version FROM recursos WHERE id=id_recurso)=version_anterior;
    ASSERT NOT EXISTS (SELECT FROM eventos_auditoria e WHERE e.correlacion_id=correlacion
        AND e.entidad='recursos');
    UPDATE fuentes SET vigente=true WHERE id=corte;
    SELECT geom INTO STRICT limite_previo FROM limites_comunales WHERE fuente_id=corte AND comuna_cut='06301';
    UPDATE limites_comunales SET geom=ST_Multi(ST_MakeEnvelope(-71,-34.60,-70.98,-34.595,4326))
        WHERE fuente_id=corte AND comuna_cut='06301';
    BEGIN
        PERFORM sigat_api.resolver_solicitud_inversion(admin,id_solicitud,true,'Revalidar tras cambiar el límite');
        RAISE EXCEPTION 'Se aprobó con una geometría oficial que ya no cubre el punto';
    EXCEPTION WHEN check_violation THEN
        ASSERT SQLERRM='La ubicación no pertenece a la comuna declarada';
    END;
    ASSERT (SELECT estado FROM solicitudes_inversion WHERE id=id_solicitud)='Pendiente';
    ASSERT (SELECT version FROM recursos WHERE id=id_recurso)=version_anterior;
    ASSERT NOT EXISTS (SELECT FROM eventos_auditoria e WHERE e.correlacion_id=correlacion
        AND e.entidad='recursos');
    UPDATE limites_comunales SET geom=limite_previo WHERE fuente_id=corte AND comuna_cut='06301';
    PERFORM sigat_api.resolver_solicitud_inversion(admin,id_solicitud,true,'Ubicación compatible');
    ASSERT EXISTS (SELECT FROM recursos WHERE id=id_recurso AND ST_Equals(ubicacion_geom,ST_Point(-70.989,-34.586,4326))
        AND ubicacion_verificada_en IS NULL);
    ASSERT (SELECT version FROM recursos WHERE id=id_recurso)=version_anterior+1;
    ASSERT (SELECT count(*) FROM eventos_auditoria e WHERE e.correlacion_id=correlacion AND e.entidad='recursos')=1;
    ASSERT (SELECT aplicado->'ubicacion'->>'verificada'  FROM solicitudes_inversion WHERE id=id_solicitud)='false';
    ASSERT sigat_api.analizar_inversiones_espaciales(
        jsonb_build_array(ST_AsGeoJSON(ST_MakeEnvelope(-71,-34.59,-70.98,-34.58,4326))::jsonb),
        '06301',NULL,2096,NULL,NULL)->>'cantidad'='0';
END
$$;
ROLLBACK;
