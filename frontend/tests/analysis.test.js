import { getRecordPoint } from "../src/data/territory.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { demoData } from "./fixtures/demoData.js";
import { municipalities, regionBounds } from "../src/data/territory.js";
import { createAnalysisStore } from "../src/services/analysisStore.js";
import { resolveSpatialZones, readSpatialFilters, spatialMapParams } from "../src/services/analysisStore.js";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";
import { territorialRecords } from "../src/services/territorialAnalysis.js";
import { dashboardLink } from "../src/utils/dashboardLink.js";
import { geometryBounds, pointInGeometry, regionMinZoom, validateTemporaryPolygon } from "../src/utils/geometry.js";

const polygon = { type: "Polygon", coordinates: [[[-71.1, -34.6], [-70.9, -34.6], [-70.9, -34.4], [-71.1, -34.4], [-71.1, -34.6]]] };
const location = { type: "Point", coordinates: [-71, -34.5], verificada: true, fuente: "https://example.org/fixture-only" };

test("encuadre oficial completo y zoom mínimo adaptable a móvil, tableta y escritorio", () => {
  const boundaries = JSON.parse(fs.readFileSync(new URL("../public/territory/ohiggins-comunas.geojson", import.meta.url)));
  assert.deepEqual(geometryBounds(boundaries), regionBounds);
  const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  for (const [width, height] of [[320, 360], [768, 450], [1200, 570]]) {
    const zoom = regionMinZoom(regionBounds, width, height);
    assert.ok(zoom >= 7 && zoom <= 9);
    const scale = 256 * 2 ** zoom;
    assert.ok((regionBounds[1][1] - regionBounds[0][1]) / 360 * scale <= width - 48);
    assert.ok((mercator(regionBounds[1][0]) - mercator(regionBounds[0][0])) / (2 * Math.PI) * scale <= height - 48);
  }
  assert.ok(regionMinZoom(regionBounds, 1200, 570) > regionMinZoom(regionBounds, 320, 360));
});

test("selección espacial: interiores, borde, huecos y multipolígonos", () => {
  assert.equal(pointInGeometry([-71, -34.5], polygon), true);
  assert.equal(pointInGeometry([-71.1, -34.5], polygon), true);
  assert.equal(pointInGeometry([-70.8, -34.5], polygon), false);
  const hole = [[-71.05, -34.55], [-70.95, -34.55], [-70.95, -34.45], [-71.05, -34.45], [-71.05, -34.55]];
  assert.equal(pointInGeometry([-71, -34.5], { ...polygon, coordinates: [...polygon.coordinates, hole] }), false);
  assert.equal(pointInGeometry([-71, -34.5], { type: "MultiPolygon", coordinates: [polygon.coordinates] }), true);
  assert.equal(pointInGeometry([999, 999], polygon), false);
});

test("zonas temporales: crear, editar, eliminar, límites y notificaciones sin tocar datos oficiales", () => {
  const original = JSON.stringify(municipalities);
  const store = createAnalysisStore();
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  const zone = store.add(polygon);
  const snapshot = store.getSnapshot();
  store.update(zone.id, polygon);
  assert.equal(store.getSnapshot(), snapshot);
  const edited = structuredClone(polygon); edited.coordinates[0][1][0] = -70.95;
  store.update(zone.id, edited);
  assert.deepEqual(store.getSnapshot().zones[0].geometry, edited);
  store.remove(zone.id);
  assert.equal(store.getSnapshot().zones.length, 0);
  assert.equal(store.add(polygon).id, "zona-2");
  assert.equal(notifications, 4);
  unsubscribe();
  assert.equal(validateTemporaryPolygon({ type: "Point", coordinates: [-71, -34.5] }, regionBounds), false);
  assert.equal(validateTemporaryPolygon({ ...polygon, coordinates: [[[-71, -34.5], [-71, -34.5], [-71, -34.5], [-71, -34.5]]] }, regionBounds), false);
  const outside = structuredClone(polygon); outside.coordinates[0][1][0] = -80;
  assert.throws(() => store.add(outside));
  while (store.getSnapshot().zones.length < 20) store.add(polygon);
  assert.throws(() => store.add(polygon), /20 zonas/);
  assert.equal(JSON.stringify(municipalities), original);
});

test("análisis no hereda coordenadas municipales ni acepta ubicaciones sin verificación y fuente", () => {
  const data = structuredClone(demoData);
  data.recursos[0].ubicacion = location;
  data.recursos[1].ubicacion = { ...location, verificada: false };
  data.recursos[2].ubicacion = { ...location, fuente: null };
  const records = territorialRecords(data).filter(getRecordPoint);
  assert.equal(records.length, 1);
  assert.equal(records[0].key, `r-${data.recursos[0].id}`);
  assert.equal(territorialRecords(demoData).filter(getRecordPoint).length, 0);
});

test("dashboard respeta CUT, área, año, presupuesto, evolución en la consulta convencional", () => {
  const record = demoData.recursos[0];
  const analysis = buildDashboardAnalysis(demoData, { comuna: record.comunaId, area: record.categoria_id, anio: record.anio });
  assert.ok(analysis.records.length > 0);
  assert.ok(analysis.records.every((item) => item.comunaId === record.comunaId && item.categoria_id === record.categoria_id && item.anio === record.anio));
  assert.ok(analysis.groups.every((group) => group.value > 0));
  const project = buildDashboardAnalysis(demoData, { indicador: "presupuesto", vista: "anual" });
  assert.ok(project.entries.length > 0);
  assert.ok(project.entries.every((item) => item.kind === "proyectos"));
  assert.equal(project.groups.reduce((sum, item) => sum + item.value, 0), project.totalProject);
  assert.deepEqual(project.groups.map((item) => Number(item.id)), project.groups.map((item) => Number(item.id)).sort((a, b) => a - b));
  for (const filters of [{ comuna: "06102" }, { region: "07" }]) {
    const empty = buildDashboardAnalysis({ ...demoData, recursos: [], proyectos: [] }, filters);
    assert.equal(empty.groups.length, 0);
  }
});

test("enlaces al dashboard transfieren CUT y filtros o zona temporal por React Router", () => {
  const url = new URL(dashboardLink({ comuna: "06301", area: "2", anio: "2026", zoneId: "zona-1" }), "https://sigat.test");
  assert.deepEqual(Object.fromEntries(url.searchParams), { comuna: "06301", area: "2", anio: "2026", analisis: "zona-1", origen: "mapa" });
});

test("una zona ausente preserva las demás y los filtros en el retorno al mapa", () => {
  const available = { id: "zona-2", geometry: polygon };
  const result = resolveSpatialZones([available], "zona-1,zona-2");
  assert.deepEqual(result, { selected: [available], missing: ["zona-1"] });
  const filters = { comuna: "06301", area: "2", subarea: "espacios-plazas", anio: "2026", zona: "3", tipo: "recursos" };
  assert.deepEqual(readSpatialFilters(spatialMapParams("zona=zona-2", "zona-1,zona-2", filters), true), filters);
});

test("la validación temporal rechaza cruces, anillos abiertos y coordenadas inválidas", () => {
  const invalid = (ring) => validateTemporaryPolygon({ type: "Polygon", coordinates: [ring] }, regionBounds);
  assert.equal(invalid([[-71.01,-34.60],[-70.97,-34.56],[-71.01,-34.56],[-70.98,-34.60],[-71.01,-34.60]]), false);
  assert.equal(invalid(polygon.coordinates[0].slice(0, 4)), false);
  assert.equal(invalid([polygon.coordinates[0][0], null, polygon.coordinates[0][2], polygon.coordinates[0][0]]), false);
  assert.equal(invalid([[-71.01,-34.60],[-70.99,-34.60],[-70.97,-34.60],[-71.01,-34.60]]), false);
});

test("el almacén limita las coordenadas acumuladas y conserva el original si rechaza una edición", () => {
  const circle = (size) => {
    const ring = Array.from({ length: size }, (_, index) => {
      const angle = index * 2 * Math.PI / size;
      return [-71 + .05 * Math.cos(angle), -34.55 + .05 * Math.sin(angle)];
    });
    return { type: "Polygon", coordinates: [[...ring, ring[0]]] };
  };
  const store = createAnalysisStore();
  const first = store.add(circle(2600));
  const second = store.add(circle(2300));
  assert.throws(() => store.add(circle(150)), /5.000/);
  assert.throws(() => store.update(second.id, circle(2600)), /5.000/);
  assert.deepEqual(store.getSnapshot().zones, [first, second]);
});
