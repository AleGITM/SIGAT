import { validCoordinates } from "../utils/geometry.js";
import catalog from "./territory/municipalities.json" with { type: "json" };
import metadata from "./territory/metadata.json" with { type: "json" };

export const municipalities = catalog;
export const regionMetadata = metadata;
export const communes = catalog.map(({ id, nombre, municipalidad, provincia }) => ({ id, nombre, municipalidad, provincia }));
export const regionBounds = [[metadata.bbox[1], metadata.bbox[0]], [metadata.bbox[3], metadata.bbox[2]]];

export function getMunicipalBuildingPoint(municipality) {
  const building = municipality?.edificio;
  return building?.tipo === "edificio-municipal" && building.estado === "verificado-en-fuente" && validCoordinates(building.coordinates) ? building.coordinates : null;
}

// La posición de un registro nunca se deriva del edificio de su municipalidad.
// Contrato preparado para la API: GeoJSON Point + procedencia comprobable.
export function getRecordPoint(record) {
  const location = record?.ubicacion;
  return location?.type === "Point" && location.verificada === true && /^https?:\/\//i.test(location.fuente ?? "") && validCoordinates(location.coordinates) ? location.coordinates : null;
}

export const communeName = (id) => communes.find((comuna) => comuna.id === id)?.nombre ?? "Ámbito regional";
export const municipalityName = (id) => communes.find((comuna) => comuna.id === id)?.municipalidad ?? "Sin municipalidad asignada";
