import { getRecordPoint, municipalities } from "../data/territory.js";
import { compactClp, sumClp } from "../utils/clp.js";
import { filterTerritorialRecords, recordsInGeometry, territorialRecords } from "./territorialAnalysis.js";

export function buildDashboardAnalysis(data, filters = {}, zones = [], regionalRecords = territorialRecords(data)) {
  const zone = filters.analisis ? zones.find((item) => item.id === filters.analisis) : null;
  const missingZone = Boolean(filters.analisis && !zone);
  const eligible = missingZone || (filters.region && filters.region !== "06")
    ? [] : filterTerritorialRecords(regionalRecords, filters);
  const records = zone ? recordsInGeometry(eligible, zone.geometry) : eligible;
  const unlocated = zone ? eligible.filter((item) => !getRecordPoint(item)).length : 0;
  const indicator = ["monto", "presupuesto", "registros"].includes(filters.indicador) ? filters.indicador : "monto";
  const entries = records.filter((record) => indicator === "registros" || record.kind === (indicator === "monto" ? "recursos" : "proyectos"));
  const groupings = ["area", "comuna", "anual", ...(entries.some((item) => data.zonas.some((zone) => zone.id === item.zona_id)) ? ["zona"] : [])];
  const grouping = groupings.includes(filters.vista) ? filters.vista : "area";
  const groups = new Map();
  for (const record of entries) {
    const id = grouping === "comuna" ? record.comunaId : grouping === "anual" ? String(record.anio) : grouping === "zona" ? record.zona_id : record.categoria_id;
    if (id == null) continue;
    const area = data.areas.find((item) => item.id === record.categoria_id);
    const name = grouping === "comuna" ? municipalities.find((item) => item.id === id)?.nombre : grouping === "anual" ? id : grouping === "zona" ? data.zonas.find((item) => item.id === id)?.nombre : area?.nombre;
    if (!name) continue;
    const group = groups.get(id) ?? { id, nombre: name, value: 0n, count: 0, color: grouping === "area" ? area.color : "#167d8d" };
    group.count++;
    group.value += indicator === "registros" ? 1n : BigInt(record.monto);
    groups.set(id, group);
  }
  const chartGroups = [...groups.values()].filter((group) => group.value > 0n)
    .sort((a, b) => grouping === "anual" ? Number(a.id) - Number(b.id) : Number(b.value > a.value) - Number(b.value < a.value))
    .map((group) => ({ ...group, value: compactClp(group.value) }));
  const resourceRecords = records.filter((item) => item.kind === "recursos");
  const projects = records.filter((item) => item.kind === "proyectos");
  const totalResource = sumClp(resourceRecords, "monto");
  const totalProject = sumClp(projects, "monto");
  return { records, entries, indicator, grouping, groupings, unlocated, groups: chartGroups, missingZone, zone, resourceRecords, projects, totalResource, totalProject };
}
