const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { setTimeout: pause } = require("node:timers/promises");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");
const { createPool } = require("../config/database");
const { serve } = require("../test-support/http");

test("Express consulta PostGIS y las fichas municipales con el rol de aplicación", {
  skip: process.env.SIGAT_TEST_POSTGRES !== "1",
}, async (t) => {
  const config = loadConfig();
  assert.equal(config.database.database, "sigat_integration");
  assert.equal(config.database.user, "sigat_app");
  assert.ok(config.database.port > 1024);
  assert.ok(path.isAbsolute(config.database.host), "Se requiere el directorio del socket privado");

  const pool = createPool(config.database);
  t.after(() => pool.end());
  const identity = await pool.query(`
    SELECT current_database() AS database, session_user AS login, current_user AS role,
           current_setting('port')::integer AS port, inet_server_addr() IS NULL AS socket
  `);
  assert.deepEqual(identity.rows[0], {
    database: "sigat_integration",
    login: "sigat_app",
    role: "sigat_app",
    port: config.database.port,
    socket: true,
  });

  const request = await serve(t, createApp({ config, pool }));
  const response = await request("/api/health/db");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "OK");

  const { rows } = await pool.query('SELECT "comunaId", geometry FROM sigat_api.limites_comunales');
  assert.equal(rows.length, 33);
  assert.equal(new Set(rows.map(({ comunaId }) => comunaId)).size, 33);
  for (const { comunaId, geometry } of rows) {
    assert.match(comunaId, /^06\d{3}$/);
    assert.equal(geometry.type, "MultiPolygon");
    assert.ok(Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0);
  }
  const catalogResponse = await request("/api/municipalidades");
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  assert.equal(catalog.status, "OK");
  assert.deepEqual(catalog.data.map(({ id }) => id), rows.map(({ comunaId }) => comunaId).sort());
  assert.ok(catalog.data.every(({ aliases }) => Array.isArray(aliases)));
  const aliasesResponse = await request("/api/municipalidades?buscar=marchigue");
  assert.equal(aliasesResponse.status, 200);
  assert.deepEqual((await aliasesResponse.json()).data.map(({ id }) => id), ["06204"]);

  const detailResponse = await request("/api/municipalidades/06101");
  assert.equal(detailResponse.status, 200);
  const { data: rancagua } = await detailResponse.json();
  assert.equal(rancagua.id, "06101");
  assert.ok(rancagua.direccion.valor && rancagua.telefono.valor && rancagua.correo.valor && rancagua.sitioWeb.valor);
  assert.equal(rancagua.fotografia.src, "/territory/photos/rancagua.jpg");

  const pendingResponse = await request("/api/municipalidades/06106");
  assert.equal(pendingResponse.status, 200);
  const { data: graneros } = await pendingResponse.json();
  assert.equal(graneros.edificio.coordinates, null);
  assert.equal(graneros.fotografia, null);
});


test("abortar HTTP cancela en PostgreSQL y reserva la conexión hasta confirmar y limpiar", {
  skip: process.env.SIGAT_TEST_POSTGRES !== "1",
  timeout: 10000,
}, async (t) => {
  const config = loadConfig();
  assert.equal(config.database.database, "sigat_integration");
  assert.equal(config.database.user, "sigat_app");
  assert.ok(config.database.port > 1024 && path.isAbsolute(config.database.host));

  const pool = createPool({ ...config.database, max: 1 });
  const cancellation = createPool({ ...config.database, max: 1 });
  const ack = Promise.withResolvers();
  const cancelled = Promise.withResolvers();
  const operation = Promise.withResolvers();
  const controller = new AbortController();
  t.after(async () => {
    controller.abort();
    ack.resolve();
    await Promise.all([pool.end(), cancellation.end()]);
  });
  const { rows: [identity] } = await cancellation.query(
    "SELECT current_database() AS database, inet_server_addr() IS NULL AS socket",
  );
  assert.deepEqual(identity, { database: "sigat_integration", socket: true });

  const checkouts = [];
  const releases = [];
  const geoPool = { async connect() {
    const client = await pool.connect();
    checkouts.push(client.processID);
    return {
      processID: client.processID,
      query(query) {
        if (!query.text?.includes("medir_distancia")) return client.query(query);
        operation.resolve(client.processID);
        // El servidor ejecuta una lectura lenta real; el test no escribe ni toma bloqueos.
        return client.query("SELECT 1 AS data FROM pg_sleep(30)").catch((error) => {
          cancelled.resolve(error.code);
          throw error;
        });
      },
      release(error) {
        releases.push(error);
        client.release(error);
      },
    };
  } };
  const confirmed = Promise.withResolvers();
  const geoCancellationPool = { async query(query) {
    const result = await cancellation.query(query);
    confirmed.resolve(result.rows[0].pg_cancel_backend);
    await ack.promise;
    return result;
  } };
  const request = await serve(t, createApp({ config, pool, geoPool, geoCancellationPool }));
  const pending = request("/api/territorio/distancia", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
    body: JSON.stringify({ inicio: [-71, -34.5], termino: [-71.1, -34.5] }),
  }).catch((error) => error);
  const pid = await operation.promise;
  const deadline = Date.now() + 1500;
  let started = false;
  while (!started && Date.now() < deadline) {
    const { rows } = await cancellation.query("SELECT wait_event FROM pg_stat_activity WHERE pid=$1", [pid]);
    started = rows[0]?.wait_event === "PgSleep";
    if (!started) await pause(10);
  }
  assert.ok(started, "PostgreSQL debe estar ejecutando la lectura al abortar");
  controller.abort();
  assert.equal((await pending).name, "AbortError");
  assert.equal(await confirmed.promise, true);
  assert.equal(await cancelled.promise, "57014");
  assert.deepEqual(releases, [], "El backend sigue reservado mientras se confirma la señal");
  ack.resolve();

  const next = await request("/api/territorio/punto?longitud=-71&latitud=-34.5");
  assert.equal(next.status, 200);
  assert.equal((await next.json()).status, "OK");
  assert.deepEqual(checkouts, [pid, pid], "La consulta posterior reutiliza la conexión limpia");
  assert.deepEqual(releases, [undefined, undefined]);
});
