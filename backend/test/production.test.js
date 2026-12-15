const test = require("node:test");
const assert = require("node:assert/strict");
const { rootCertificates } = require("node:tls");
const { randomUUID } = require("node:crypto");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");
const { serve } = require("../test-support/http");

const origin = "https://sigat.example";
const local = { DB_HOST: "localhost", DB_USER: "app", DB_PASSWORD: randomUUID(), DB_NAME: "sigat", JWT_SECRET: randomUUID() };
const production = { ...local, NODE_ENV: "production", CORS_ORIGINS: origin };

test("PostgreSQL local y TLS verificado con CA del sistema o personalizada", () => {
  assert.equal(loadConfig(local).database.ssl, false);
  assert.equal(loadConfig({ ...local, DB_SSL: "false" }).database.ssl, false);
  assert.deepEqual(loadConfig(production).database.ssl, { rejectUnauthorized: true });
  const ca = rootCertificates[0].trim();
  for (const DB_SSL_CA of [ca, ca.replaceAll("\n", "\\n")]) {
    const config = loadConfig({ ...local, DB_SSL: "true", DB_SSL_CA });
    assert.deepEqual(config.database.ssl, { rejectUnauthorized: true, ca });
  }
  assert.throws(() => loadConfig({ ...local, DB_SSL: "no-verify" }), /DB_SSL/);
  assert.throws(() => loadConfig({ ...local, DB_SSL_CA: ca }), /DB_SSL_CA/);
  assert.throws(() => loadConfig({ ...production, DB_SSL_CA: "inválida" }), /DB_SSL_CA/);
});

test("producción admite solo orígenes HTTPS exactos y conserva CORS con credenciales", async (t) => {
  for (const CORS_ORIGINS of ["", "https://*.example", "http://sigat.example", origin + "/api"]) {
    assert.throws(() => loadConfig({ ...production, CORS_ORIGINS }), /CORS_ORIGINS/);
  }
  const request = await serve(t, createApp({ config: loadConfig(production) }));
  const preflight = await request("/api/auth/login", { method: "OPTIONS", headers: {
    Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-sigat-session,content-type",
  } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
  assert.match(preflight.headers.get("access-control-allow-headers"), /x-sigat-session/);
  assert.equal((await request("/api/health")).status, 200);
  for (const Origin of ["null", origin + ".externo.example"]) {
    assert.equal((await request("/api/health", { headers: { Origin } })).status, 403);
  }
});

test("sesión web en producción exige origen al escribir y protege la cookie al entrar y salir", async (t) => {
  const config = loadConfig({ ...production, SIGAT_SECURE_COOKIES: "false" });
  const password = randomUUID();
  const user = { id: 7, email: "test@example.org", estado: "Activa", role: "consultor",
    passwordHash: await require("bcrypt").hash(password, 4) };
  const users = { findByEmail: async () => user, findById: async () => user };
  const request = await serve(t, createApp({ config, users }));
  const headers = { "Content-Type": "application/json", "X-SIGAT-Session": "cookie" };
  const login = { method: "POST", headers, body: JSON.stringify({ email: user.email, password }) };
  assert.equal((await request("/api/auth/login", login)).status, 403);
  const response = await request("/api/auth/login", { ...login, headers: { ...headers, Origin: origin } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.token, undefined);
  const Cookie = response.headers.get("set-cookie").split(";")[0];
  assert.match(Cookie, /^sigat_session=.+/);
  assert.equal((await request("/api/auth/session", { headers: { Cookie } })).status, 200);
  assert.equal((await request("/api/auth/logout", { method: "POST", headers: { Cookie } })).status, 403);
  const logout = await request("/api/auth/logout", { method: "POST", headers: { Cookie, Origin: origin } });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /^sigat_session=;/);
  for (const result of [response, logout]) {
    const value = result.headers.get("set-cookie");
    for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api"]) assert.ok(value.includes(flag));
    assert.doesNotMatch(value, /Domain=/i);
  }
});
