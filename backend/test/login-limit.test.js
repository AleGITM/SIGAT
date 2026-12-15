const assert = require("node:assert/strict");
const test = require("node:test");
const { createLoginLimit } = require("../middleware/login-limit");

function attempt(limit, email, ip) {
  const headers = new Map();
  let error;
  limit({ ip, input: { body: { email } } }, { set: (key, value) => headers.set(key, value) }, (result) => { error = result; });
  return { error, headers };
}

test("limita por cuenta normalizada y por dirección, y reabre la ventana al vencer", () => {
  let time = 1;
  const limit = createLoginLimit({ now: () => time, windowMs: 5000, byAccount: 2, byAddress: 3 });
  assert.equal(attempt(limit, " Cuenta@example.test ", "a").error, undefined);
  assert.equal(attempt(limit, "CUENTA@example.test", "b").error, undefined);
  const blocked = attempt(limit, "cuenta@example.test", "c");
  assert.equal(blocked.error.status, 429);
  assert.equal(blocked.headers.get("Retry-After"), "5");
  assert.equal(attempt(limit, "otra@example.test", "a").error, undefined);
  assert.equal(attempt(limit, "tercera@example.test", "a").error, undefined);
  assert.equal(attempt(limit, "cuarta@example.test", "a").error.code, "LOGIN_LIMIT");
  time += 5001;
  assert.equal(attempt(limit, "cuenta@example.test", "a").error, undefined);
});

test("el límite de memoria no expulsa contadores activos", () => {
  const limit = createLoginLimit({ capacity: 2, byAccount: 1 });
  assert.equal(attempt(limit, "primera@example.test", "a").error, undefined);
  assert.equal(attempt(limit, "segunda@example.test", "b").error.status, 429);
  assert.equal(attempt(limit, "primera@example.test", "a").error.status, 429);
});

test("la API responde 429 antes de consultar la identidad cuando agota el cupo", async (t) => {
  const { createApp } = require("../app");
  const { HttpError } = require("../middleware/http");
  const { serve } = require("../test-support/http");
  let identityReads = 0;
  const request = await serve(t, createApp({
    config: { origins: [] },
    users: {
      async findByEmail() {
        identityReads++;
        throw new HttpError(503, "AUTH_UNAVAILABLE", "Identidad de pruebas no disponible");
      },
    },
  }));
  for (let attempt = 0; attempt <= 10; attempt++) {
    const response = await request("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "cuenta@fixtures.invalid", password: "valor de prueba" }),
    });
    assert.equal(response.status, attempt < 10 ? 503 : 429);
    if (attempt === 10) {
      assert.equal((await response.json()).code, "LOGIN_LIMIT");
      assert.ok(Number(response.headers.get("retry-after")) > 0);
    }
  }
  assert.equal(identityReads, 10);
});

test("los inicios de sesión exitosos no consumen el cupo y los fallidos sí", () => {
  const limit = createLoginLimit({ byAccount: 2, byAddress: 3 });
  function finished(email, ip, statusCode) {
    let finish;
    let error;
    const res = { statusCode, set() {}, once: (event, listener) => { if (event === "finish") finish = listener; } };
    limit({ ip, input: { body: { email } } }, res, (result) => { error = result; });
    if (!error) finish();
    return error;
  }
  for (let i = 0; i < 10; i++) assert.equal(finished("cuenta@example.test", "a", 200), undefined);
  assert.equal(finished("cuenta@example.test", "a", 401), undefined);
  assert.equal(finished("cuenta@example.test", "a", 401), undefined);
  assert.equal(finished("cuenta@example.test", "a", 401).code, "LOGIN_LIMIT");
  assert.equal(finished("otra@example.test", "a", 401), undefined);
  assert.equal(finished("tercera@example.test", "a", 200).code, "LOGIN_LIMIT");
});
