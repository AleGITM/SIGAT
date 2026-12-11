-- Se resuelven referencias a la edición vigente en PostGIS. Las geometrías
-- personalizadas mantienen sus límites y validaciones de entrada.
CREATE FUNCTION sigat.geometria_superficie(p_entrada jsonb)
RETURNS public.geometry LANGUAGE plpgsql STABLE
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    resultado geometry;
BEGIN
    IF jsonb_typeof(p_entrada)='object' AND p_entrada ? 'comuna'
        AND p_entrada - 'comuna' = '{}'::jsonb
        AND jsonb_typeof(p_entrada->'comuna')='string'
        AND p_entrada->>'comuna' ~ '^06[0-9]{3}$' THEN
        SELECT geom INTO resultado FROM comunas_geoespaciales WHERE cut=p_entrada->>'comuna';
    ELSIF jsonb_typeof(p_entrada)='object' AND p_entrada ? 'distrito'
        AND p_entrada - 'distrito' = '{}'::jsonb
        AND jsonb_typeof(p_entrada->'distrito')='string'
        AND p_entrada->>'distrito' ~ '^6[0-9]{5}$' THEN
        SELECT d.geom INTO resultado
        FROM distritos_censales d JOIN fuentes f ON f.id=d.fuente_id
        WHERE d.codigo=p_entrada->>'distrito' AND d.anio_censal=2024
            AND f.conjunto='distritos-ohiggins-2024' AND f.vigente;
    ELSE
        RETURN poligono_consulta(p_entrada);
    END IF;
    IF resultado IS NULL THEN
        RAISE EXCEPTION 'No se encontró el límite territorial oficial seleccionado' USING ERRCODE='22023';
    END IF;
    RETURN resultado;
END
$$;
REVOKE ALL ON FUNCTION sigat.geometria_superficie(jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION sigat.normalizar_seleccion(p_geometrias jsonb)
RETURNS public.geometry LANGUAGE plpgsql STABLE
SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    piezas geometry[];
    vertices bigint;
    validas boolean;
BEGIN
    IF jsonb_typeof(p_geometrias) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Selecciona una o más superficies' USING ERRCODE='22023';
    END IF;
    IF jsonb_array_length(p_geometrias) NOT BETWEEN 1 AND 20 THEN
        RAISE EXCEPTION 'Selecciona entre 1 y 20 superficies' USING ERRCODE='22023';
    END IF;
    WITH entradas AS MATERIALIZED (
        SELECT geometria_superficie(g) AS geom, g ? 'type' AS personalizada
        FROM jsonb_array_elements(p_geometrias) AS entrada(g)
    )
    SELECT sum(ST_NPoints(geom)) FILTER (WHERE personalizada), array_agg(geom),
        bool_and(NOT personalizada OR sigat.geometria_valida(geom))
    INTO vertices,piezas,validas FROM entradas;
    IF vertices>5000 THEN
        RAISE EXCEPTION 'La selección admite hasta 5.000 vértices personalizados en total' USING ERRCODE='22023';
    END IF;
    IF NOT validas THEN
        RAISE EXCEPTION 'Hay una superficie inválida o con coordenadas fuera de rango' USING ERRCODE='22023';
    END IF;
    RETURN CASE WHEN vertices IS NULL AND cardinality(piezas)=1 THEN piezas[1] ELSE ST_UnaryUnion(ST_Collect(piezas)) END;
END
$$;

CREATE OR REPLACE FUNCTION sigat_api.comparar_poligonos(p_geometrias jsonb,p_comuna text,p_area bigint,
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
        izquierda := geometria_superficie(p_geometrias->0);
        derecha := geometria_superficie(p_geometrias->1);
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
