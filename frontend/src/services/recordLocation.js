import { validCoordinates } from "../utils/geometry.js";

export function locationCoordinates({ longitud, latitud }) {
  if ([longitud, latitud].some((value) => String(value ?? "").trim() === "")) return null;
  const coordinates = [Number(longitud), Number(latitud)];
  return validCoordinates(coordinates) ? coordinates : null;
}

export function proposedLocation(draft) {
  const coordinates = locationCoordinates(draft);
  if (!coordinates) throw new Error("Ingresa coordenadas dentro del rango WGS 84.");
  const link = draft.fuenteUbicacion?.trim();
  if (!link) return { type: "Point", coordinates, verificada: false, fuente: null };
  let source;
  try { source = new URL(link); }
  catch { throw new Error("Ingresa un enlace válido para la fuente."); }
  if (!["http:", "https:"].includes(source.protocol)) throw new Error("La fuente debe ser un enlace HTTP o HTTPS.");
  return { type: "Point", coordinates, verificada: false, fuente: source.href };
}

export function investmentLocationFields(draft) {
  const { coordinates: [longitud, latitud], fuente } = proposedLocation(draft);
  return { tipo: "propuesta", latitud, longitud, ...(fuente && { fuente }) };
}
