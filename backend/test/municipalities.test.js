const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../app");
const { serve } = require("../test-support/http");

const config = { origins: [] };
const catalog = [
  { id: "06204", nombre: "Marchigüe", municipalidad: "Municipalidad de Marchigüe", aliases: ["Marchihue"], provincia: "Cardenal Caro", provinciaId: "062", regionId: "06", edificio: { coordinates: null }, fotografia: null },
  { id: "06301", nombre: "San Fernando", municipalidad: "Municipalidad de San Fernando", aliases: [], provincia: "Colchagua", provinciaId: "063", regionId: "06", edificio: { coordinates: [-70.99, -34.58] }, fotografia: null },
];
const contacts = { direccion: { valor: "Calle de prueba", fuente: "https://example.test/", ambito: "Institucional" }, telefono: null, correo: null, sitioWeb: null };

function poolWithCatalog() {
  return {
    async query(statement, values) {
      assert.match(statement, /FROM sigat_api\.municipalidades/);
      assert.equal(values.length, 1);
      if (statement.includes("WHERE id = $1")) {
        return { rows: catalog.filter(({ id }) => id === values[0]).map((row) => ({ ...row, ...contacts })) };
      }
      assert.match(statement, /provincia = \$1/);
      assert.match(statement, /ORDER BY id/);
      return { rows: catalog.filter(({ provincia }) => values[0] === null || provincia === values[0]) };
    },
  };
}

async function expect(request, path, status) {
  const response = await request(`/api/municipalidades${path}`);
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

test("lista municipalidades por CUT y combina búsqueda con provincia", async (t) => {
  const request = await serve(t, createApp({ config, pool: poolWithCatalog() }));
  assert.deepEqual(await expect(request, "", 200), { status: "OK", data: catalog });
  for (const filter of ["MARCHIGUE", "marchihue", "06204"]) {
    assert.deepEqual((await expect(request, `?buscar=${filter}&provincia=Cardenal%20Caro`, 200)).data, [catalog[0]]);
  }
  assert.deepEqual(await expect(request, "?buscar=marchigue&provincia=Colchagua", 200), { status: "OK", data: [] });
  assert.equal((await expect(request, "?provincia=Desconocida", 400)).code, "VALIDATION_ERROR");
});

test("la ficha conserva el CUT y los nulos; distingue CUT inexistente e inválido", async (t) => {
  const request = await serve(t, createApp({ config, pool: poolWithCatalog() }));
  assert.deepEqual(await expect(request, "/06204", 200), { status: "OK", data: { ...catalog[0], ...contacts } });
  assert.equal((await expect(request, "/06999", 404)).code, "MUNICIPALITY_NOT_FOUND");
  assert.equal((await expect(request, "/6301", 400)).code, "VALIDATION_ERROR");
});

test("un fallo de conexión devuelve 503 sin exponer el mensaje del controlador", async (t) => {
  const pool = { async query() { throw Object.assign(new Error("detalle interno"), { code: "ECONNREFUSED" }); } };
  const request = await serve(t, createApp({ config, pool }));
  for (const path of ["", "/06301"]) {
    assert.deepEqual(await expect(request, path, 503), {
      status: "ERROR", code: "DATABASE_UNAVAILABLE", message: "La consulta municipal no está disponible en este momento",
    });
  }
});
