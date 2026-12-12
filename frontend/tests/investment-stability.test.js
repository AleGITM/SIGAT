import assert from "node:assert/strict";
import test from "node:test";
import { submitCreate, submitRequest } from "../src/services/createOperation.js";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";
import { buildReport } from "../src/services/reporting.js";
import { summarizeRecords, territorialRecords } from "../src/services/territorialAnalysis.js";
import { averageClp } from "../src/utils/clp.js";

test("un alta con respuesta perdida conserva la clave, y otra alta confirmada utiliza una distinta", async (t) => {
  const entries = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (id) => entries.get(id),
    setItem: (id, key) => entries.set(id, key),
    removeItem: (id) => entries.delete(id),
  } });
  t.after(() => descriptor ? Object.defineProperty(globalThis, "sessionStorage", descriptor) : Reflect.deleteProperty(globalThis, "sessionStorage"));
  const body = { nombre: "Alta sintética", monto_asignado: 12 };
  let first;
  await assert.rejects(submitCreate("operador", "recursos", body, (_kind, _body, key) => {
    first = key;
    throw new Error("Respuesta interrumpida");
  }));
  assert.equal(entries.size, 1);
  const { submitCreate: afterReload } = await import("../src/services/createOperation.js?reload");
  assert.equal(await afterReload("operador", "recursos", body, (_kind, _body, key) => key), first);
  assert.equal(entries.size, 0);
  assert.notEqual(await afterReload("operador", "recursos", body, (_kind, _body, key) => key), first);
});

test("montos fuera del rango entero de JavaScript coinciden en informes, indicadores y resúmenes", () => {
  const base = { comunaId: "06301", anio: 2099, categoria_id: 2, estado: "Activo", zona_id: 1 };
  const limit = Number.MAX_SAFE_INTEGER;
  const data = {
    recursos: [{ ...base, id: 1, monto_asignado: limit }, { ...base, id: 2, monto_asignado: 2 },
      { ...base, id: 3, monto_asignado: 5, estado: "Cancelado" }],
    proyectos: [{ ...base, id: 1, presupuesto: limit }, { ...base, id: 2, presupuesto: 4 }],
    areas: [{ id: 2, nombre: "Prueba" }], zonas: [],
    totalesAnuales: [{ grupo: "2099", recursos: 2, proyectos: 2, monto: "9007199254740993", presupuesto: "9007199254740995" }],
  };
  const report = buildReport(data, { anio: "2099" });
  assert.equal(report.current.monto, 9007199254740993n);
  assert.equal(report.current.presupuesto, 9007199254740995n);
  assert.equal(buildReport(data, { anio: "2099", comuna: "06301" }).current.monto, report.current.monto);
  assert.equal(buildDashboardAnalysis(data).totalResource, report.current.monto);
  assert.equal(buildDashboardAnalysis(data, { indicador: "presupuesto" }).groups[0].value, report.current.presupuesto);
  assert.equal(summarizeRecords(territorialRecords(data))[0].amount, report.current.monto);
  assert.equal(averageClp(report.current.monto, 2), 4503599627370497);
});

test("los envíos de solicitudes conservan la clave en un resultado incierto y distinguen el rechazo", async () => {
  const body = { kind: "recursos", tipo: "revision", registroId: 7, version: 1, justificacion: "Revisar" };
  const keys = [];
  const lost = (_, key) => {
    keys.push(key);
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(submitRequest("solicitante", body, lost), { code: "REQUEST_UNCONFIRMED" });
  const rejection = Object.assign(new Error("No tienes permiso"), { status: 403 });
  await assert.rejects(submitRequest("otro", body, (_, key) => {
    assert.notEqual(key, keys[0]);
    throw rejection;
  }), (error) => error === rejection);
  const confirm = (_, key) => { keys.push(key); return { id: 42 }; };
  assert.deepEqual(await submitRequest("solicitante", body, confirm), { id: 42 });
  assert.equal(keys[0], keys[1]);
  await submitRequest("solicitante", body, confirm);
  assert.notEqual(keys[1], keys[2]);
});

test("zona concreta, sin zona y todas las zonas conservan los montos convencionales", () => {
  const base = { comunaId: "06301", anio: 2026, categoria_id: 2, estado: "Activo" };
  const data = {
    recursos: [{ ...base, id: 1, zona_id: 2, monto_asignado: 75 }, { ...base, id: 2, zona_id: null, monto_asignado: 115 }],
    proyectos: [{ ...base, id: 1, presupuesto: 200 }],
    areas: [{ id: 2, nombre: "Área de prueba" }], zonas: [],
    totalesAnuales: [{ grupo: "2026", recursos: 2, proyectos: 1, monto: "190", presupuesto: "200" }],
  };
  const grouped = buildDashboardAnalysis(data, { vista: "zona" });
  assert.equal(grouped.totalResource, 190);
  assert.deepEqual(grouped.groups.map(({ nombre, value }) => [nombre, value]),
    [["Sin zona asignada", 115], ["Zona #2", 75]]);
  for (const [zona, monto, presupuesto] of [["", 190, 200], ["sin-zona", 115, 200], ["2", 75, 0]]) {
    const dashboard = buildDashboardAnalysis(data, { zona });
    const { current } = buildReport(data, { zona, anio: "2026" });
    assert.deepEqual([dashboard.totalResource, dashboard.totalProject], [monto, presupuesto]);
    assert.deepEqual([current.monto, current.presupuesto], [monto, presupuesto]);
  }
});

test("Reportes comienza en 2027 y permite consultar años históricos", () => {
  const data = { areas: [], proyectos: [], recursos: [{ anio: 2026, monto_asignado: 50 }] };
  assert.equal(buildReport(data).current.anio, 2027);
  assert.equal(buildReport(data, { anio: "2026" }).current.monto, 50);
});
