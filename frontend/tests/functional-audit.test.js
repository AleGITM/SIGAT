import test from "node:test";
import assert from "node:assert/strict";
import { regionBounds } from "../src/data/territory.js";
import { demoData } from "./fixtures/demoData.js";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";
import { buildReport } from "../src/services/reporting.js";

test("si falla el almacenamiento local se conservan los polígonos de la pestaña", async (t) => {
  const storage = new Map();
  let unavailable = false;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => {
      if (unavailable) throw new Error("Cuota de prueba");
      storage.set(key, value);
    },
  } });
  t.after(() => descriptor ? Object.defineProperty(globalThis, "sessionStorage", descriptor) : Reflect.deleteProperty(globalThis, "sessionStorage"));
  const { analysisStore, resolveAnalysisZone, setAnalysisUser } = await import("../src/services/analysisStore.js?auditoria");
  const [[south, west], [north, east]] = regionBounds;
  const ring = Array.from({ length: 6 }, (_, index) => [
    (west + east) / 2 + Math.cos(index * Math.PI / 3) * 0.05,
    (south + north) / 2 + Math.sin(index * Math.PI / 3) * 0.05,
  ]);
  ring.push(ring[0]);
  const polygon = { type: "Polygon", coordinates: [ring] };
  assert.throws(() => analysisStore.add(polygon), /Inicia sesión/);
  setAnalysisUser("consultor");
  for (let index = 0; index < 4; index++) analysisStore.add(polygon);
  unavailable = true;
  assert.throws(() => analysisStore.add(polygon), /No se pudo guardar/);
  const { analysisStore: restored } = await import("../src/services/analysisStore.js?recarga");
  assert.deepEqual(restored.getSnapshot(), analysisStore.getSnapshot());
  assert.equal(resolveAnalysisZone(restored.getSnapshot().zones, "zona-999"), undefined);
  assert.equal(resolveAnalysisZone(restored.getSnapshot().zones)?.id, "zona-4");
  const key = "sigat.temporary-territories.v1";
  const prior = JSON.parse(storage.get(key));
  prior.zones.push({ id: "zona-5", geometry: { type: "Polygon", coordinates: [[ring[0], ring[1], ring[2], ring[3]]] } });
  storage.set(key, JSON.stringify(prior));
  const { analysisStore: filtered } = await import("../src/services/analysisStore.js?recarga-con-zona-invalida");
  assert.deepEqual(filtered.getSnapshot().zones, prior.zones.slice(0, 4));
  assert.equal(filtered.getSnapshot().nextId, 6);
  unavailable = false;
  const official = analysisStore.addOfficial({ comuna: "06301" }, "San Fernando");
  setAnalysisUser(null);
  assert.deepEqual(analysisStore.getSnapshot().zones, [official]);
  assert.deepEqual(JSON.parse(storage.get(key)).zones, [official]);
  assert.throws(() => analysisStore.update("zona-1", polygon), /Inicia sesión/);
});

test("un año sin recursos no se transforma en una caída de 100 por ciento", () => {
  const report = buildReport(demoData, { comuna: "06301", area: "2", anio: "2025", comparar: "2026" });
  assert.equal(report.current.recursos, 0);
  assert.ok(report.previous.monto > 0);
  assert.equal(report.variation, null);
});

test("el presupuesto convencional de los proyectos queda en el grupo sin zona", () => {
  const projects = buildDashboardAnalysis(demoData, { indicador: "presupuesto", vista: "zona" });
  assert.equal(projects.grouping, "zona");
  assert.deepEqual(projects.groups.map(({ id, value }) => [id, value]), [["sin-zona", projects.totalProject]]);
});
