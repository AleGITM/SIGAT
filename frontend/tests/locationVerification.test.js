import test from "node:test";
import assert from "node:assert/strict";
import { investments } from "../src/services/investments.js";
import { getRecordPoint, getMunicipalBuildingPoint, municipalities } from "../src/data/territory.js";
import { proposedLocation } from "../src/services/recordLocation.js";

test("la consulta privada permite cancelar la lectura y confirma solo versión y fuente", async (t) => {
  const { signal } = new AbortController();
  const fuente = "https://geoportal.cl/";
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ status: "OK", data: null }));
  for (const kind of ["recursos", "proyectos"]) {
    await investments.proposedLocation(kind, 1, signal);
    await investments.verifyLocation(kind, 1, 2, fuente);
    const [read, write] = fetch.mock.calls.slice(-2).map((call) => call.arguments);
    assert.equal(read[0], `/api/inversiones/${kind}/1/ubicacion`);
    assert.equal(read[1].signal, signal);
    assert.equal(read[1].cache, "no-store");
    assert.equal(read[1].method, "GET");
    assert.equal(write[0], read[0]);
    assert.equal(write[1].method, "PATCH");
    assert.deepEqual(JSON.parse(write[1].body), { version: 2, fuente });
  }
});

test("las coordenadas con fuente requieren verificación explícita para el mapa", () => {
  const coordinates = municipalities.map(getMunicipalBuildingPoint).find(Boolean);
  const [longitud, latitud] = coordinates;
  const ubicacion = proposedLocation({ longitud, latitud, fuenteUbicacion: "https://geoportal.cl/" });
  assert.equal(getRecordPoint({ ubicacion }), null);
  assert.deepEqual(getRecordPoint({ ubicacion: { ...ubicacion, verificada: true } }), coordinates);
});
