import assert from "node:assert/strict";
import test from "node:test";
import { areaIds, iconPositions } from "../src/components/territory/polygonAreas.js";

const viewport = { x: 390, y: 360 };
const ring = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }];

test("las capas usan los agregados de cada superficie, sin inferir áreas del detalle", () => {
  const area = { dimension: "area", clave: "3" };
  const result = { registros: [], distribucion: [{ dimension: "comuna", clave: "06301" }, area] };
  assert.deepEqual(areaIds(result, 0), [3]);
  assert.deepEqual(areaIds({ ...result, areasPorPoligono: [[], [2, 5]] }, 0), []);
  assert.deepEqual(areaIds({ individuales: [{ areas: [] }, { areas: [area] }] }, 1), [3]);
});

test("los iconos evitan huecos, bordes de pantalla y otras capas al compartir la superficie", () => {
  const rings = [ring(-100, -100, 600, 600), ring(80, 80, 200, 200)];
  const original = structuredClone(rings);
  const first = iconPositions(rings, 8, viewport);
  const next = iconPositions(rings, 8, viewport, first);
  assert.equal(first.length, 8);
  assert.equal(next.length, 8);
  const all = first.concat(next);
  for (const [i, { x, y, size }] of all.entries()) {
    const r = size / 2;
    assert.ok(x >= r && y >= r && x + r <= viewport.x && y + r <= viewport.y);
    assert.ok(x + r <= 80 || x - r >= 280 || y + r <= 80 || y - r >= 280);
    for (const prev of all.slice(0, i)) {
      assert.ok(Math.max(Math.abs(x - prev.x), Math.abs(y - prev.y)) >= r + prev.size / 2);
    }
  }
  assert.deepEqual(rings, original);
});

test("una geometría discontinua usa solo las partes visibles y respeta espacios estrechos", () => {
  const rings = [ring(-200, 10, 40, 80), ring(100, 100, 60, 70), ring(220, 100, 60, 70)];
  const slots = iconPositions(rings, 8, viewport);
  assert.equal(slots.length, 8);
  assert.ok(slots.every(({ x, size }) => size >= 18 && ((x >= 100 && x <= 160) || (x >= 220 && x <= 280))));
  assert.deepEqual(iconPositions([rings[0]], 2, viewport), []);
});
