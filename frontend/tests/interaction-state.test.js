import test from "node:test";
import assert from "node:assert/strict";
import { hasDraftChanges } from "../src/utils/formDraft.js";
import { resolveRouteFilters, savedRoute, updateRouteFilters } from "../src/utils/routeFilters.js";

test("la URL explícita se interpreta completa y sin rellenar filtros omitidos", () => {
  const defaults = { anio: "2026", area: "4" };
  assert.equal(resolveRouteFilters("", defaults).get("area"), "4");
  assert.equal(resolveRouteFilters("?comuna=06301", defaults).get("area"), null);
  assert.equal(resolveRouteFilters("?anio=&comuna=06301", defaults).get("anio"), "");
  assert.equal(savedRoute("/mapa", "mapa-regional"), "/mapa");
});

test("limpiar filtros de análisis conserva el territorio y las pestañas", () => {
  const context = resolveRouteFilters("?municipio=06301&pestana=registros&area=4&anio=2026");
  const reset = updateRouteFilters(context, { area: null, anio: "" });
  assert.equal(reset.toString(), "municipio=06301&pestana=registros");
  assert.equal(context.get("area"), "4");
  assert.equal(updateRouteFilters(reset, { area: 0 }).get("area"), "0");
});

test("un formulario restaurado a sus valores iniciales se considera intacto", () => {
  const initial = { nombre: "Plaza", categoria_id: 4, anio: 2026, descripcion: null };
  assert.equal(hasDraftChanges(initial, { ...initial, anio: "2026", descripcion: "" }), false);
  assert.equal(hasDraftChanges(initial, { ...initial, categoria_id: "5" }), true);
  assert.equal(hasDraftChanges(initial, { ...initial, nombre: "" }), true);
});
