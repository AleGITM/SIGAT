import { updateRouteFilters } from "./routeFilters.js";
import { periodKeys } from "../services/periods.js";

export function dashboardLink({ comuna, provincia, area, subarea, anio, zona, tipo, zoneId, comparison, ...period } = {}) {
  const params = new URLSearchParams();
  if (provincia) params.set("provincia", provincia);
  if (comuna) params.set("comuna", comuna);
  if (area) params.set("area", area);
  if (area && subarea) params.set("subarea", subarea);
  if (anio) params.set("anio", anio);
  if (zona) params.set("zona", zona);
  if (tipo) params.set("tipo", tipo);
  for (const key of periodKeys) if (period[key]) params.set(key, period[key]);
  if (zoneId) params.set("analisis", zoneId);
  if (comparison) params.set("compararSuperficies", "1");
  params.set("origen", "mapa");
  return `/dashboard?${params}`;
}

// La ficha municipal admite clasificación y año, pero no los filtros espaciales.
export function municipalityMapLink({ comuna, area, subarea, anio }, province, mapOrigin) {
  const params = new URLSearchParams(mapOrigin?.split("?")[1]);
  if (params.get("municipio") !== comuna) {
    for (const key of ["provincia", "distrito", "estado", "pestana", "registro", "tipoRegistro"]) params.delete(key);
  }
  const next = updateRouteFilters(params, {
    municipio: comuna, categoria: null, area: comuna && area, subarea: comuna && area && subarea,
    anio: comuna && anio, provincia: province ?? (comuna ? params.get("provincia") : null),
  });
  return next.size ? `/mapa?${next}` : "/mapa";
}
