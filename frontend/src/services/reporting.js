import { firstInvestmentYear } from "../config/investmentYears.js";
import { localZoneKey } from "./localZones.js";
import { compactClp, sumClp } from "../utils/clp.js";

const isReportRecord = (record, { comuna, area, zona }) => record.estado !== "Cancelado"
  && (!comuna || record.comunaId === comuna) && (!area || String(record.categoria_id) === String(area))
  && (!zona || localZoneKey(record.zona_id) === String(zona));

export function reportYears(data, filters = {}) {
  return [...new Set([...data.recursos, ...data.proyectos].filter((record) => isReportRecord(record, filters))
    .map(({ anio }) => String(anio)))].sort((a, b) => Number(b) - Number(a));
}

// Solo años: no se infieren fechas mensuales ni trimestrales inexistentes.
export function buildReport(data, { comuna = "", area = "", zona = "", anio = String(firstInvestmentYear), comparar = "" } = {}) {
  const filters = { comuna, area, zona };
  const resources = data.recursos.filter((record) => isReportRecord(record, filters));
  const projects = data.proyectos.filter((record) => isReportRecord(record, filters));
  const compareYear = String(comparar) === String(anio) ? "" : comparar;
  const years = [...new Set([...resources, ...projects].map((record) => record.anio)
    .concat(Number(anio), Number(compareYear)).filter(Boolean))].sort((a, b) => a - b);
  const sqlTotals = !comuna && !area && !zona && data.totalesAnuales
    ? new Map(data.totalesAnuales.map((row) => [Number(row.grupo), row])) : null;
  const annual = years.map((year) => {
    const totals = sqlTotals?.get(year);
    if (totals) return { id: year, anio: year, recursos: totals.recursos, monto: compactClp(totals.monto),
      proyectos: totals.proyectos, presupuesto: compactClp(totals.presupuesto) };
    const selectedResources = resources.filter((record) => record.anio === year);
    const selectedProjects = projects.filter((record) => record.anio === year);
    return { id: year, anio: year, recursos: selectedResources.length, monto: sumClp(selectedResources, "monto_asignado"), proyectos: selectedProjects.length, presupuesto: sumClp(selectedProjects, "presupuesto") };
  });
  const current = annual.find((row) => String(row.anio) === String(anio));
  const previous = annual.find((row) => String(row.anio) === String(compareYear));
  const byArea = data.areas.filter((item) => !area || String(item.id) === String(area)).map((item) => ({
    id: item.id, nombre: item.nombre, color: item.color,
    actual: sumClp(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(anio)), "monto_asignado"),
    anterior: compareYear ? sumClp(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(compareYear)), "monto_asignado") : 0,
  }));
  return { annual, current, previous, byArea, variation: current?.recursos > 0 && previous?.monto > 0 ? Number(BigInt(current.monto) - BigInt(previous.monto)) / Number(previous.monto) : null };
}
