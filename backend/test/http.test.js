const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

test("validación de configuración, orígenes y secreto", () => {
  const env = { DB_HOST: "localhost", DB_NAME: "sigat", DB_USER: "app", DB_PASSWORD: "test", JWT_SECRET: "x".repeat(32) };
  assert.equal(loadConfig(env).database.port, 5432);
  assert.throws(() => loadConfig({ ...env, PORT: "12x" }), /PORT/);
  assert.throws(() => loadConfig({ ...env, CORS_ORIGINS: "*" }), /CORS_ORIGINS/);
  assert.throws(() => loadConfig({ ...env, JWT_SECRET: "" }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...env, DB_PASSWORD: "" }), /DB_PASSWORD/);
});

test("salud HTTP y SQL, CORS, ruta inexistente y JSON inválido", async (t) => {
  let available = true;
  const pool = { async query(sql) {
    assert.equal(sql, "SELECT 1");
    if (!available) throw Object.assign(new Error("secret"), { code: "TEST_OFFLINE" });
  } };
  const request = await serve(t, createApp({ config: { origins: ["http://localhost:5173"] }, pool }));
  let response = await request("/api/health", { headers: { Origin: "http://localhost:5173" } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal((await response.json()).status, "OK");
  response = await request("/api/health/db");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "OK");
  available = false;
  response = await request("/api/health/db");
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "DATABASE_UNAVAILABLE");
  for (const [path, options, status, code] of [
    ["/api/no-existe", {}, 404, "NOT_FOUND"],
    ["/api/health", { headers: { Origin: "https://invalid.example" } }, 403, "ORIGIN_NOT_ALLOWED"],
    ["/api/health", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }, 400, "INVALID_JSON"],
  ]) {
    response = await request(path, options);
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }
});

module.exports = { serve };
