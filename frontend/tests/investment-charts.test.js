import test from "node:test";
import assert from "node:assert/strict";
import { availableCharts, buildInvestmentChart, effectiveChart } from "../src/components/charts/investmentCharts.js";
import { annualReportChart, areaReportChart } from "../src/components/charts/reportCharts.js";
import { buildReport } from "../src/services/reporting.js";
import { demoData } from "./fixtures/demoData.js";

const model = {
  rows: [
    { label: "2024", anio: 2024, amount: "9007199254740993", count: 2, projects: 1 },
    { label: "2025", anio: 2025, amount: "1500", count: 3, projects: 2 },
    { label: "2026", anio: 2026, amount: "2500", count: 5, projects: 1 },
  ],
  series: [{ label: "Asignación", key: "amount", sizeKey: "count" }],
  unit: "clp", temporal: true, x: { key: "anio", label: "Año", unit: "year" },
};
const types = (data) => availableCharts(data).map(({ id }) => id);
const categories = {
  rows: [
    { label: "Salud", amount: "4000", count: 2 },
    { label: "Educación", amount: "2500", count: 4 },
    { label: "Deportes", amount: "1000", count: 1 },
  ],
  series: [{ label: "Asignación", key: "amount" }],
  unit: "clp", temporal: false, x: { key: "count", label: "Cantidad de registros", unit: "count" },
};

test("cada agrupación ofrece solo los gráficos que tienen sentido para sus datos", () => {
  assert.deepEqual(types(model), ["barras", "horizontal", "linea"]);
  assert.deepEqual(types(categories), ["barras", "horizontal", "distribucion", "dispersion"]);
  assert.equal(effectiveChart(categories, "linea").mode, "barras");
  assert.equal(effectiveChart(model, "distribucion").mode, "barras");
  const split = [{ key: "count", label: "Recursos" }, { key: "projects", label: "Proyectos" }];
  const counts = { ...model, series: [{ label: "Registros", key: "count" }], breakdown: split, unit: "count" };
  assert.deepEqual(types(counts), ["barras", "horizontal", "apiladas", "linea"]);
  assert.ok(!types({ ...model, series: [model.series[0], { key: "projects", label: "Otra serie" }] }).includes("apiladas"));
  assert.ok(!types({ ...model, rows: model.rows.slice(0, 1) }).includes("linea"));
  const many = { ...categories, rows: Array.from({ length: 9 }, (_, i) => ({ label: `Comuna ${i}`, amount: "10", count: i + 1 })) };
  assert.ok(!types(many).includes("distribucion"));
  assert.ok(!types({ ...categories, rows: categories.rows.slice(0, 1) }).includes("distribucion"));
  assert.ok(!types({ ...categories, rows: categories.rows.slice(0, 2) }).includes("dispersion"));
  assert.deepEqual(types({ ...model, rows: [] }), []);
});

test("Reportes conserva los años con cero registros y no ofrece dona para años", () => {
  for (const tipo of ["recursos", "proyectos"]) {
    const filters = { anio: "", tipo };
    const { annual } = buildReport(demoData, filters);
    for (const counting of [false, true]) {
      const chart = annualReportChart(annual, filters, counting);
      assert.ok(!types(chart).includes("distribucion"));
      const { datasets } = buildInvestmentChart(chart, "barras").data;
      assert.equal(datasets.length, 1);
      const key = counting ? tipo : tipo === "recursos" ? "monto" : "presupuesto";
      assert.deepEqual(datasets[0].data, annual.map((row) => row[key]));
    }
  }
  const { annual } = buildReport(demoData, { anio: "", comuna: "06301" });
  const mixed = annualReportChart(annual, {}, true);
  assert.deepEqual(buildInvestmentChart(mixed, "barras").data.datasets[0].data, [0, 1, 2]);
  assert.ok(types(mixed).includes("apiladas"));
  assert.ok(types(mixed).includes("linea"));
  assert.deepEqual(types(annualReportChart([], {}, false)), []);
});

test("Reportes por área ofrece dona con dos áreas y no compara períodos en dispersión", () => {
  const areaModel = (filters) => {
    const { resources, byArea } = buildReport(demoData, filters);
    const series = [{ key: "actual" }];
    if (filters.comparar) series.push({ key: "anterior" });
    return areaReportChart(byArea.filter((row) => row.actual || row.anterior), series, resources);
  };
  assert.deepEqual(types(areaModel({ anio: "2026", area: "1" })), ["barras", "horizontal"]);
  assert.deepEqual(types(areaModel({ anio: "2026" })), ["barras", "horizontal", "distribucion"]);
  assert.ok(!types(areaModel({ anio: "2026", comparar: "2025" })).includes("dispersion"));
  assert.deepEqual(types(areaModel({ anio: "2027" })), []);
});

test("cada gráfico conserva las cantidades originales en el tooltip y usa valores numéricos al dibujar", () => {
  const scatter = buildInvestmentChart(categories, "dispersion", true);
  const [series] = scatter.data.datasets;
  assert.deepEqual(series.data, [{ x: 2, y: 4000 }, { x: 4, y: 2500 }, { x: 1, y: 1000 }]);
  assert.deepEqual(scatter.options.plugins.tooltip.callbacks.label({ dataset: series, dataIndex: 0 }), [
    "Cantidad de registros: 2", "Asignación: $4.000",
  ]);
  const line = buildInvestmentChart(model, "linea");
  assert.equal(line.data.datasets[0].exactValues[0], "9007199254740993");
  assert.equal(buildInvestmentChart(model, "horizontal").options.indexAxis, "y");
  assert.equal(buildInvestmentChart(categories, "distribucion").type, "doughnut");
});
