import { regionBounds } from "../data/territory.js";

export function proposedLocation({ longitud, latitud, fuenteUbicacion }) {
  const [[south, west], [north, east]] = regionBounds;
  const coordinates = [Number(longitud), Number(latitud)];
  const [lng, lat] = coordinates;
  if (String(longitud ?? "").trim() === "" || String(latitud ?? "").trim() === ""
    || !Number.isFinite(lng) || !Number.isFinite(lat) || lng < west || lng > east || lat < south || lat > north) {
    throw new Error("Ingresa coordenadas dentro del encuadre de O’Higgins.");
  }
  let source;
  try { source = new URL(fuenteUbicacion); }
  catch { throw new Error("Ingresa el enlace de la fuente."); }
  if (!["http:", "https:"].includes(source.protocol)) throw new Error("La fuente debe ser un enlace HTTP o HTTPS.");
  return { type: "Point", coordinates, verificada: false, fuente: source.href };
}
