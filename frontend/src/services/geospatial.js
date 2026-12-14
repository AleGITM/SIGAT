import { periodKeys } from "./periods.js";
import { api } from "./api.js";

function filteredPath(path, filters) {
  const params = new URLSearchParams();
  for (const key of ["comuna", "area", "subarea", "anio", "zona", "tipo", "provincia", "detalle", "capas", ...periodKeys]) {
    if (filters[key]) params.set(key, filters[key]);
  }
  return params.size ? `${path}?${params}` : path;
}

function isSource(source) {
  return typeof source?.url === "string" && typeof source.titulo === "string";
}

function hasAmounts(data, fields) {
  return fields.every((key) => typeof data?.[key] === "string" && /^-?\d+$/.test(data[key]));
}

function hasFunding(funding) {
  return Number.isInteger(funding?.recursos) && Number.isInteger(funding.proyectos)
    && hasAmounts(funding, ["presupuesto", "asignado", "pendiente", "asignadoEnSeleccion", "asociadosEnSeleccion", "independientes"]);
}

function hasDistribution(row) {
  return hasAmounts(row, ["recursosClp", "presupuesto"]);
}

function requireSpatialResult(data, valid, message) {
  if (!valid(data)) throw new Error(message);
  return data;
}

const comparisonRow = (row) => hasFunding(row?.financiamiento) && Array.isArray(row.areas) && row.areas.every(hasDistribution);

export const geospatial = {
  identify([longitud, latitud], signal) {
    return api(`/territorio/punto?${new URLSearchParams({ longitud, latitud })}`, { signal });
  },
  measureArea(geometries, signal) {
    return api("/territorio/superficie", { method: "POST", body: { geometries }, signal });
  },
  async measureCoverage(geometries, signal) {
    const data = await geospatial.measureArea(geometries, signal);
    return requireSpatialResult(data, (value) => Number.isFinite(value?.perimetroMetros)
      && Array.isArray(value.comunas) && Array.isArray(value.distritos)
      && isSource(value.fuente) && isSource(value.fuenteDistrital),
    "La respuesta no incluye el perímetro o la cobertura distrital. Verifica que el servidor tenga aplicada la migración V024.");
  },
  nearby(centro, radioMetros, signal) {
    return api("/territorio/proximidad", { method: "POST", body: { centro, radioMetros }, signal });
  },
  async analyze({ geometries, filters }, signal) {
    const data = await api(filteredPath("/dashboard/analisis-territorial", filters), { method: "POST", body: { geometries }, signal });
    return requireSpatialResult(data, (value) => isSource(value?.fuente) && hasFunding(value.financiamiento)
      && (filters?.capas !== "areas" || (Array.isArray(value.areasPorPoligono)
        && value.areasPorPoligono.length === geometries.length
        && value.areasPorPoligono.every((ids) => Array.isArray(ids) && ids.every(Number.isInteger))))
      && Array.isArray(value.distribucion) && value.distribucion.every(hasDistribution)
      && Array.isArray(value.registros) && value.registros.every((record) => hasAmounts(record, ["clp"])
        && Array.isArray(record.coordenadas) && record.coordenadas.length === 2 && record.coordenadas.every(Number.isFinite)),
    "La respuesta del análisis territorial está incompleta. Verifica que el servidor tenga aplicada la migración V023.");
  },
  async compare({ geometries, filters }, signal) {
    const data = await api(filteredPath("/dashboard/comparacion-territorial", filters), { method: "POST", body: { geometries }, signal });
    return requireSpatialResult(data, (value) => Array.isArray(value?.individuales)
      && value.individuales.length === geometries.length && value.individuales.every(comparisonRow) && comparisonRow(value.conjunto),
    "La respuesta de la comparación está incompleta. Verifica que el servidor tenga aplicada la migración V025.");
  },
  readInvestment(tipo, id, signal) {
    return api(`/inversiones/${tipo}/${id}`, { signal });
  },
  measureDistance(inicio, termino, signal) {
    return api("/territorio/distancia", { method: "POST", body: { inicio, termino }, signal });
  },
};
