import { localZoneKey } from "./localZones.js";
import { municipalities } from "../data/territory.js";
import { sumClp } from "../utils/clp.js";

export const investmentTypes = { recursos: "Recursos", proyectos: "Proyectos" };

export function territorialRecords(data, { includeCancelled = false } = {}) {
  const codes = new Set(municipalities.map((item) => item.id));
  return [
    ...data.recursos.map((record) => ({ ...record, kind: "recursos", key: `r-${record.id}`, monto: record.monto_asignado })),
    ...data.proyectos.map((record) => ({ ...record, kind: "proyectos", key: `p-${record.id}`, monto: record.presupuesto })),
  ].filter((record) => codes.has(record.comunaId) && (includeCancelled || record.estado !== "Cancelado"));
}

export function summarizeRecords(records) {
  return ["recursos", "proyectos"].flatMap((kind) => {
    const entries = records.filter((record) => record.kind === kind);
    return entries.length ? [{ kind, count: entries.length, amount: sumClp(entries, "monto") }] : [];
  });
}

export function matchesClassification(record, { area, subarea }) {
  return (!area || String(record.categoria_id) === String(area))
    && (!subarea || record.subareaId === subarea);
}

export function matchesTerritory(record, filters) {
  const { comuna, provincia, zona, tipo } = filters;
  const kind = record.kind ?? ("monto_asignado" in record ? "recursos" : "proyectos");
  return record.estado !== "Cancelado" && (!tipo || kind === tipo)
    && (!provincia || record.comunaId.startsWith(provincia))
    && (!comuna || record.comunaId === comuna)
    && matchesClassification(record, filters)
    && (!zona || localZoneKey(record.zona_id) === String(zona));
}

export function filterTerritorialRecords(records, filters) {
  return records.filter((record) => matchesTerritory(record, filters)
    && (!filters.anio || filters.anio === "todos" || String(record.anio) === String(filters.anio)));
}
