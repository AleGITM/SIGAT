import { communeName } from "../data/territory.js";
import { normalizeText } from "../utils/normalizeText.js";

const unassigned = { value: "sin-zona", label: "Sin zona asignada" };

export const unassignedZoneScope = "«Sin zona asignada» reúne recursos sin asignación y proyectos, para los que la zona no aplica.";

function zoneDisplayLabel(zone, zones) {
  const name = normalizeText(zone.nombre);
  const homonym = zones.some((other) => String(other.id) !== String(zone.id) && normalizeText(other.nombre) === name);
  const territory = homonym ? ` · ${zone.comunaId ? communeName(zone.comunaId) : "Referencia general"}` : "";
  return zone.nombre + territory + (zone.activa === false ? " (inactiva)" : "");
}

export function localZoneKey(id) {
  return id == null || id === "" ? unassigned.value : String(id);
}

export function localZoneLabel(id, zones = []) {
  const key = localZoneKey(id);
  if (key === unassigned.value) return unassigned.label;
  const zone = zones.find((entry) => String(entry.id) === key);
  return zone ? zoneDisplayLabel(zone, zones) : `Zona #${key}`;
}

export function localZoneOptions(zones) {
  return [unassigned, ...zones.map((zone) => ({ value: String(zone.id), label: zoneDisplayLabel(zone, zones) }))];
}
