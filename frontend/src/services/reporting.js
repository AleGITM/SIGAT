// Solo años: no se infieren fechas mensuales ni trimestrales inexistentes.
export function buildReport(data, { comuna = "", area = "", anio = "2026", comparar = "2025" } = {}) {
  const matches = (record) => (!comuna || record.comunaId === comuna) && (!area || String(record.categoria_id) === String(area));
  const resources = data.recursos.filter((record) => record.estado !== "Cancelado" && matches(record));
  const projects = data.proyectos.filter((record) => record.estado !== "Cancelado" && matches(record));
  const years = [...new Set([...data.recursos, ...data.proyectos].map((record) => record.anio).concat(Number(anio), Number(comparar)).filter(Boolean))].sort((a, b) => a - b);
  const sum = (records, field) => records.reduce((total, record) => total + record[field], 0);
  const annual = years.map((year) => {
    const selectedResources = resources.filter((record) => record.anio === year);
    const selectedProjects = projects.filter((record) => record.anio === year);
    return { id: year, anio: year, recursos: selectedResources.length, monto: sum(selectedResources, "monto_asignado"), proyectos: selectedProjects.length, presupuesto: sum(selectedProjects, "presupuesto") };
  });
  const current = annual.find((row) => String(row.anio) === String(anio));
  const previous = annual.find((row) => String(row.anio) === String(comparar));
  const byArea = data.areas.filter((item) => !area || String(item.id) === String(area)).map((item) => ({
    id: item.id, nombre: item.nombre, color: item.color,
    actual: sum(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(anio)), "monto_asignado"),
    anterior: sum(resources.filter((record) => record.categoria_id === item.id && String(record.anio) === String(comparar)), "monto_asignado"),
  }));
  return { annual, current, previous, byArea, variation: current?.recursos > 0 && previous?.monto > 0 ? (current.monto - previous.monto) / previous.monto : null };
}
