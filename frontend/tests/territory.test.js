import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { municipalities, regionMetadata, getMunicipalBuildingPoint, getRecordPoint } from "../src/data/territory.js";
import { areaCatalog, reconcileAreaCatalog } from "../src/data/areaCatalog.js";
import { demoData } from "../src/data/demoData.js";
import { createDemoStore } from "../src/services/demoStore.js";

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const boundaries = read("../public/territory/ohiggins-comunas.geojson");
const sourcePoints = read("../src/data/territory/sources/municipios-ohiggins.json");
const sourcePolygons = read("../src/data/territory/sources/comunas-sma.json");
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

test("33 comunas CUT: 17 Cachapoal, 6 Cardenal Caro, 10 Colchagua; sin duplicados", () => {
  const codes = [...Array.from({ length: 17 }, (_, i) => String(6101 + i).padStart(5, "0")), ...Array.from({ length: 6 }, (_, i) => String(6201 + i).padStart(5, "0")), ...Array.from({ length: 10 }, (_, i) => String(6301 + i).padStart(5, "0"))];
  assert.deepEqual(municipalities.map((item) => item.id), codes);
  assert.equal(new Set(municipalities.map((item) => item.id)).size, 33);
  assert.equal(municipalities.filter((item) => item.provincia === "Cachapoal").length, 17);
  assert.equal(municipalities.filter((item) => item.provincia === "Cardenal Caro").length, 6);
  assert.equal(municipalities.filter((item) => item.provincia === "Colchagua").length, 10);
  assert.equal(demoData.areas.length, 8);
});

test("límites oficiales: 33 geometrías, códigos y vértices preservados, encuadre regional completo", () => {
  assert.equal(boundaries.features.length, 33);
  const actualBbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const feature of boundaries.features) {
    const source = sourcePolygons.features.find((item) => item.attributes.CUT_COM === feature.properties.codigo);
    assert.equal(source.attributes.COMUNA, feature.properties.nombre);
    const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    const sourceVertices = new Set(source.geometry.rings.flat().map((point) => point.join(",")));
    for (const polygon of polygons) for (const ring of polygon) {
      assert.deepEqual(ring[0], ring.at(-1));
      for (const point of ring) {
        assert.ok(sourceVertices.has(point.join(",")));
        actualBbox[0] = Math.min(actualBbox[0], point[0]); actualBbox[1] = Math.min(actualBbox[1], point[1]);
        actualBbox[2] = Math.max(actualBbox[2], point[0]); actualBbox[3] = Math.max(actualBbox[3], point[1]);
      }
    }
    assert.equal(polygons.flat(2).length, source.geometry.rings.flat().length);
  }
  assert.deepEqual(actualBbox, regionMetadata.bbox);
  const hash = (file) => crypto.createHash("sha256").update(fs.readFileSync(new URL(file, import.meta.url))).digest("hex");
  assert.equal(hash("../src/data/territory/sources/comunas-sma.json"), regionMetadata.sources.boundaries.sha256);
  assert.equal(hash("../src/data/territory/sources/municipios-subdere.zip"), regionMetadata.sources.buildings.sha256);
});

test("cada marcador procede de un punto municipal oficial exacto, dentro de su comuna; tres conflictos excluidos", () => {
  let shown = 0;
  for (const municipality of municipalities) {
    const point = getMunicipalBuildingPoint(municipality);
    if (!point) { assert.ok(["06106", "06115", "06305"].includes(municipality.id)); assert.equal(municipality.edificio.estado, "pendiente"); continue; }
    shown++;
    const source = sourcePoints.find((item) => item.CUT_2018 === municipality.id);
    assert.deepEqual(point, source.coordinates);
    assert.equal(municipality.edificio.sourceRecordId, source.OBJECTID);
    assert.equal(municipality.edificio.tipo, "edificio-municipal");
    const feature = boundaries.features.find((item) => item.properties.codigo === municipality.id);
    const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    assert.ok(polygons.some((polygon) => inRing(point, polygon[0]) && !polygon.slice(1).some((hole) => inRing(point, hole))));
    assert.ok(municipality.edificio.fuente.startsWith("https://geoportal.cl/"));
  }
  assert.equal(shown, 30);
  assert.equal(shown, regionMetadata.counts.marcadores);
});

test("fotografías y contactos tienen procedencia explícita; no hay imágenes o enlaces institucionales inventados", () => {
  const photos = municipalities.filter((item) => item.fotografia);
  assert.equal(photos.length, 9);
  for (const item of photos) {
    const photo = item.fotografia;
    assert.ok(photo.author && photo.date);
    assert.ok(photo.source.startsWith("https://commons.wikimedia.org/wiki/File:"));
    assert.match(photo.license, /^CC BY(?:-SA)? /);
    assert.ok(photo.licenseUrl.startsWith("https://creativecommons.org/licenses/"));
    assert.ok(fs.statSync(new URL(`../public${photo.src}`, import.meta.url)).size > 1000);
  }
  for (const item of municipalities) {
    assert.ok(item.direccion.valor && item.direccion.fuente);
    for (const field of [item.telefono, item.correo, item.sitioWeb]) assert.ok(field.valor && field.fuente);
    assert.match(item.correo.valor, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    assert.ok(["http:", "https:"].includes(new URL(item.sitioWeb.valor).protocol));
  }
});

test("ubicación de edificios y registros separadas: no se geolocaliza un proyecto por su municipalidad", () => {
  for (const record of [...demoData.recursos, ...demoData.proyectos]) assert.equal(getRecordPoint(record), null);
  const point = getMunicipalBuildingPoint(municipalities.find((item) => item.id === "06301"));
  assert.equal(getRecordPoint({ comunaId: "06301", coordinates: point }), null);
  assert.equal(getRecordPoint({ ubicacion: { type: "Point", coordinates: point, verificada: true } }), null);
  const fixture = { ubicacion: { type: "Point", coordinates: point, verificada: true, fuente: "https://example.org/fixture-only" } };
  assert.deepEqual(getRecordPoint(fixture), point);
  assert.equal(getRecordPoint({ ubicacion: { ...fixture.ubicacion, coordinates: [999, 999] } }), null);
  const seed = structuredClone(demoData); seed.recursos[0].ubicacion = fixture.ubicacion;
  const store = createDemoStore(seed);
  const admin = { id: "admin-prueba", name: "Administración", role: "administrador" };
  const correction = store.createRequest(admin, { kind: "recursos", registroId: 1, tipo: "modificacion", justificacion: "Corrección de nombre", draft: { ...seed.recursos[0], nombre: "Nombre de prueba" } });
  store.resolveRequest(admin, correction.id, true, "Corrección aprobada");
  assert.deepEqual(store.getSnapshot().recursos[0].ubicacion, fixture.ubicacion);
  const request = store.createRequest(admin, { kind: "recursos", registroId: 1, tipo: "modificacion", justificacion: "Traslado de prueba", draft: { ...seed.recursos[0], comunaId: "06101" } });
  store.resolveRequest(admin, request.id, true, "Traslado aprobado");
  assert.equal(store.getSnapshot().recursos[0].ubicacion, null);
});

test("ocho áreas con colores exactos y referencias históricas conservadas", () => {
  assert.deepEqual(areaCatalog.map(({ nombre, color }) => [nombre, color]), [
    ["Salud", "#29B6D8"], ["Educación", "#E05B57"], ["Seguridad pública", "#315A87"], ["Áreas verdes y espacios públicos", "#3B9965"],
    ["Deportes y recreación", "#E68B35"], ["Infraestructura y obras públicas", "#8973BA"], ["Desarrollo social", "#C077A5"], ["Medioambiente y servicios municipales", "#648B82"],
  ]);
  assert.equal(new Set(areaCatalog.map((item) => item.id)).size, 8);
  const migrated = reconcileAreaCatalog([{ id: 1, nombre: "Infraestructura", color: "#167d8d", activa: true }, { id: 2, nombre: "Espacios públicos", color: "#4c9575", activa: false }]);
  assert.equal(migrated.find((item) => item.id === 2).activa, false);
  for (const record of [...demoData.recursos, ...demoData.proyectos]) assert.ok(migrated.find((item) => item.id === record.categoria_id)?.subareas.some((subarea) => subarea.id === record.subareaId));
});
