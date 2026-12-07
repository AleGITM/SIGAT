const { required: r, optional: o, text, integer, numeric, oneOf, isCut } = require("./request");
const { ROLES } = require("../config/permissions");
const { validPassword } = require("../services/auth.service");

const positive = numeric(integer(1));
const year = numeric(integer(1900, 2100));
const priority = oneOf("Alta", "Media", "Baja");
const projectStatus = oneOf("En formulación", "En ejecución", "Finalizado", "Suspendido");
const role = oneOf(...Object.values(ROLES));
const bool = (value) => typeof value === "boolean";
const optionalDate = (value) => {
  if (value === null) return true;
  if (typeof value !== "string" || !/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const officialId = { id: r(positive) };
const communeParams = { comunaId: r(isCut) };
const districtParams = { codigo: r((value) => /^\d{6,7}$/.test(value)) };
const userParams = { id: r((value) => /^[a-zA-Z0-9_-]{1,80}$/.test(value)) };
const subareaParams = { ...officialId, subareaId: r((value) => /^[a-z0-9-]{1,80}$/.test(value)) };
const commonQuery = { comuna: o(isCut), area: o(positive), anio: o(year) };
const list = { ...commonQuery, buscar: o(text(160)), prioridad: o(priority) };
const resourceQuery = { ...list, zona: o(positive), estado: o(oneOf("Activo", "Cancelado")) };
const projectQuery = { ...list, estado: o(projectStatus) };

// Encuadre de la capa comunal oficial usada por el frontend.
const [west, south, east, north] = [-72.05754075199997, -35.00519857199998, -70.00924489699997, -33.85068588099995];

function polygon(geometry) {
  if (!geometry || geometry.type !== "Polygon" || Object.hasOwn(geometry, "crs")
    || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) return false;
  let count = 0;
  return geometry.coordinates.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4 || (count += ring.length) > 5000) return false;
    if (!ring.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
      && point[0] >= west && point[0] <= east && point[1] >= south && point[1] <= north)) return false;
    const [x, y] = ring[0];
    const [lastX, lastY] = ring.at(-1);
    return x === lastX && y === lastY && Math.abs(ring.slice(1).reduce((sum, [bx, by], i) =>
      sum + ring[i][0] * by - bx * ring[i][1], 0)) > 1e-12;
  });
}

const record = {
  nombre: r(text(160)),
  descripcion: o((value) => typeof value === "string" && value.length <= 10000),
  comunaId: r(isCut),
  categoria_id: r(integer(1)),
  subareaId: r((value) => typeof value === "string" && /^[a-z0-9-]{1,80}$/.test(value)),
  anio: r(integer(1900, 2100)),
  prioridad: r(priority),
};

module.exports = {
  officialId, communeParams, districtParams, userParams, subareaParams, resourceQuery, projectQuery,
  login: { email: r((value) => text(254)(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())), password: r(validPassword) },
  municipalityQuery: { buscar: o(text(160)), provincia: o(oneOf("Cachapoal", "Cardenal Caro", "Colchagua")) },
  municipalityRecordsQuery: { area: o(positive), anio: o(year), estado: o((value) => projectStatus(value) || ["Activo", "Cancelado"].includes(value)) },
  usersQuery: { buscar: o(text(160)), rol: o(role) },
  areasQuery: { buscar: o(text(160)), estado: o(oneOf("true", "false")) },
  zonesQuery: { buscar: o(text(160)), tipo: o(oneOf("URBANO", "RURAL", "MIXTO")) },
  cancellationsQuery: { comuna: o(isCut), estado: o(oneOf("Pendiente", "Aprobada", "Rechazada")) },
  resource: { ...record, monto_asignado: r(integer(0)), zona_id: r(integer(1)) },
  project: { ...record, presupuesto: r(integer(0)), estado: r(projectStatus), fechaInicio: o(optionalDate), fechaTermino: o(optionalDate) },
  cancellation: { justificacion: r(text(4000)) },
  review: { aprobada: r(bool), resolucion: r(text(4000)) },
  areaActive: { activa: r(bool) },
  dashboardQuery: {
    ...commonQuery, region: o(oneOf("06")), zona: o(positive),
    indicador: o(oneOf("monto", "presupuesto", "registros")), vista: o(oneOf("area", "comuna", "anual", "zona")),
  },
  spatialAnalysis: { geometry: r(polygon) },
  reportQuery: { ...commonQuery, comparar: o(year) },
};
