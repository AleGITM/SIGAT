CREATE TABLE sigat.poligonos_personalizados (
    id uuid PRIMARY KEY,
    propietario_id uuid NOT NULL REFERENCES sigat.usuarios(id) ON DELETE RESTRICT,
    nombre text NOT NULL CHECK (nombre = btrim(nombre) AND char_length(nombre) BETWEEN 1 AND 100),
    descripcion text CHECK (char_length(descripcion) <= 1000),
    geom public.geometry(Polygon,4326) NOT NULL CHECK (
        public.ST_NPoints(geom) <= 5000 AND sigat.geometria_valida(geom)
    ),
    color text NOT NULL CHECK (color ~ '^#[0-9a-f]{6}$'),
    transparencia smallint NOT NULL CHECK (transparencia BETWEEN 0 AND 100),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX poligonos_personalizados_propietario ON sigat.poligonos_personalizados(propietario_id, actualizado_en DESC);

CREATE FUNCTION sigat.formato_poligono_personalizado(p sigat.poligonos_personalizados, p_geometria boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sigat,public,pg_temp AS $$
    SELECT jsonb_build_object('id',p.id,'nombre',p.nombre,'descripcion',p.descripcion,
        'color',p.color,'transparencia',p.transparencia,'version',p.version,
        'creadoEn',p.creado_en,'actualizadoEn',p.actualizado_en,
        'propietario',jsonb_build_object('id',u.id,'nombre',u.nombre))
        || CASE WHEN p_geometria THEN jsonb_build_object('geometry',ST_AsGeoJSON(p.geom,15)::jsonb)
                ELSE '{}'::jsonb END
    FROM usuarios u WHERE u.id=p.propietario_id
$$;

CREATE FUNCTION sigat.validar_poligono_personalizado(p_geojson jsonb)
RETURNS public.geometry LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    g geometry := poligono_consulta(p_geojson);
    encuadre geometry;
BEGIN
    SELECT ST_SetSRID(ST_Extent(c.geom)::geometry,4326) INTO encuadre FROM comunas_geoespaciales c;
    IF GeometryType(g)<>'POLYGON' OR NOT geometria_valida(g) OR ST_NPoints(g)>5000
       OR encuadre IS NULL OR NOT ST_Covers(encuadre,g) THEN
        RAISE EXCEPTION 'El polígono debe ser válido y permanecer dentro del encuadre regional' USING ERRCODE='22023';
    END IF;
    RETURN g;
END
$$;

CREATE FUNCTION sigat_api.leer_poligonos_personalizados(p_jti uuid,p_ids uuid[] DEFAULT NULL)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE actor sigat_api.usuarios := sigat.actor_solicitudes(p_jti);
BEGIN
    IF cardinality(p_ids)>20 THEN
        RAISE EXCEPTION 'Selecciona hasta 20 polígonos' USING ERRCODE='22023';
    END IF;
    RETURN QUERY SELECT formato_poligono_personalizado(p,p_ids IS NOT NULL)
    FROM poligonos_personalizados p
    WHERE (actor.role='administrador' OR p.propietario_id=actor.id)
      AND (p_ids IS NULL OR p.id=ANY(p_ids))
    ORDER BY p.actualizado_en DESC,p.id;
END
$$;

CREATE FUNCTION sigat_api.guardar_poligono_personalizado(p_jti uuid,p_id uuid,p_version integer,p_campos jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,public,pg_temp AS $$
DECLARE
    actor usuarios := sigat.autorizar_actor(p_jti,NULL,false,true);
    previo poligonos_personalizados;
    registro poligonos_personalizados;
    geografia geometry;
BEGIN
    IF p_version IS NOT NULL THEN
        SELECT * INTO previo FROM poligonos_personalizados p WHERE p.id=p_id
            AND (actor.rol_codigo='administrador' OR p.propietario_id=actor.id) FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Polígono no disponible' USING ERRCODE='P0002'; END IF;
        IF previo.version<>p_version THEN RAISE EXCEPTION 'El polígono cambió' USING ERRCODE='SG412'; END IF;
    END IF;

    IF p_campos ? 'geometry' THEN geografia := validar_poligono_personalizado(p_campos->'geometry'); END IF;
    IF p_version IS NULL THEN
        INSERT INTO poligonos_personalizados(id,propietario_id,nombre,descripcion,geom,color,transparencia)
        VALUES (p_id,actor.id,btrim(p_campos->>'nombre'),nullif(btrim(p_campos->>'descripcion'),''),geografia,
            lower(p_campos->>'color'),(p_campos->>'transparencia')::smallint)
        ON CONFLICT (id) DO NOTHING RETURNING * INTO registro;
        IF NOT FOUND THEN
            SELECT * INTO registro FROM poligonos_personalizados p WHERE p.id=p_id AND p.propietario_id=actor.id;
            IF NOT FOUND OR (registro.nombre,registro.descripcion,registro.geom,registro.color,registro.transparencia)
                IS DISTINCT FROM (btrim(p_campos->>'nombre'),nullif(btrim(p_campos->>'descripcion'),''),geografia,
                    lower(p_campos->>'color'),(p_campos->>'transparencia')::smallint) THEN
                RAISE EXCEPTION 'La clave ya se utilizó para otro polígono' USING ERRCODE='SG410';
            END IF;
        END IF;
    ELSE
        UPDATE poligonos_personalizados SET
            nombre=coalesce(btrim(p_campos->>'nombre'),previo.nombre),
            descripcion=CASE WHEN p_campos ? 'descripcion' THEN nullif(btrim(p_campos->>'descripcion'),'') ELSE previo.descripcion END,
            geom=coalesce(geografia,previo.geom),
            color=coalesce(lower(p_campos->>'color'),previo.color),
            transparencia=coalesce((p_campos->>'transparencia')::smallint,previo.transparencia),
            actualizado_en=clock_timestamp(),version=previo.version+1
        WHERE id=p_id RETURNING * INTO registro;
    END IF;
    RETURN formato_poligono_personalizado(registro,true);
END
$$;

CREATE FUNCTION sigat_api.eliminar_poligono_personalizado(p_jti uuid,p_id uuid,p_version integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sigat,pg_temp AS $$
DECLARE
    actor usuarios := sigat.autorizar_actor(p_jti,NULL,false,true);
    vigente integer;
BEGIN
    SELECT p.version INTO vigente FROM poligonos_personalizados p
    WHERE p.id=p_id AND (actor.rol_codigo='administrador' OR p.propietario_id=actor.id) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Polígono no disponible' USING ERRCODE='P0002'; END IF;
    IF vigente IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'El polígono cambió' USING ERRCODE='SG412'; END IF;
    DELETE FROM poligonos_personalizados WHERE id=p_id;
END
$$;

REVOKE ALL ON FUNCTION sigat.formato_poligono_personalizado(sigat.poligonos_personalizados,boolean),
    sigat.validar_poligono_personalizado(jsonb),
    sigat_api.leer_poligonos_personalizados(uuid,uuid[]),
    sigat_api.guardar_poligono_personalizado(uuid,uuid,integer,jsonb),
    sigat_api.eliminar_poligono_personalizado(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sigat_api.leer_poligonos_personalizados(uuid,uuid[]),
    sigat_api.guardar_poligono_personalizado(uuid,uuid,integer,jsonb),
    sigat_api.eliminar_poligono_personalizado(uuid,uuid,integer) TO sigat_app;
