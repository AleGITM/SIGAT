import { compactClp, sumClp } from "../utils/clp.js";

// Solo años: no se infieren fechas mensuales ni trimestrales inexistentes.
export function buildReport(data, { comuna = "", area = "", anio = "2026", comparar = "2025" } = {}) {
  const matches = (record) => (!comuna || record.comunaId === comuna) && (!area || String(record.categoria_id) === String(area));
  const resources = data.recursos.filter((record) => record.estado !== "Cancelado" && matches(record));
  const projects = data.proyectos.filter((record) => record.estado !== "Cancelado" && matches(record));
  const years = [...new Set([...data.recursos, ...data.proyectos].map((record) => record.anio).concat(Number(anio), Number(comparar)).filter(Boolean))].sort((a, b) => a - b);
  const sqlTotals = !comuna && !area && data.totalesAnuales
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
  const previous = annual.find((row) => String(row.anio) === String(comparar));
  const byArea = data.areas.filter((item) => !area || String(item.id) === String(area)).map((item) => ({
    id: item.id, nombre: item.nombre, color: item.color,
    actual: sumClp(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(anio)), "monto_asignado"),
    anterior: sumClp(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(comparar)), "monto_asignado"),
  }));
  return { annual, current, previous, byArea, variation: current?.recursos > 0 && previous?.monto > 0 ? Number(BigInt(current.monto) - BigInt(previous.monto)) / Number(previous.monto) : null };
}
