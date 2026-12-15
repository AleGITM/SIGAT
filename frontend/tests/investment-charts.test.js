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

test("las opciones de gráficos responden al indicador, las unidades y las observaciones", () => {
  assert.deepEqual(types(model), ["barras", "horizontal", "linea", "area", "distribucion", "dispersion", "burbujas"]);
  const categories = { ...model, temporal: false, x: null };
  assert.deepEqual(types(categories), ["barras", "horizontal", "distribucion", "radar"]);
  assert.equal(effectiveChart(categories, "linea").mode, "barras");
  const split = [{ key: "count", label: "Recursos" }, { key: "projects", label: "Proyectos" }];
  const counts = { ...model, series: [{ label: "Registros", key: "count" }], breakdown: split, unit: "count" };
  assert.ok(types(counts).includes("apiladas"));
  assert.ok(types(counts).includes("combinado"));
  assert.ok(!types(counts).includes("burbujas"));
  assert.ok(!types({ ...model, series: [model.series[0], { key: "projects", label: "Otra serie" }] }).includes("apiladas"));
  assert.deepEqual(types({ ...model, rows: [] }), []);
});

test("Reportes ofrece dona solo para un tipo presente y conserva los años con cero registros", () => {
  for (const tipo of ["recursos", "proyectos"]) {
    const filters = { anio: "", tipo };
    const { annual } = buildReport(demoData, filters);
    for (const counting of [false, true]) {
      const chart = annualReportChart(annual, filters, counting);
      assert.ok(types(chart).includes("distribucion"));
      assert.ok(!types(chart).includes("combinado"));
      assert.ok(!types(chart).includes("apiladas"));
      const { datasets } = buildInvestmentChart(chart, "distribucion").data;
      assert.equal(datasets.length, 1);
      const key = counting ? tipo : tipo === "recursos" ? "monto" : "presupuesto";
      assert.deepEqual(datasets[0].data, annual.map((row) => row[key]));
    }
  }
  const { annual } = buildReport(demoData, { anio: "", comuna: "06301" });
  const mixed = annualReportChart(annual, {}, true);
  assert.deepEqual(buildInvestmentChart(mixed, "barras").data.datasets[0].data, [0, 1, 2]);
  assert.ok(!types(mixed).includes("distribucion"));
  assert.ok(types(mixed).includes("combinado"));
  assert.ok(types(mixed).includes("apiladas"));
  assert.equal(effectiveChart(mixed, "distribucion").mode, "barras");
  assert.deepEqual(types(annualReportChart([], {}, false)), []);
});

test("la dispersión por área usa los recursos filtrados y requiere dos áreas sin comparación", () => {
  const areaModel = (filters) => {
    const { resources, byArea } = buildReport(demoData, filters);
    const series = [{ key: "actual" }];
    if (filters.comparar) series.push({ key: "anterior" });
    return areaReportChart(byArea.filter((row) => row.actual || row.anterior), series, resources);
  };
  const single = areaModel({ anio: "2026", area: "1" });
  assert.deepEqual(types(single), ["barras", "horizontal", "distribucion"]);
  const multiple = areaModel({ anio: "2026" });
  assert.ok(types(multiple).includes("dispersion"));
  const points = buildInvestmentChart(multiple, "dispersion").data.datasets[0].data;
  assert.deepEqual(Object.fromEntries(multiple.rows.map((row, i) => [row.id, points[i]])), {
    1: { x: 1, y: 12000000 }, 2: { x: 2, y: 34000000 },
  });
  assert.ok(!types(areaModel({ anio: "2026", comparar: "2025" })).includes("dispersion"));
  assert.deepEqual(types(areaModel({ anio: "2027" })), []);
});

test("cada gráfico conserva las cantidades originales en el tooltip y usa valores numéricos al dibujar", () => {
  const bubble = buildInvestmentChart(model, "burbujas", true);
  const [series] = bubble.data.datasets;
  assert.deepEqual(series.data.map(({ x }) => x), [2024, 2025, 2026]);
  assert.ok(series.data[2].r > series.data[0].r);
  assert.deepEqual(bubble.options.plugins.tooltip.callbacks.label({ dataset: series, dataIndex: 0 }), [
    "Año: 2024", "Asignación: $9.007.199.254.740.993", "Tamaño · 2 registros",
  ]);
  const area = buildInvestmentChart(model, "area");
  assert.equal(area.data.datasets[0].fill, "origin");
  assert.equal(buildInvestmentChart(model, "horizontal").options.indexAxis, "y");
});
