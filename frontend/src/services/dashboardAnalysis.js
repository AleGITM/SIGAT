import { municipalities } from "../data/territory.js";
import { recordsInGeometry, territorialRecords } from "./territorialAnalysis.js";

export function buildDashboardAnalysis(data, filters = {}, zones = [], regionalRecords = territorialRecords(data)) {
  const zone = filters.analisis ? zones.find((item) => item.id === filters.analisis) : null;
  const missingZone = Boolean(filters.analisis && !zone);
  let records = missingZone || (filters.region && filters.region !== "06") ? [] : regionalRecords;
  if (zone) records = recordsInGeometry(records, zone.geometry);
  records = records.filter((record) => (!filters.comuna || record.comunaId === filters.comuna)
    && (!filters.area || String(record.categoria_id) === String(filters.area))
    && (!filters.anio || String(record.anio) === String(filters.anio))
    && (!filters.zona || String(record.zona_id) === String(filters.zona)));
  const indicator = ["monto", "presupuesto", "registros"].includes(filters.indicador) ? filters.indicador : "monto";
  const entries = records.filter((record) => indicator === "registros" || record.kind === (indicator === "monto" ? "recursos" : "proyectos"));
  const grouping = ["area", "comuna", "anual", "zona"].includes(filters.vista) ? filters.vista : "area";
  const groups = new Map();
  for (const record of entries) {
    const id = grouping === "comuna" ? record.comunaId : grouping === "anual" ? String(record.anio) : grouping === "zona" ? record.zona_id : record.categoria_id;
    if (id == null) continue;
    const area = data.areas.find((item) => item.id === record.categoria_id);
    const name = grouping === "comuna" ? municipalities.find((item) => item.id === id)?.nombre : grouping === "anual" ? id : grouping === "zona" ? data.zonas.find((item) => item.id === id)?.nombre : area?.nombre;
    if (!name) continue;
    const group = groups.get(id) ?? { id, nombre: name, value: 0, count: 0, color: grouping === "area" ? area.color : "#167d8d" };
    group.count++;
    group.value += indicator === "registros" ? 1 : record.monto;
    groups.set(id, group);
  }
  const chartGroups = [...groups.values()].filter((group) => group.value > 0).sort((a, b) => grouping === "anual" ? Number(a.id) - Number(b.id) : b.value - a.value);
  const resourceRecords = records.filter((item) => item.kind === "recursos");
  const projects = records.filter((item) => item.kind === "proyectos");
  const totalResource = resourceRecords.reduce((sum, item) => sum + item.monto, 0);
  const totalProject = projects.reduce((sum, item) => sum + item.monto, 0);
  return { records, entries, indicator, grouping, groups: chartGroups, missingZone, zone, resourceRecords, projects, totalResource, totalProject };
}
