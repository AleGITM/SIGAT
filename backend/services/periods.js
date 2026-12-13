const { HttpError } = require("../middleware/http");

function periodParams({ periodicidad = "anual", anio = "2027", mes, trimestre, semestre, comuna, area, zona, tipo, comparar, provincia }) {
  if ((periodicidad === "mensual") !== (mes !== undefined)
    || (periodicidad === "trimestral") !== (trimestre !== undefined)
    || (periodicidad === "semestral") !== (semestre !== undefined)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Selecciona solo el mes, trimestre o semestre correspondiente a la periodicidad.");
  }
  const width = semestre ? 6 : trimestre ? 3 : 1;
  const index = semestre ?? trimestre ?? mes;
  const first = index ? (Number(index) - 1) * width + 1 : null;
  return [anio, comuna ?? null, area ?? null, zona === "sin-zona" ? 0 : zona ?? null,
    tipo ?? null, first, first ? first + width - 1 : null, comparar ?? null, provincia ?? null];
}

// Un registro por inversión. La cobertura usa todos los vínculos activos del
// proyecto, independientemente del período o la superficie del recurso.
const scope = `
  WITH inversiones AS (
    SELECT 'recursos' AS tipo,r.id,r.nombre,r."comunaId",r.categoria_id AS "areaId",r.anio,
      r.zona_id,r.monto_asignado::text AS clp,r."fechaAsignacion" AS fecha,
      r.ubicacion->'coordinates' AS coordenadas,v."proyectoId",NULL::text AS acumulado
    FROM sigat_api.recursos r LEFT JOIN sigat_api.proyecto_recursos v ON v."recursoId"=r.id
    WHERE r.estado='Activo'
    UNION ALL
    SELECT 'proyectos',p.id,p.nombre,p."comunaId",p.categoria_id,p.anio,NULL,p.presupuesto::text,
      p."fechaPresupuestaria",p.ubicacion->'coordinates',NULL,
      (SELECT coalesce(sum(r.monto_asignado),0)::text FROM sigat_api.proyecto_recursos v
       JOIN sigat_api.recursos r ON r.id=v."recursoId" AND r.estado='Activo' WHERE v."proyectoId"=p.id)
    FROM sigat_api.proyectos p WHERE p.estado<>'Cancelado'
  ), filtradas AS (
    SELECT *, ($6::int IS NOT NULL AND fecha IS NULL) AS "sinFecha"
    FROM inversiones WHERE ($1::int IS NULL OR anio IN ($1::int,$8::int))
      AND ($9::text IS NULL OR left("comunaId",3)=$9)
      AND ($2::text IS NULL OR "comunaId"=$2) AND ($3::bigint IS NULL OR "areaId"=$3)
      AND ($4::bigint IS NULL OR coalesce(zona_id,0)=$4) AND ($5::text IS NULL OR tipo=$5)
      AND ($6::int IS NULL OR fecha IS NULL OR extract(month FROM fecha) BETWEEN $6 AND $7::int)
  )`;

const periodSql = scope + `
  SELECT coalesce(jsonb_agg(f ORDER BY tipo,id),'[]') AS data FROM filtradas f`;

// V023 limita el detalle a 100. Clasificamos los puntos de V030 antes de
// truncar. PostGIS valida la selección y verifica la comuna. Los anillos
// de cada superficie se evalúan una vez por coordenada, excluyendo huecos.
const spatialPeriodSql = scope + `,
  territorio AS MATERIALIZED (SELECT sigat_api.medir_superficie($10::jsonb) AS datos),
  superficies AS (
    SELECT pos, CASE WHEN g ? 'comuna' THEN
        (SELECT geometry FROM sigat_api.limites_comunales WHERE "comunaId"=g->>'comuna')
      WHEN g ? 'distrito' THEN (SELECT geometry FROM sigat_api.distritos_censales_ediciones
        WHERE codigo=g->>'distrito' AND "anioCensal"=2024)
      ELSE g END AS geom
    FROM jsonb_array_elements($10::jsonb) WITH ORDINALITY s(g,pos)
  ), anillos AS MATERIALIZED (
    SELECT pos,pieza,n,translate(anillo::text,'[]','()')::polygon AS borde
    FROM superficies CROSS JOIN LATERAL jsonb_array_elements(
      CASE geom->>'type' WHEN 'Polygon' THEN jsonb_build_array(geom->'coordinates')
      ELSE geom->'coordinates' END) WITH ORDINALITY p(poligono,pieza)
    CROSS JOIN LATERAL jsonb_array_elements(poligono) WITH ORDINALITY a(anillo,n)
  ), puntos AS MATERIALIZED (
    SELECT coordenadas,point((coordenadas->>0)::float8,(coordenadas->>1)::float8) AS punto
    FROM (SELECT DISTINCT coordenadas FROM filtradas WHERE coordenadas IS NOT NULL) c
  ), coincidencias AS MATERIALIZED (
    SELECT coordenadas,array_agg(DISTINCT pos) AS indices,
      sigat_api.identificar_punto(punto[0],punto[1])->'comunas' AS comunas
    FROM puntos CROSS JOIN anillos WHERE n=1 AND borde @> punto
      AND NOT EXISTS (SELECT FROM anillos h WHERE h.pos=anillos.pos AND h.pieza=anillos.pieza
        AND h.n>1 AND h.borde @> punto)
    GROUP BY coordenadas,punto[0],punto[1]
  )
  SELECT jsonb_build_object('fuente',datos->'fuente',
    'excluidos',(SELECT count(*) FROM filtradas WHERE NOT "sinFecha" AND coordenadas IS NULL
      AND datos->'comunas' @> jsonb_build_array(jsonb_build_object('cut',"comunaId"))),
    'filas',coalesce((SELECT jsonb_agg(to_jsonb(f)||jsonb_build_object('indices',indices,
      'compatible',comunas @> jsonb_build_array(jsonb_build_object('cut',"comunaId"))) ORDER BY tipo,id)
      FROM filtradas f JOIN coincidencias USING (coordenadas)),'[]'),
    'comparacion',CASE WHEN $11::boolean THEN sigat_api.comparar_poligonos($10,$2,$3,$1,$4,$5) END
  ) AS data FROM territorio`;

function summarize(rows) {
  const selected = rows.filter((row) => !row.sinFecha);
  const projects = new Set(selected.filter((r) => r.tipo === "proyectos").map((p) => p.id));
  const groups = new Map();
  let presupuesto = 0n, asignado = 0n, pendiente = 0n, asignadoEnSeleccion = 0n;
  let asociadosEnSeleccion = 0n, independientes = 0n;
  for (const row of selected) {
    const amount = BigInt(row.clp);
    const resource = row.tipo === "recursos";
    if (resource) {
      if (row.proyectoId == null) independientes += amount;
      else asociadosEnSeleccion += amount;
      if (projects.has(row.proyectoId)) asignadoEnSeleccion += amount;
    } else {
      const funded = BigInt(row.acumulado);
      presupuesto += amount;
      asignado += funded;
      if (amount > funded) pendiente += amount - funded;
    }
    const dimensions = { tipo: row.tipo, comuna: row.comunaId, area: row.areaId, anio: row.anio, zona: row.zona_id ?? "sin-zona" };
    for (const [dimension, value] of Object.entries(dimensions)) {
      const key = dimension + ":" + value;
      const group = groups.get(key) ?? { dimension, clave: String(value), cantidad: 0, recursos: 0, proyectos: 0, recursosClp: "0", presupuesto: "0" };
      group.cantidad++;
      group[row.tipo]++;
      const field = resource ? "recursosClp" : "presupuesto";
      group[field] = String(BigInt(group[field]) + amount);
      groups.set(key, group);
    }
  }
  const financiamiento = { proyectos: projects.size, recursos: selected.length - projects.size,
    presupuesto: String(presupuesto), asignado: String(asignado), pendiente: String(pendiente),
    asignadoEnSeleccion: String(asignadoEnSeleccion), asociadosEnSeleccion: String(asociadosEnSeleccion),
    independientes: String(independientes) };
  return { cantidad: selected.length, sinFecha: rows.length - selected.length,
    monto: String(asociadosEnSeleccion + independientes), financiamiento, distribucion: [...groups.values()] };
}

function periodReport(rows, { anio = "2027", comparar }) {
  const year = (value) => ({ anio: Number(value), ...summarize(rows.filter((row) => row.anio === Number(value))) });
  return { ...year(anio), ...(comparar && comparar !== anio && { comparacion: year(comparar) }) };
}

function spatialPeriodReport({ filas, fuente, excluidos, comparacion }, complete = false) {
  const valid = filas.filter((r) => r.compatible);
  if (comparacion) {
    function replace(row, records) {
      const { sinFecha, financiamiento, distribucion } = summarize(records);
      return { ...row, sinFecha, financiamiento, areas: distribucion.filter((item) => item.dimension === "area") };
    }
    return { ...comparacion, conjunto: replace(comparacion.conjunto, valid),
      individuales: comparacion.individuales.map((row, i) => replace(row, valid.filter((r) => r.indices.includes(i + 1)))) };
  }
  const registros = valid.filter((r) => !r.sinFecha).slice(0, complete ? valid.length : 100)
    .map(({ tipo, id, nombre, comunaId, areaId, anio, clp, coordenadas }) => ({ tipo, id, nombre, comunaId, areaId, anio, clp, coordenadas }));
  return { ...summarize(valid), fuente, excluidos, registros,
    inconsistencias: filas.filter((r) => !r.compatible && !r.sinFecha).length };
}

module.exports = { periodParams, periodSql, periodReport, spatialPeriodSql, spatialPeriodReport };
