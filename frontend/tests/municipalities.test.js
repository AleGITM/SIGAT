import test from "node:test";
import assert from "node:assert/strict";
import { readMunicipalities } from "../src/services/municipalities.js";

const municipality = { id: "06106", edificio: { coordinates: null }, fotografia: null, correo: null };

test("consulta catálogo y ficha por CUT sin convertir los códigos ni sustituir nulos", async (t) => {
  const signal = new AbortController().signal;
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.signal, signal);
    const data = url.endsWith("/municipalidades") ? [municipality] : municipality;
    return Response.json({ status: "OK", data });
  });

  assert.deepEqual(await readMunicipalities(undefined, signal), [municipality]);
  assert.deepEqual(await readMunicipalities("06106", signal), municipality);
  assert.deepEqual(fetchMock.mock.calls.map(({ arguments: args }) => args[0]), [
    "/api/municipalidades", "/api/municipalidades/06106",
  ]);
});

test("una ficha inexistente se distingue de una API no disponible", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ status: "ERROR", code: "MUNICIPALITY_NOT_FOUND" }, { status: 404 })
  );
  assert.equal(await readMunicipalities("06999"), null);
  fetchMock.mock.mockImplementation(async () => new Response("no disponible", { status: 502 }));
  await assert.rejects(readMunicipalities("06106"));
  fetchMock.mock.mockImplementation(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(readMunicipalities(undefined), /Failed to fetch/);
});

test("una lista vacía es válida y una respuesta para otro CUT se rechaza", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json({ status: "OK", data: [] }));
  assert.deepEqual(await readMunicipalities(undefined), []);
  fetchMock.mock.mockImplementation(async () => Response.json({ status: "OK", data: municipality }));
  await assert.rejects(readMunicipalities("06301"), /información municipal/);
});
