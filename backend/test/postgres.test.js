const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");
const { createPool } = require("../config/database");
const { serve } = require("../test-support/http");

test("Express consulta PostgreSQL y PostGIS reales con el pool de producción", {
  skip: process.env.SIGAT_TEST_POSTGRES !== "1",
}, async (t) => {
  const config = loadConfig();
  const pool = createPool(config.database);
  t.after(() => pool.end());
  const request = await serve(t, createApp({ config, pool }));
  const response = await request("/api/health/db");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "OK");
  const result = await pool.query("SELECT current_database() AS database, current_user AS role, ST_AsText(ST_MakePoint(-70.66, -33.45)) AS point");
  assert.deepEqual(result.rows[0], {
    database: config.database.database,
    role: config.database.user,
    point: "POINT(-70.66 -33.45)",
  });
});
