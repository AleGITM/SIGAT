const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../app");
const { hashPassword, verifyPassword } = require("../services/auth.service");
const { serve } = require("../test-support/http");

const config = { origins: [], jwtSecret: "test-only-signing-key-at-least-32-bytes", jwtTtl: 120 };
const record = { nombre: "Plaza", comunaId: "06301", categoria_id: 2, subareaId: "espacios-plazas", anio: 2027, fechaAsignacion: "2027-01-01", prioridad: "Alta", monto_asignado: 0, zona_id: 1 };

function json(method, body, token) {
  return {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  };
}

async function expect(request, path, options, status, code) {
  const response = await request(path, options);
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  if (code) assert.equal(body.code, code);
  return body;
}

const pool = {
  async query(sql) {
    if (sql.includes("sigat_api.subareas")) return { rows: [{ data: true }] };
    if (sql.includes("sigat_api.alta_inversion")) return { rows: [{ data: { ...record, id: 1 } }] };
    if (sql.includes("FROM filtradas")) return { rows: [{ data: [] }] };
    if (sql.includes("leer_solicitudes_inversion") || sql.includes("listar_usuarios")) return { rows: [] };
    throw new Error("Consulta inesperada");
  },
};

test("solo el administrador puede leer y confirmar el punto almacenado, con versión y fuente", async (t) => {
  const jti = require("node:crypto").randomUUID();
  const token = jwt.sign({}, config.jwtSecret, { issuer: "sigat-api", audience: "sigat", subject: "7", jwtid: jti, expiresIn: 120 });
  let role = "funcionario";
  const users = { findById: async (id) => ({ id, role, estado: "Activa", comunaId: "06301" }) };
  const calls = [];
  let failure;
  const db = { async query(sql, args) {
    calls.push([sql, args]);
    if (failure) throw Object.assign(new Error(), { code: failure });
    return { rows: [{ data: null }] };
  } };
  const request = await serve(t, createApp({ config, users, pool: db }));
  const path = "/api/inversiones/recursos/1/ubicacion";
  const body = { version: 2, fuente: "https://geoportal.cl/" };
  const get = { headers: { Authorization: `Bearer ${token}` } };
  const patch = json("PATCH", body, token);
  await expect(request, path, {}, 401);
  await expect(request, path, json("PATCH", body), 401);
  for (role of ["funcionario", "consultor"]) {
    await expect(request, path, get, 403);
    await expect(request, path, patch, 403);
  }
  role = "administrador";
  for (const input of [{ version: 2 }, { fuente: body.fuente }, { ...body, version: 0 },
    { ...body, fuente: "file:///local" }, { ...body, comunaId: "06301" }, { ...body, latitud: -34 }]) {
    await expect(request, path, json("PATCH", input, token), 400);
  }
  assert.equal(calls.length, 0);
  for (const action of [get, patch]) {
    const response = await request(path, action);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    await response.json();
  }
  assert.match(calls[0][0], /sigat_api\.ubicacion_propuesta/);
  assert.deepEqual(calls[0][1], [jti, "recursos", "1"]);
  assert.match(calls[1][0], /sigat_api\.verificar_ubicacion/);
  assert.deepEqual(calls[1][1], [jti, "recursos", "1", 2, body.fuente]);
  failure = "SG412";
  await expect(request, path, patch, 409, "STALE_RECORD");
  failure = "SG413";
  await expect(request, path, patch, 409, "NO_PENDING_LOCATION");
});

test("las rutas retiradas devuelven 404 y no ocultan operaciones de negocio", async (t) => {
  const request = await serve(t, createApp({ config, pool }));
  for (const path of ["/municipalidades/06301/registros", "/usuarios/1", "/areas/1/subareas",
    "/recursos", "/proyectos", "/recursos/1", "/proyectos/1", "/zonas/referencia", "/cancelaciones"]) {
    await expect(request, "/api" + path, {}, 404, "NOT_FOUND");
  }
  for (const [method, path] of [["PUT", "/recursos/1"], ["PUT", "/proyectos/1"],
    ["PATCH", "/areas/1/subareas/infra-equipamiento"], ["POST", "/recursos/1/cancelaciones"], ["PATCH", "/cancelaciones/1"]]) {
    await expect(request, "/api" + path, json(method, {}), 404, "NOT_FOUND");
  }
});

test("contratos públicos validan CUT, filtros y GeoJSON", async (t) => {
  const request = await serve(t, createApp({ config }));
  const business = await serve(t, createApp({ config, pool }));
  await expect(request, "/api/municipalidades/6301", {}, 400, "VALIDATION_ERROR");
  await expect(business, "/api/inversiones/recursos/abc", {}, 400, "VALIDATION_ERROR");
  await expect(business, "/api/dashboard?comuna=06301&comuna=06101", {}, 400, "VALIDATION_ERROR");
  const path = "/api/dashboard/analisis-territorial";
  await expect(request, path, json("POST", { geometry: { type: "Polygon", coordinates: [[null, null, null, null]] } }), 400, "VALIDATION_ERROR");
  const geometry = { type: "Polygon", coordinates: [[[-71, -34], [-71.1, -34], [-71.1, -34.1], [-71, -34]]] };
  await expect(request, path, json("POST", { geometry }), 401, "AUTH_REQUIRED");
  await expect(request, path, json("POST", { geometry: { ...geometry, crs: { type: "name", properties: { name: "EPSG:3857" } } } }), 400);
  await expect(request, "/api/auth/login", { method: "POST", body: "texto" }, 415, "UNSUPPORTED_BODY");
  await expect(request, "/api/auth/login", json("POST", { email: "u@example.org", password: "x" }), 503);
});

test("las selecciones oficiales son públicas y las geometrías personalizadas requieren sesión", async (t) => {
  let role;
  let reads = 0;
  const users = { findById: async (id) => ({ id, role, estado: "Activa", comunaId: "06301" }) };
  const geoPool = { async connect() {
    reads++;
    return { release() {}, async query() { return { rows: [{ data: {} }] }; } };
  } };
  const request = await serve(t, createApp({ config, pool, geoPool, users }));
  const token = jwt.sign({}, config.jwtSecret, { issuer: "sigat-api", audience: "sigat", subject: "7", expiresIn: 120 });
  const geometry = { type: "Polygon", coordinates: [[[-71, -34], [-71.1, -34], [-71.1, -34.1], [-71, -34]]] };
  const mixed = { geometries: [{ comuna: "06301" }, geometry] };
  for (const path of ["/api/territorio/superficie", "/api/dashboard/analisis-territorial", "/api/dashboard/comparacion-territorial"]) {
    const before = reads;
    for (const body of [{ geometry }, mixed, { geometries: [{ type: "MultiPolygon", coordinates: [geometry.coordinates] }] }]) {
      await expect(request, path, json("POST", body), 401, "AUTH_REQUIRED");
    }
    await expect(request, path, json("POST", mixed, "invalido"), 401);
    assert.equal(reads, before);
    await expect(request, path, json("POST", { geometries: [{ comuna: "06301" }, { distrito: "630101" }] }), 200);
    for (role of ["administrador", "funcionario", "consultor"]) {
      await expect(request, path, json("POST", mixed, token), 200);
    }
    assert.equal(reads, before + 4);
  }
  await expect(request, "/api/dashboard/analisis-territorial?detalle=completo", json("POST", mixed), 401);
  await expect(request, "/api/territorio/distancia", json("POST", { inicio: [-71, -34], termino: [-71.1, -34] }), 200);
  const path = "/api/poligonos-personalizados";
  for (const [method, url] of [["GET", path], ["POST", path], ["PATCH", path + "/1"], ["DELETE", path + "/1"]]) {
    await expect(request, url, method === "GET" ? {} : json(method, { geometry }), 401);
  }
});

test("bcrypt, identidad JWT, rol vigente y alcance municipal", async (t) => {
  const password = "password de prueba";
  const passwordHash = await hashPassword(password);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword("incorrecta", passwordHash), false);
  await assert.rejects(hashPassword("á".repeat(37)), { code: "INVALID_PASSWORD" });

  let user = { id: 7, name: "Prueba", email: "u@example.org", role: "funcionario", comunaId: "06301", comunaNombre: "San Fernando", estado: "Activa", passwordHash };
  const users = {
    async findByEmail(email) { return email === user.email ? user : null; },
    async findById(id) { return id === "7" ? user : null; },
  };
  const request = await serve(t, createApp({ config, users, pool }));
  const login = { email: " U@EXAMPLE.ORG ", password };
  await expect(request, "/api/auth/login", json("POST", { ...login, role: "administrador" }), 400, "VALIDATION_ERROR");
  await expect(request, "/api/auth/login", json("POST", { ...login, password: "incorrecta" }), 401, "INVALID_CREDENTIALS");
  for (const invalidHash of [undefined, "invalid-hash"]) {
    user = { ...user, passwordHash: invalidHash };
    await expect(request, "/api/auth/login", json("POST", login), 401, "INVALID_CREDENTIALS");
  }
  user = { ...user, passwordHash };
  const { data } = await expect(request, "/api/auth/login", json("POST", login), 200);
  const { token } = data;
  assert.equal(data.user.role, "funcionario");
  assert.equal(data.user.passwordHash, undefined);
  assert.equal(jwt.decode(token).role, undefined);
  const bearer = { headers: { Authorization: `Bearer ${token}` } };

  await expect(request, "/api/reportes", {}, 200);
  await expect(request, "/api/solicitudes", {}, 401, "AUTH_REQUIRED");
  await expect(request, "/api/solicitudes", { headers: { Authorization: "Bearer a.b.c" } }, 401, "INVALID_TOKEN");
  const expired = jwt.sign({}, config.jwtSecret, { issuer: "sigat-api", audience: "sigat", subject: "7", expiresIn: -1 });
  await expect(request, "/api/solicitudes", { headers: { Authorization: `Bearer ${expired}` } }, 401, "INVALID_TOKEN");
  await expect(request, "/api/reportes", bearer, 200);
  await expect(request, "/api/usuarios", bearer, 403);
  await expect(request, "/api/solicitudes", bearer, 200);
  await expect(request, "/api/recursos", json("POST", { ...record, monto_asignado: 1.25 }, token), 400);
  await expect(request, "/api/recursos", json("POST", { ...record, ubicacion: { verificada: true } }, token), 400);
  const create = json("POST", record, token);
  await expect(request, "/api/recursos", create, 400, "INVALID_OPERATION_KEY");
  create.headers["Idempotency-Key"] = "40000000-0000-4000-8000-000000000001";
  await expect(request, "/api/recursos", create, 201);
  await expect(request, "/api/recursos", json("POST", { ...record, comunaId: "06101" }, token), 403);
  const review = json("PATCH", { aprobada: true, resolucion: "Duplicado confirmado" }, token);
  await expect(request, "/api/solicitudes/1/resolucion", review, 403);
  user = { ...user, role: "consultor" };
  await expect(request, "/api/recursos", json("POST", record, token), 403);
  user = { ...user, role: "administrador" };
  await expect(request, "/api/usuarios", bearer, 200);
  user = { ...user, estado: "Inactiva" };
  await expect(request, "/api/auth/session", bearer, 401);
});
