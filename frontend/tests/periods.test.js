import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";
import { buildReport } from "../src/services/reporting.js";
import { projectFundingRows, fundingCoverage } from "../src/services/projectFunding.js";
import { readPeriod, periodLabel } from "../src/services/periods.js";
import { conventionalParams, readAnalysisFilters, readSpatialFilters, spatialMapParams } from "../src/services/analysisStore.js";
import { dashboardLink } from "../src/utils/dashboardLink.js";

const base = { anio: 2027, estado: "Activo", comunaId: "06301", categoria_id: 1 };
const data = {
  areas: [{ id: 1, nombre: "Área" }],
  recursos: [
    { ...base, id: 1, monto_asignado: 30, fechaAsignacion: "2027-03-31" },
    { ...base, id: 2, monto_asignado: 90, fechaAsignacion: "2027-04-01" },
    { ...base, id: 3, monto_asignado: 15, fechaAsignacion: "2027-12-31" },
    { ...base, id: 4, monto_asignado: 60, fechaAsignacion: "2027-03-01", estado: "Cancelado" },
    { ...base, id: 5, monto_asignado: 10, anio: 2026, fechaAsignacion: null },
    { ...base, id: 6, monto_asignado: 35, anio: 2026, comunaId: "06101", fechaAsignacion: null },
    { ...base, id: 7, monto_asignado: 15, anio: 2028, fechaAsignacion: "2028-03-01" },
  ],
  proyectos: [
    { ...base, id: 1, presupuesto: 100, fechaPresupuestaria: "2027-03-01", fechaInicio: "2027-04-01" },
    { ...base, id: 2, presupuesto: 80, anio: 2026, fechaPresupuestaria: null },
  ],
  vinculosFinanciamiento: [{ proyectoId: 1, recursoId: 1 }, { proyectoId: 1, recursoId: 2 }],
  totalesAnuales: [{ grupo: 2027, recursos: 3, proyectos: 1, monto: "135", presupuesto: "100" }],
};

test("los períodos separan el presupuesto, la asignación y la cobertura de todo el proyecto", () => {
  for (const [periodicidad, parts] of [["mensual", 12], ["trimestral", 4], ["semestral", 2]]) {
    let monto = 0, presupuesto = 0;
    for (let i = 1; i <= parts; i++) {
      const filters = { anio: "2027", periodicidad, [parts === 2 ? "semestre" : parts === 4 ? "trimestre" : "mes"]: String(i) };
      const dashboard = buildDashboardAnalysis(data, filters);
      const report = buildReport(data, { ...filters, comparar: "2028" });
      assert.equal(dashboard.totalResource, report.current.monto);
      assert.equal(dashboard.totalProject, report.current.presupuesto);
      monto += report.current.monto;
      presupuesto += report.current.presupuesto;
      if (i === (parts === 12 ? 3 : 1)) {
        assert.equal(dashboard.totalResource, parts === 2 ? 120 : 30);
        assert.equal(report.variation, parts === 2 ? 7 : 1);
        assert.equal(report.byArea[0].anterior, 15);
        assert.equal(fundingCoverage(projectFundingRows(report.projects, data)[0]), "120 %");
      } else assert.equal(report.projects.length, 0);
    }
    assert.equal(monto, 135);
    assert.equal(presupuesto, 100);
  }
});

test("los históricos se cuentan solo dentro de los filtros y siguen disponibles por año", () => {
  const filters = { anio: "2026", comuna: "06301", area: "1" };
  assert.equal(buildReport(data, filters).current.presupuesto, 80);
  assert.equal(buildDashboardAnalysis(data, filters).totalResource, 10);
  const month = { ...filters, periodicidad: "mensual", mes: "1" };
  assert.equal(buildDashboardAnalysis(data, month).sinFecha, 2);
  assert.equal(buildReport(data, month).sinFecha, 2);
  assert.equal(buildReport(data, month).current.recursos, 0);
  assert.equal(buildReport(data, month).projects.length, 0);
});

test("la URL conserva el período al volver al análisis territorial y omite filtros incompatibles", () => {
  assert.deepEqual(readPeriod(new URLSearchParams()), { anio: "2027" });
  const params = new URLSearchParams("anio=2028&periodicidad=trimestral&trimestre=4&mes=1&zona=2");
  const filters = readSpatialFilters(params);
  assert.equal(periodLabel(filters), "T4 de 2028");
  const map = spatialMapParams(params, "zona-1", filters);
  assert.equal(map.has("mes"), false);
  const next = new URL(dashboardLink(readSpatialFilters(map, true)), "https://sigat.test");
  assert.deepEqual(readSpatialFilters(next.searchParams), filters);
});

test("Dashboard y Reportes conservan provincia, tipo y todos los años al quitar la selección", () => {
  for (const [query, resource, budget] of [
    ["anio=2026&tipo=proyectos", 0, 80],
    ["anio=2026&provincia=061", 35, 0],
    ["anio=2026&provincia=062", 0, 0],
    ["anio=todos&provincia=063", 160, 180],
    ["provincia=063&tipo=recursos", 160, 0],
    ["anio=2027&periodicidad=trimestral&trimestre=1&tipo=proyectos&provincia=063", 0, 100],
  ]) {
    const spatial = new URLSearchParams(query + "&analisis=zona-1&compararSuperficies=1&origen=mapa&distrito=630113&mes=3");
    const params = conventionalParams(readAnalysisFilters(spatial, true));
    for (const key of ["analisis", "compararSuperficies", "origen", "distrito", "mes"]) assert.ok(!params.has(key));
    const filters = readAnalysisFilters(params);
    const dashboard = buildDashboardAnalysis(data, filters);
    const report = buildReport(data, filters);
    assert.deepEqual([dashboard.totalResource, dashboard.totalProject], [resource, budget]);
    assert.deepEqual([report.current.monto, report.current.presupuesto], [resource, budget]);
    assert.equal(report.projects.length + report.resources.length, dashboard.records.length);
    if (filters.tipo === "proyectos") assert.equal(dashboard.indicator, "presupuesto");
    if (!filters.anio) {
      assert.equal(params.get("anio"), "todos");
      assert.equal(report.previous, undefined);
    }
  }
});
