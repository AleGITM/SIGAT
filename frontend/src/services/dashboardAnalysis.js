import { financialDate, inPeriod, isSubannual } from "./periods.js";
import { localZoneKey, localZoneLabel } from "./localZones.js";
import { municipalities } from "../data/territory.js";
import { compactClp, sumClp } from "../utils/clp.js";
import { filterTerritorialRecords, territorialRecords } from "./territorialAnalysis.js";

export function buildDashboardAnalysis(data, filters = {}, regionalRecords = territorialRecords(data)) {
  const scoped = filters.region && filters.region !== "06" ? [] : filterTerritorialRecords(regionalRecords, filters);
  const records = scoped.filter((record) => inPeriod(record, filters));
  const sinFecha = isSubannual(filters) ? scoped.filter((record) => !financialDate(record)).length : 0;
  const indicator = filters.indicador === "registros" ? "registros"
    : filters.tipo === "proyectos" || (!filters.tipo && filters.indicador === "presupuesto") ? "presupuesto" : "monto";
  const entries = records.filter((record) => indicator === "registros" || record.kind === (indicator === "monto" ? "recursos" : "proyectos"));
  const groupings = ["area", "comuna", "anual", "zona"];
  const grouping = groupings.includes(filters.vista) ? filters.vista : "area";
  const groups = new Map();
  for (const record of entries) {
    const id = grouping === "comuna" ? record.comunaId : grouping === "anual" ? String(record.anio) : grouping === "zona" ? localZoneKey(record.zona_id) : record.categoria_id;
    if (id == null) continue;
    const area = data.areas.find((item) => item.id === record.categoria_id);
    const name = grouping === "comuna" ? municipalities.find((item) => item.id === id)?.nombre : grouping === "anual" ? id : grouping === "zona" ? localZoneLabel(id, data.zonas) : area?.nombre;
    if (!name) continue;
    const group = groups.get(id) ?? { id, nombre: name, value: 0n, count: 0, recursos: 0, proyectos: 0, color: grouping === "area" ? area.color : "#167d8d" };
    group.count++;
    group[record.kind]++;
    group.value += indicator === "registros" ? 1n : BigInt(record.monto);
    groups.set(id, group);
  }
  const chartGroups = [...groups.values()].filter((group) => grouping === "zona" || group.value > 0n)
    .sort((a, b) => grouping === "anual" ? Number(a.id) - Number(b.id) : Number(b.value > a.value) - Number(b.value < a.value))
    .map((group) => ({ ...group, value: compactClp(group.value) }));
  const resourceRecords = records.filter((item) => item.kind === "recursos");
  const projects = records.filter((item) => item.kind === "proyectos");
  const totalResource = sumClp(resourceRecords, "monto");
  const totalProject = sumClp(projects, "monto");
  return { sinFecha, records, entries, indicator, grouping, groupings, groups: chartGroups, resourceRecords, projects, totalResource, totalProject };
}
