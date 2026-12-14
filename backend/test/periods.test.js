const { test } = require("node:test");
const assert = require("node:assert/strict");
const { periodParams, periodReport, spatialPeriodReport } = require("../services/periods");
const { createApp } = require("../app");
const { serve } = require("../test-support/http");

test("contrato temporal anual por defecto, meses y trimestres y semestres naturales", async (t) => {
  const pool = { query: async () => ({ rows: [{ data: [] }] }) };
  const request = await serve(t, createApp({ config: { origins: [], jwtSecret: "test-only-signing-key-at-least-32-bytes" }, pool }));
  for (const query of ["mes=1", "periodicidad=semestral", "periodicidad=semestral&semestre=3", "semestre=1", "periodicidad=semanal", "periodicidad=mensual", "periodicidad=mensual&mes=13",
    "periodicidad=trimestral&trimestre=0", "periodicidad=mensual&mes=1&trimestre=1"]) {
    assert.equal((await request("/api/dashboard?" + query)).status, 400);
  }
  assert.equal((await request("/api/dashboard")).status, 200);
  assert.equal((await request("/api/reportes")).status, 200);
  for (const path of ["/api/dashboard", "/api/reportes"]) {
    assert.equal((await request(path + "?subarea=espacios-riego")).status, 400);
    assert.equal((await request(path + "?area=2&subarea=incorrecta!")).status, 400);
    assert.equal((await request(path + "?area=2&subarea=espacios-riego")).status, 200);
    assert.equal((await request(path + "?anio=todos&provincia=063&tipo=proyectos")).status, 200);
    assert.equal((await request(path + "?anio=todos&periodicidad=mensual&mes=1")).status, 400);
  }
  assert.equal(periodParams({ anio: "todos" })[0], null);
  assert.equal(periodParams({})[0], "2027");
  assert.deepEqual(periodParams({ periodicidad: "semestral", semestre: "1" }).slice(5, 7), [1, 6]);
  assert.deepEqual(periodParams({ periodicidad: "semestral", semestre: "2" }).slice(5, 7), [7, 12]);
  for (let i = 1; i <= 4; i++) {
    assert.deepEqual(periodParams({ periodicidad: "trimestral", trimestre: String(i) }).slice(5, 7), [i * 3 - 2, i * 3]);
  }
});

test("la selección limita asignaciones, conserva cobertura y deduplica la unión antes de truncar", () => {
  const filas = Array.from({ length: 101 }, (_, id) => ({ id, tipo: "recursos", clp: "1", anio: 2027,
    indices: [0, 1, 2], compatible: true, proyectoId: id < 10 ? 1 : null }));
  filas.push({ tipo: "proyectos", id: 1, anio: 2027, clp: "100", acumulado: "120", indices: [0, 1], compatible: true },
    { tipo: "proyectos", id: 2, anio: 2027, clp: "50", acumulado: "30", indices: [0, 1], compatible: true },
    { sinFecha: true, anio: 2027, indices: [0, 2], compatible: true });
  const result = spatialPeriodReport({ filas });
  assert.equal(result.cantidad, 103);
  assert.equal(result.registros.length, 100);
  assert.equal(spatialPeriodReport({ filas }, true).registros.length, 103);
  assert.equal(result.sinFecha, 1);
  assert.deepEqual(result.financiamiento, { recursos: 101, proyectos: 2, presupuesto: "150", asignado: "150",
    pendiente: "20", asignadoEnSeleccion: "10", asociadosEnSeleccion: "10", independientes: "91" });
  // Una arista individual puede quedar sobre el borde de un hueco de la unión.
  filas.push({ tipo: "recursos", id: 202, anio: 2027, clp: "7", indices: [1], compatible: true });
  const comparison = spatialPeriodReport({ filas, comparacion: { individuales: [{}, {}], conjunto: {} } });
  assert.deepEqual(comparison.conjunto.financiamiento, result.financiamiento);
  assert.equal(comparison.individuales[0].financiamiento.independientes, "98");
  assert.equal(comparison.individuales[1].financiamiento.presupuesto, "0");
  assert.equal(periodReport(filas, { comparar: "2026" }).comparacion.cantidad, 0);
});

test("las áreas de cada polígono son independientes del límite de detalle y de los totales de la unión", () => {
  const base = { tipo: "recursos", clp: "10", indices: [0, 1, 2], compatible: true, areaId: 3 };
  const filas = Array.from({ length: 101 }, (_, id) => ({ ...base, id }));
  filas.push(
    { ...base, id: 102, areaId: 4, indices: [0, 2] },
    { ...base, id: 103, areaId: 5, indices: [1] },
    { ...base, id: 104, areaId: 6, sinFecha: true },
    { ...base, id: 105, areaId: 7, compatible: false },
    { ...base, id: 106, areaId: 8, compatible: false, indices: [1] },
  );
  const { areasPorPoligono, ...union } = spatialPeriodReport({ filas }, false, 3);
  assert.deepEqual(areasPorPoligono, [[3, 5], [3, 4], []]);
  assert.deepEqual(union, spatialPeriodReport({ filas: filas.filter((r) => r.indices.includes(0)) }));
  assert.equal(union.registros.length, 100);
  assert.equal(union.monto, "1020");
  assert.equal(union.inconsistencias, 1);
});
