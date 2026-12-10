import { getRecordPoint, municipalities } from "../data/territory.js";
import { sumClp } from "../utils/clp.js";
import { pointInGeometry } from "../utils/geometry.js";

export const investmentTypes = { recursos: "Recursos", proyectos: "Proyectos" };

export function territorialRecords(data, { includeCancelled = false } = {}) {
  const codes = new Set(municipalities.map((item) => item.id));
  return [
    ...data.recursos.map((record) => ({ ...record, kind: "recursos", key: `r-${record.id}`, monto: record.monto_asignado })),
    ...data.proyectos.map((record) => ({ ...record, kind: "proyectos", key: `p-${record.id}`, monto: record.presupuesto })),
  ].filter((record) => codes.has(record.comunaId) && (includeCancelled || record.estado !== "Cancelado"));
}

export function recordsInGeometry(records, geometry) {
  return records.filter((record) => {
    const point = getRecordPoint(record);
    return point && pointInGeometry(point, geometry);
  });
}

export function summarizeRecords(records) {
  return ["recursos", "proyectos"].flatMap((kind) => {
    const entries = records.filter((record) => record.kind === kind);
    return entries.length ? [{ kind, count: entries.length, amount: sumClp(entries, "monto") }] : [];
  });
}

export function filterTerritorialRecords(records, filters) {
  return records.filter((record) => (!filters.comuna || record.comunaId === filters.comuna)
    && (!filters.area || String(record.categoria_id) === String(filters.area))
    && (!filters.anio || String(record.anio) === String(filters.anio))
    && (!filters.zona || String(record.zona_id) === String(filters.zona)));
}
