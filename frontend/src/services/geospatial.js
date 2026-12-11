import { api } from "./api.js";

function filteredPath(path, filters) {
  const params = new URLSearchParams();
  for (const key of ["comuna", "area", "anio", "zona", "tipo"]) {
    if (filters[key]) params.set(key, filters[key]);
  }
  return params.size ? `${path}?${params}` : path;
}

export const geospatial = {
  identify([longitud, latitud], signal) {
    return api(`/territorio/punto?${new URLSearchParams({ longitud, latitud })}`, { signal });
  },
  measureArea(geometries, signal) {
    return api("/territorio/superficie", { method: "POST", body: { geometries }, signal });
  },
  nearby(centro, radioMetros, signal) {
    return api("/territorio/proximidad", { method: "POST", body: { centro, radioMetros }, signal });
  },
  analyze({ geometries, filters }, signal) {
    return api(filteredPath("/dashboard/analisis-territorial", filters), { method: "POST", body: { geometries }, signal });
  },
  compare({ geometries, filters }, signal) {
    return api(filteredPath("/dashboard/comparacion-territorial", filters), { method: "POST", body: { geometries }, signal });
  },
  readInvestment(tipo, id, signal) {
    return api(`/inversiones/${tipo}/${id}`, { signal });
  },
  measureDistance(inicio, termino, signal) {
    return api("/territorio/distancia", { method: "POST", body: { inicio, termino }, signal });
  },
};
