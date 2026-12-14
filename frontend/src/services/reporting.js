import { firstInvestmentYear } from "../config/investmentYears.js";
import { financialDate, inPeriod, isSubannual } from "./periods.js";
import { matchesTerritory } from "./territorialAnalysis.js";
import { compactClp, sumClp } from "../utils/clp.js";

export function reportYears(data, filters = {}) {
  return [...new Set([...data.recursos, ...data.proyectos].filter((record) => matchesTerritory(record, filters))
    .map(({ anio }) => String(anio)))].sort((a, b) => Number(b) - Number(a));
}

export function buildReport(data, filters = {}) {
  const { comuna = "", area = "", zona = "", anio = String(firstInvestmentYear), comparar = "" } = filters;
  const scoped = (row) => matchesTerritory(row, filters);
  const resources = data.recursos.filter(scoped);
  const projects = data.proyectos.filter(scoped);
  const matches = (row) => inPeriod(row, filters);
  const selectedResources = resources.filter(matches);
  const selectedProjects = projects.filter(matches);
  const allYears = anio === "" || anio === "todos";
  const inYear = (row) => allYears || String(row.anio) === String(anio);
  const currentResources = selectedResources.filter(inYear);
  const currentProjects = selectedProjects.filter(inYear);
  const compareYear = allYears || String(comparar) === String(anio) ? "" : comparar;
  const years = [...new Set([...resources, ...projects].map((record) => record.anio)
    .concat(Number(anio), Number(compareYear)).filter(Boolean))].sort((a, b) => a - b);
  const sqlTotals = !isSubannual(filters) && !comuna && !filters.provincia && !filters.tipo && !area && !filters.subarea && !zona && data.totalesAnuales
    ? new Map(data.totalesAnuales.map((row) => [Number(row.grupo), row])) : null;
  const annual = years.map((year) => {
    const totals = sqlTotals?.get(year);
    if (totals) return { id: year, anio: year, recursos: totals.recursos, monto: compactClp(totals.monto),
      proyectos: totals.proyectos, presupuesto: compactClp(totals.presupuesto) };
    const yearResources = selectedResources.filter((record) => record.anio === year);
    const yearProjects = selectedProjects.filter((record) => record.anio === year);
    return { id: year, anio: year, recursos: yearResources.length, monto: sumClp(yearResources, "monto_asignado"), proyectos: yearProjects.length, presupuesto: sumClp(yearProjects, "presupuesto") };
  });
  const current = allYears ? {
    anio: "todos", recursos: currentResources.length, proyectos: currentProjects.length,
    monto: sumClp(currentResources, "monto_asignado"), presupuesto: sumClp(currentProjects, "presupuesto"),
  } : annual.find((row) => String(row.anio) === String(anio));
  const previous = annual.find((row) => String(row.anio) === String(compareYear));
  const byArea = data.areas.filter((item) => !area || String(item.id) === String(area)).map((item) => ({
    id: item.id, nombre: item.nombre, color: item.color,
    actual: sumClp(currentResources.filter((record) => record.categoria_id === item.id), "monto_asignado"),
    anterior: compareYear ? sumClp(selectedResources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(compareYear)), "monto_asignado") : 0,
  }));
  const countUndated = (year) => isSubannual(filters) && year ? [...resources, ...projects]
    .filter((row) => String(row.anio) === String(year) && !financialDate(row)).length : 0;
  return {
    sinFecha: countUndated(anio), sinFechaComparacion: countUndated(compareYear),
    resources: currentResources,
    projects: currentProjects,
    annual, current, previous, byArea,
    variation: current?.recursos > 0 && previous?.monto > 0
      ? Number(BigInt(current.monto) - BigInt(previous.monto)) / Number(previous.monto) : null,
  };
}
