import { canonicalDistrictCode } from "./districts.js";
import { communeOptions, provinces } from "./territorialOptions.js";
import { investmentTypes } from "./territorialAnalysis.js";
import { periodKeys, readPeriod } from "./periods.js";
import { readAnalysisFilters } from "./analysisStore.js";
import { reportYears } from "./reporting.js";

// Los enlaces guardados y la navegación del navegador no pasan por los selectores.
export function analysisFilterChanges(key, params, data) {
  const changes = {};
  const map = key === "mapa-regional";
  const provinceKey = map ? "provinciaAnalisis" : "provincia";
  const province = params.get(provinceKey);
  const commune = params.get("comuna");
  const validProvince = provinces.some(([code]) => code === province);
  if (province && !validProvince) changes[provinceKey] = null;
  if (commune && (!communeOptions.some(({ value }) => value === commune)
    || (validProvince && !commune.startsWith(province)))) changes.comuna = null;

  // En el mapa la comuna de la capa distrital es independiente del filtro del análisis.
  const parent = map ? params.get("municipio") : commune;
  const district = canonicalDistrictCode(params.get("distrito"));
  const districtFilter = map || (key === "reportes" && !params.has("analisis") && changes.comuna !== null);
  if (district && (!districtFilter || !parent || district.padStart(7, "0").slice(0, 5) !== parent)) {
    changes.distrito = null;
  } else if (district && district !== params.get("distrito")) {
    changes.distrito = district;
  }

  const area = params.get("area") ?? params.get("categoria");
  if (area && data.areas.length && !data.areas.some(({ id }) => String(id) === area)) {
    Object.assign(changes, { area: null, categoria: null, subarea: null });
  }
  if (params.has("tipo") && !Object.hasOwn(investmentTypes, params.get("tipo"))) changes.tipo = null;

  const period = readPeriod(params, true);
  for (const name of periodKeys) {
    const value = period[name] ?? null;
    if (params.get(name) !== value) changes[name] = value;
  }
  if (params.has("anio") || period.periodicidad) {
    const year = period.anio || "todos";
    if (params.get("anio") !== year) changes.anio = year;
  }
  if (key === "reportes" && params.has("comparar") && !data.portfolioLoading && !data.portfolioError
      && !Object.keys(changes).length) {
    const filters = readAnalysisFilters(params);
    const comparison = params.get("comparar");
    if (!filters.anio || comparison === filters.anio || !reportYears(data, filters).includes(comparison)) {
      changes.comparar = null;
    }
  }
  return changes;
}
