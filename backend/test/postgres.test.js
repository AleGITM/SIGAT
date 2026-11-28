const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");
const { createPool } = require("../config/database");
const { serve } = require("../test-support/http");

test("Express consulta los límites PostGIS con el rol de aplicación", {
  skip: process.env.SIGAT_TEST_POSTGRES !== "1",
}, async (t) => {
  const config = loadConfig();
  assert.equal(config.database.database, "sigat_integration");
  assert.equal(config.database.user, "sigat_app");
  assert.equal(config.database.port, 55441);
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
    port: 55441,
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
});
