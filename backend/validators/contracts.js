const { required: r, optional: o, text, integer, numeric, oneOf, isCut } = require("./request");
const { ROLES } = require("../config/permissions");
const { validPassword } = require("../services/auth.service");

const zoneId = integer(1);
const positive = numeric(zoneId);
const zoneFilter = (value) => value === "sin-zona" || positive(value);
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

const financialDate = r((value) => value !== null && optionalDate(value));
const officialId = { id: r(positive) };
const communeParams = { comunaId: r(isCut) };
const districtEdition = { anio: o(oneOf("2017", "2024")) };
const districtParams = { codigo: r((value) => /^\d{6,7}$/.test(value)) };
const subarea = (value) => typeof value === "string" && /^[a-z0-9-]{1,80}$/.test(value);
const commonQuery = { comuna: o(isCut), area: o(positive), anio: o(year) };
const periodQuery = { ...commonQuery, zona: o(zoneFilter), periodicidad: o(oneOf("anual", "mensual", "trimestral", "semestral")),
  mes: o(numeric(integer(1, 12))), trimestre: o(numeric(integer(1, 4))), semestre: o(numeric(integer(1, 2))) };
const analysisFilters = { ...periodQuery, subarea: o(subarea), provincia: o(oneOf("061", "062", "063")), tipo: o(oneOf("recursos", "proyectos")),
  anio: o((value) => value === "todos" || year(value)) };

function location(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some((key) => !["tipo", "latitud", "longitud", "fuente"].includes(key))
    || value.tipo !== "propuesta" || !Number.isFinite(value.latitud) || Math.abs(value.latitud) > 90
    || !Number.isFinite(value.longitud) || Math.abs(value.longitud) > 180) return false;
  return value.fuente == null || locationSource(value.fuente);
}

function locationSource(value) {
  if (typeof value !== "string" || value.length > 2048 || /\s/.test(value)) return false;
  try { return ["http:", "https:"].includes(new URL(value).protocol) && /^https?:\/\//.test(value); }
  catch { return false; }
}

const record = {
  nombre: r(text(160)),
  descripcion: o((value) => typeof value === "string" && value.length <= 10000),
  comunaId: r(isCut),
  categoria_id: r(integer(1)),
  subareaId: r(subarea),
  anio: r(integer(2027, 2100)),
  prioridad: r(priority),
  ubicacion: o(location),
};

module.exports = {
  verifyLocation: { version: r(integer(1)), fuente: r(locationSource) },
  financialDate,
  financialDateChange: o(optionalDate),
  locationChange: o((value) => value === null || location(value)),
  officialId, communeParams, districtParams,
  passwordChange: { actual: r(validPassword), nueva: r((value) => validPassword(value) && Array.from(value).length >= 12) },
  login: { email: r((value) => text(254)(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())), password: r(validPassword) },
  municipalityQuery: { buscar: o(text(160)), provincia: o(oneOf("Cachapoal", "Cardenal Caro", "Colchagua")) },
  usersQuery: { buscar: o(text(160)), rol: o(role) },
  areasQuery: { buscar: o(text(160)), estado: o(oneOf("true", "false")) },
  districtEdition,
  zonesQuery: { ...districtEdition, comuna: o(isCut), buscar: o(text(160)), tipo: o(oneOf("URBANO", "RURAL", "MIXTO")), geometria: o(oneOf("true", "false")) },
  resource: { ...record, fechaAsignacion: financialDate, monto_asignado: r(integer(0)), zona_id: o((value) => value === null || zoneId(value)) },
  project: { ...record, fechaPresupuestaria: financialDate, presupuesto: r(integer(0)), estado: r(projectStatus), fechaInicio: o(optionalDate), fechaTermino: o(optionalDate) },
  review: { aprobada: r(bool), resolucion: r(text(4000)) },
  areaActive: { activa: r(bool) },
  dashboardQuery: {
    ...analysisFilters, region: o(oneOf("06")),
    indicador: o(oneOf("monto", "presupuesto", "registros")), vista: o(oneOf("area", "comuna", "anual", "zona")),
  },
  spatialFilters: { ...commonQuery, zona: o(zoneFilter), tipo: o(oneOf("recursos", "proyectos")) },
  spatialPeriodQuery: analysisFilters,
  reportQuery: { ...analysisFilters, comparar: o(year) },
};
