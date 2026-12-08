import assert from "node:assert/strict";
import test from "node:test";
import { submitCreate } from "../src/services/createOperation.js";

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
