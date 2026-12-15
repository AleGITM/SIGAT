import { periodLabel } from "../../services/periods.js";

const countSeries = [{ key: "recursos", label: "Recursos" }, { key: "proyectos", label: "Proyectos" }];
const amountSeries = [
  { key: "monto", label: "Asignación de recursos", sizeKey: "recursos" },
  { key: "presupuesto", label: "Presupuesto de proyectos", sizeKey: "proyectos" },
];

export function annualReportChart(annual, filters, counting) {
  // Conservar los ceros de cada año, pero no crear series para tipos sin registros.
  const series = (counting ? countSeries : amountSeries).filter(({ key, sizeKey }) =>
    annual.some((row) => row[sizeKey ?? key] > 0));
  return {
    rows: annual.map((row) => ({ ...row, label: periodLabel(filters, row.anio) })),
    series, breakdown: counting ? series : [],
    unit: counting ? "count" : "clp", temporal: true, x: { key: "anio", label: "Año", unit: "year" },
  };
}

export function areaReportChart(byArea, series, resources) {
  // Los recuentos del período actual no sirven como eje común al comparar dos períodos.
  const counts = new Map();
  if (series.length === 1) {
    for (const { categoria_id: id } of resources) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return {
    rows: byArea.map((row) => ({ ...row, label: row.nombre, count: counts.get(row.id) })),
    series, unit: "clp",
    x: series.length === 1 ? { key: "count", label: "Cantidad de registros", unit: "count" } : null,
  };
}
