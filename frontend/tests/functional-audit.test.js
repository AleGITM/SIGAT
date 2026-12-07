import test from "node:test";
import assert from "node:assert/strict";
import { regionBounds } from "../src/data/territory.js";
import { demoData } from "../src/data/demoData.js";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";
import { buildReport } from "../src/services/reporting.js";

test("el almacén rechaza un polígono antes de superar el límite y restaura los anteriores", async (t) => {
  const storage = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value),
  } });
  t.after(() => descriptor ? Object.defineProperty(globalThis, "sessionStorage", descriptor) : Reflect.deleteProperty(globalThis, "sessionStorage"));
  const { analysisStore, resolveAnalysisZone } = await import("../src/services/analysisStore.js?auditoria");
  const [[south, west], [north, east]] = regionBounds;
  const ring = Array.from({ length: 3000 }, (_, index) => [
    (west + east) / 2 + Math.cos(index * Math.PI / 1500) * 0.05,
    (south + north) / 2 + Math.sin(index * Math.PI / 1500) * 0.05,
  ]);
  ring.push(ring[0]);
  const polygon = { type: "Polygon", coordinates: [ring] };
  for (let index = 0; index < 4; index++) analysisStore.add(polygon);
  assert.throws(() => analysisStore.add(polygon), /límite de almacenamiento/);
  const { analysisStore: restored } = await import("../src/services/analysisStore.js?recarga");
  assert.deepEqual(restored.getSnapshot(), analysisStore.getSnapshot());
  assert.equal(resolveAnalysisZone(restored.getSnapshot().zones, "zona-999"), undefined);
  assert.equal(resolveAnalysisZone(restored.getSnapshot().zones)?.id, "zona-4");
});

test("un año sin recursos no se transforma en una caída de 100 por ciento", () => {
  const report = buildReport(demoData, { comuna: "06301", area: "2", anio: "2025", comparar: "2026" });
  assert.equal(report.current.recursos, 0);
  assert.ok(report.previous.monto > 0);
  assert.equal(report.variation, null);
});

test("la cobertura espacial usa los filtros y el presupuesto de proyectos no se agrupa por zona sin datos", () => {
  const polygon = { type: "Polygon", coordinates: [[[-72, -35], [-70.1, -35], [-70.1, -34], [-72, -34], [-72, -35]]] };
  const zone = { id: "zona-1", geometry: polygon };
  const analysis = buildDashboardAnalysis(demoData, { analisis: zone.id, comuna: "06301", area: "2", anio: "2026" }, [zone]);
  assert.equal(analysis.unlocated, 1);
  const projects = buildDashboardAnalysis(demoData, { indicador: "presupuesto", vista: "zona" });
  assert.equal(projects.grouping, "area");
  assert.ok(!projects.groupings.includes("zona"));
});
