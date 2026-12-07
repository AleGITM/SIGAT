import assert from "node:assert/strict";
import test from "node:test";
import { assertIsolatedDatabase, assertNoExternalTarget } from "./browser/environment.mjs";

test("la suite de navegador rechaza un servidor externo aunque sea localhost", () => {
  assert.throws(() => assertNoExternalTarget({ SIGAT_BROWSER_URL: "http://127.0.0.1:5173" }), /propio entorno aislado/);
  assert.throws(() => assertNoExternalTarget({ SIGAT_BROWSER_URL: "" }), /propio entorno aislado/);
  assert.doesNotThrow(() => assertNoExternalTarget({}));
});

test("una conexión de navegador exige el nombre, el identificador del clúster y el socket privado", () => {
  const expected = { database: "sigat_pruebas_navegador", cluster: "sigat_browser_expected" };
  const isolated = { ...expected, socket: true };
  for (const candidate of [{ ...isolated, socket: false }, { ...isolated, database: "sigat" }, { ...isolated, cluster: "other" }]) {
    assert.throws(() => assertIsolatedDatabase(candidate, expected), /clúster efímeros/);
  }
  assert.doesNotThrow(() => assertIsolatedDatabase(isolated, expected));
});
