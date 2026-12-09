import { api } from "./api.js";

export const geospatial = {
  identify([longitud, latitud], signal) {
    return api(`/territorio/punto?${new URLSearchParams({ longitud, latitud })}`, { signal });
  },
  measureArea(geometries, signal) {
    return api("/territorio/superficie", { method: "POST", body: { geometries }, signal });
  },
  measureDistance(inicio, termino, signal) {
    return api("/territorio/distancia", { method: "POST", body: { inicio, termino }, signal });
  },
};
