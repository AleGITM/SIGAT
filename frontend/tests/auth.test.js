import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, PERMISSIONS as P, hasPermission, canAccessRecord, canModifyRecord } from "../src/config/permissions.js";
import { authService } from "../src/services/authService.js";

const funcionario = { role: ROLES.FUNCIONARIO, comunaId: "06301" };
test("invitado sin cuenta solo tiene acceso público", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission(null, permission), [P.VIEW_PUBLIC, P.VIEW_REPORTS].includes(permission));
});
test("administrador accede a todos los permisos", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission({ role: ROLES.ADMIN }, permission), true);
});
test("consultor consulta, reporta y usa filtros avanzados sin modificar", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission({ role: ROLES.CONSULTOR }, permission), [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.ADVANCED_FILTERS, P.VIEW_REQUESTS, P.REPORT_INCONSISTENCY].includes(permission));
});
test("funcionario consulta regionalmente y modifica solo su comuna", () => {
  assert.equal(hasPermission(funcionario, P.VIEW_PUBLIC), true);
  assert.equal(hasPermission(funcionario, P.VIEW_REPORTS), true);
  for (const permission of [P.CREATE_RESOURCE, P.EDIT_RESOURCE, P.DELETE_RESOURCE, P.CREATE_PROJECT, P.EDIT_PROJECT, P.DELETE_PROJECT]) {
    assert.equal(canAccessRecord(funcionario, permission, { comunaId: "6301" }), true);
    assert.equal(canAccessRecord(funcionario, permission, { comunaId: "06101" }), false);
    assert.equal(canAccessRecord(funcionario, permission, {}), false);
    assert.equal(canAccessRecord({ role: ROLES.FUNCIONARIO }, permission, { comunaId: "06301" }), false);
    assert.equal(canModifyRecord(funcionario, permission, { comunaId: "06301" }, { comunaId: "06101" }), false);
    assert.equal(canModifyRecord(funcionario, permission, { comunaId: "06101" }, { comunaId: "06301" }), false);
  }
  for (const permission of [P.MANAGE_USERS, P.MANAGE_ZONES, P.MANAGE_CATEGORIES, P.ADVANCED_FILTERS]) assert.equal(hasPermission(funcionario, permission), false);
});
test("permisos y roles desconocidos se rechazan", () => {
  assert.equal(hasPermission({ role: "invitado" }, P.MANAGE_USERS), false);
  assert.equal(hasPermission({ role: ROLES.ADMIN }, "desconocido"), false);
  assert.equal(canModifyRecord(funcionario, P.VIEW_PUBLIC, {}), false);
});
test("la sesión y sus errores proceden de la API", async (t) => {
  const user = { id: "funcionario", role: ROLES.FUNCIONARIO, comunaId: "06301" };
  const validTime = { expiresAt: 51000, serverTime: 1000 };
  const started = Date.now();
  const responses = [
    [401, { message: "Se requiere una sesión" }],
    [200, { status: "OK", data: { user, ...validTime } }],
    [200, { status: "OK", data: { ...user, ...validTime } }],
    [200, { status: "OK", data: null }],
    [503, { message: "Identidad no disponible" }],
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    const [status, body] = responses.shift();
    return Response.json(body, { status });
  });
  assert.equal(await authService.getSession(), null);
  const logged = await authService.login({ email: " funcionario@fixtures.invalid ", password: "fixture", role: "inventado" });
  const verified = await authService.getSession();
  for (const session of [logged, verified]) {
    assert.deepEqual(session.user, user);
    assert.ok(session.deadline >= started + 50000);
    assert.ok(session.deadline <= Date.now() + 50000);
  }
  await authService.logout();
  await assert.rejects(authService.getSession(), /Identidad no disponible/);
  const [[session, options], [login, credentials], , [logout, close]] = fetch.mock.calls.map(({ arguments: args }) => args);
  assert.equal(session, "/api/auth/session");
  assert.equal(options.credentials, "same-origin");
  assert.equal(login, "/api/auth/login");
  assert.equal(credentials.headers["X-SIGAT-Session"], "cookie");
  assert.deepEqual(JSON.parse(credentials.body), { email: "funcionario@fixtures.invalid", password: "fixture" });
  assert.equal(logout, "/api/auth/logout");
  assert.equal(close.method, "POST");
});

test("una respuesta 401 invalida operaciones privadas, excepto si pertenece a otra sesión", async (t) => {
  const { api, beginSessionChange, sessionSignals } = await import("../src/services/api.js");
  let notificationCount = 0;
  const expired = () => { notificationCount++; };
  sessionSignals.addEventListener("expired", expired);
  t.after(() => sessionSignals.removeEventListener("expired", expired));
  let resolveRequest;
  t.mock.method(globalThis, "fetch", () => new Promise((resolve) => { resolveRequest = resolve; }));
  const status401 = () => Response.json({ code: "INVALID_TOKEN" }, { status: 401 });
  const old = api("/solicitudes");
  beginSessionChange();
  resolveRequest(status401());
  await assert.rejects(old, { status: 401 });
  assert.equal(notificationCount, 0);
  const current = api("/solicitudes");
  resolveRequest(status401());
  await assert.rejects(current, { status: 401 });
  assert.equal(notificationCount, 1);
  const login = api("/auth/login");
  resolveRequest(status401());
  await assert.rejects(login, { status: 401 });
  assert.equal(notificationCount, 1);
});

test("el reporte de inconsistencias sigue los permisos efectivos de cada perfil", () => {
  const consultant = { role: ROLES.CONSULTOR };
  const local = { comunaId: "06301" };
  const other = { comunaId: "06101" };
  assert.equal(canAccessRecord(funcionario, P.REPORT_INCONSISTENCY, local), true);
  assert.equal(canAccessRecord(funcionario, P.REPORT_INCONSISTENCY, other), false);
  assert.equal(canAccessRecord(consultant, P.REPORT_INCONSISTENCY, other), true);
  assert.equal(canAccessRecord(null, P.REPORT_INCONSISTENCY, local), false);
  assert.equal(hasPermission(consultant, P.VIEW_HISTORY), false);
  assert.equal(hasPermission(funcionario, P.VIEW_HISTORY), true);
});
