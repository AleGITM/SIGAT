CREATE FUNCTION sigat.resumir_comparacion(p_geometrias jsonb,p_comuna text,p_area bigint,
    p_anio integer,p_zona bigint,p_tipo text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sigat,pg_temp AS $$
    WITH resultados AS MATERIALIZED (
        SELECT sigat_api.medir_superficie(p_geometrias) AS territorio,
               sigat_api.analizar_inversiones_espaciales(p_geometrias,p_comuna,p_area,p_anio,p_zona,p_tipo) AS inversiones
    )
    SELECT jsonb_build_object(
        'superficieM2',territorio->'seleccionM2',
        'perimetroMetros',territorio->'perimetroMetros',
        'comunas',(SELECT count(*) FROM jsonb_array_elements(territorio->'comunas') c WHERE c->>'relacion'<>'borde'),
        'distritos',(SELECT count(*) FROM jsonb_array_elements(territorio->'distritos') d WHERE d->>'relacion'<>'borde'),
        'financiamiento',inversiones->'financiamiento',
        'areas',(SELECT coalesce(jsonb_agg(a),'[]'::jsonb)
                 FROM jsonb_array_elements(inversiones->'distribucion') a WHERE a->>'dimension'='area'))
    FROM resultados
$$;

CREATE FUNCTION sigat_api.comparar_poligonos(p_geometrias jsonb,p_comuna text,p_area bigint,
    p_anio integer,p_zona bigint,p_tipo text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    izquierda geometry;
    derecha geometry;
    compartida float8;
    exclusiva_a float8;
    exclusiva_b float8;
    union_m2 float8;
    par jsonb;
    individuales jsonb;
    conjunto jsonb;
BEGIN
    PERFORM normalizar_seleccion(p_geometrias);
    IF jsonb_array_length(p_geometrias)<2 THEN
        RAISE EXCEPTION 'Selecciona al menos dos polígonos para comparar' USING ERRCODE='22023';
    END IF;

    SELECT jsonb_agg(
        resumir_comparacion(jsonb_build_array(geom),p_comuna,p_area,p_anio,p_zona,p_tipo)
        ORDER BY posicion
    ) INTO individuales FROM jsonb_array_elements(p_geometrias) WITH ORDINALITY AS entradas(geom,posicion);

    conjunto := resumir_comparacion(p_geometrias,p_comuna,p_area,p_anio,p_zona,p_tipo);

    IF jsonb_array_length(p_geometrias)=2 THEN
        izquierda := poligono_consulta(p_geometrias->0);
        derecha := poligono_consulta(p_geometrias->1);
        compartida := area_equal_earth(ST_CollectionExtract(ST_Intersection(izquierda,derecha),3));
        exclusiva_a := area_equal_earth(ST_Difference(izquierda,derecha));
        exclusiva_b := area_equal_earth(ST_Difference(derecha,izquierda));
        union_m2 := (conjunto->>'superficieM2')::float8;
        par := jsonb_build_object('compartidaM2',compartida,'exclusivaPrimeraM2',exclusiva_a,
            'exclusivaSegundaM2',exclusiva_b,'unionM2',union_m2,
            'porcentajeSuperposicion',100*compartida/nullif(union_m2,0));
    END IF;

    RETURN jsonb_build_object('individuales',individuales,
        'conjunto',conjunto,
        'par',par);
END
$$;

REVOKE ALL ON FUNCTION sigat.resumir_comparacion(jsonb,text,bigint,integer,bigint,text),
    sigat_api.comparar_poligonos(jsonb,text,bigint,integer,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.comparar_poligonos(jsonb,text,bigint,integer,bigint,text) TO sigat_app;
