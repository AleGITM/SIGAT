import test from "node:test";
import assert from "node:assert/strict";
import { availableCharts, buildInvestmentChart, effectiveChart } from "../src/components/charts/investmentCharts.js";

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
