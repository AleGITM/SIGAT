const { HttpError } = require("../middleware/http");

function periodParams({ periodicidad = "anual", anio = "2027", mes, trimestre, semestre, comuna, area, subarea, zona, tipo, comparar, provincia }) {
  if ((periodicidad === "mensual") !== (mes !== undefined)
    || (periodicidad === "trimestral") !== (trimestre !== undefined)
    || (periodicidad === "semestral") !== (semestre !== undefined)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Selecciona solo el mes, trimestre o semestre correspondiente a la periodicidad.");
  }
  if (anio === "todos" && (periodicidad !== "anual" || comparar)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Selecciona un año para subdividir o comparar períodos.");
  }
  if (subarea && !area) {
    throw new HttpError(400, "VALIDATION_ERROR", "Selecciona el área de inversión de la subárea.");
  }
  const width = semestre ? 6 : trimestre ? 3 : 1;
  const index = semestre ?? trimestre ?? mes;
  const first = index ? (Number(index) - 1) * width + 1 : null;
  return [anio === "todos" ? null : anio, comuna ?? null, area ?? null, zona === "sin-zona" ? 0 : zona ?? null,
    tipo ?? null, first, first ? first + width - 1 : null, comparar ?? null, provincia ?? null, subarea ?? null];
}

// Un registro por inversión. La cobertura usa todos los vínculos activos del
// proyecto, independientemente del período o la superficie del recurso.
const scope = `
  WITH inversiones AS (
    SELECT 'recursos' AS tipo,r.id,r.nombre,r."comunaId",r.categoria_id AS "areaId",r."subareaId",r.anio,
      r.zona_id,r.monto_asignado::text AS clp,r."fechaAsignacion" AS fecha,
      r.ubicacion->'coordinates' AS coordenadas,v."proyectoId",NULL::text AS acumulado
    FROM sigat_api.recursos r LEFT JOIN sigat_api.proyecto_recursos v ON v."recursoId"=r.id
    WHERE r.estado='Activo'
    UNION ALL
    SELECT 'proyectos',p.id,p.nombre,p."comunaId",p.categoria_id,p."subareaId",p.anio,NULL,p.presupuesto::text,
      p."fechaPresupuestaria",p.ubicacion->'coordinates',NULL,coalesce(f.acumulado,0)::text
    FROM sigat_api.proyectos p LEFT JOIN (
      SELECT v."proyectoId",sum(r.monto_asignado) AS acumulado
      FROM sigat_api.proyecto_recursos v
      JOIN sigat_api.recursos r ON r.id=v."recursoId" AND r.estado='Activo'
      GROUP BY v."proyectoId"
    ) f ON f."proyectoId"=p.id
    WHERE p.estado<>'Cancelado'
  ), filtradas AS (
    SELECT *, ($6::int IS NOT NULL AND fecha IS NULL) AS "sinFecha"
    FROM inversiones WHERE ($1::int IS NULL OR anio IN ($1::int,$8::int))
      AND ($9::text IS NULL OR left("comunaId",3)=$9)
      AND ($2::text IS NULL OR "comunaId"=$2) AND ($3::bigint IS NULL OR "areaId"=$3)
      AND ($10::text IS NULL OR "subareaId"=$10)
      AND ($4::bigint IS NULL OR coalesce(zona_id,0)=$4) AND ($5::text IS NULL OR tipo=$5)
      AND ($6::int IS NULL OR fecha IS NULL OR extract(month FROM fecha) BETWEEN $6 AND $7::int)
  )`;

// La cartera, el análisis y su detalle pueden leerse en momentos distintos.
// La huella se calcula en la misma sentencia que los datos. V018 incrementa
// la versión en cada edición. Los vínculos también pueden cambiar por separado.
const portfolioRevisionSql = `encode(sha256(convert_to(concat(
  'r', (SELECT string_agg(id || ':' || version, ',' ORDER BY id) FROM sigat_api.recursos),
  '|p', (SELECT string_agg(id || ':' || version, ',' ORDER BY id) FROM sigat_api.proyectos),
  '|v', (SELECT string_agg("proyectoId" || ':' || "recursoId", ',' ORDER BY "proyectoId","recursoId")
         FROM sigat_api.proyecto_recursos)
), 'UTF8')), 'hex')`;

const periodSql = scope + `
  SELECT coalesce(jsonb_agg(f ORDER BY tipo,id),'[]') AS data FROM filtradas f`;

// V031 clasifica los identificadores filtrados con las geometrías originales
// de PostGIS. Las coordenadas de la vista pública solo se usan en la salida.
const spatialPeriodSql = scope + `,
  territorio AS MATERIALIZED (SELECT sigat_api.medir_superficie($11::jsonb) AS datos),
  coincidencias AS (
    SELECT * FROM sigat_api.pertenencia_espacial($11,$12::boolean OR $13::boolean,
      ARRAY(SELECT id FROM filtradas WHERE tipo='recursos' AND coordenadas IS NOT NULL),
      ARRAY(SELECT id FROM filtradas WHERE tipo='proyectos' AND coordenadas IS NOT NULL))
  )
  SELECT jsonb_build_object('revisionCartera',${portfolioRevisionSql},'fuente',datos->'fuente',
    'excluidos',(SELECT count(*) FROM filtradas WHERE NOT "sinFecha" AND coordenadas IS NULL
      AND datos->'comunas' @> jsonb_build_array(jsonb_build_object('cut',"comunaId"))),
    'filas',coalesce((SELECT jsonb_agg(to_jsonb(f)||jsonb_build_object('indices',indices,
      'compatible',compatible) ORDER BY tipo,id)
      FROM filtradas f JOIN coincidencias USING (tipo,id)),'[]'),
    'comparacion',CASE WHEN $12::boolean THEN sigat_api.comparar_poligonos($11,$2,$3,$1,$4,$5) END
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
  if (anio === "todos") return { anio, ...summarize(rows) };
  const year = (value) => ({ anio: Number(value), ...summarize(rows.filter((row) => row.anio === Number(value))) });
  return { ...year(anio), ...(comparar && comparar !== anio && { comparacion: year(comparar) }) };
}

function spatialPeriodReport({ revisionCartera, filas, fuente, excluidos, comparacion }, complete = false, layerCount = 0) {
  const valid = filas.filter((r) => r.compatible);
  if (comparacion) {
    function replace(row, records) {
      const { sinFecha, financiamiento, distribucion } = summarize(records);
      return { ...row, sinFecha, financiamiento, areas: distribucion.filter((item) => item.dimension === "area") };
    }
    return { ...comparacion, revisionCartera, conjunto: replace(comparacion.conjunto, valid.filter((r) => r.indices.includes(0))),
      individuales: comparacion.individuales.map((row, i) => replace(row, valid.filter((r) => r.indices.includes(i + 1)))) };
  }
  // V031 distingue la unión (0) de cada superficie (1..n), incluso en
  // bordes de huecos. El detalle paginado no determina las áreas del mapa.
  const areas = Array.from({ length: layerCount }, () => new Set());
  if (layerCount) {
    for (const row of valid) {
      if (row.sinFecha) continue;
      for (const index of row.indices) if (index > 0) areas[index - 1].add(row.areaId);
    }
  }
  const union = layerCount ? valid.filter((row) => row.indices.includes(0)) : valid;
  const registros = union.filter((r) => !r.sinFecha).slice(0, complete ? union.length : 100)
    .map(({ tipo, id, nombre, comunaId, areaId, subareaId, anio, clp, coordenadas }) => ({ tipo, id, nombre, comunaId, areaId, subareaId, anio, clp, coordenadas }));
  return { ...summarize(union), revisionCartera, fuente, excluidos, registros,
    ...(layerCount && { areasPorPoligono: areas.map((ids) => [...ids]) }),
    inconsistencias: filas.filter((r) => !r.compatible && !r.sinFecha && (!layerCount || r.indices.includes(0))).length };
}

module.exports = { portfolioRevisionSql, periodParams, periodSql, periodReport, spatialPeriodSql, spatialPeriodReport };
