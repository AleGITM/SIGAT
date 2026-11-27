import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, PERMISSIONS as P, hasPermission, canAccessRecord, canModifyRecord } from "../src/config/permissions.js";
import { authService, DEMO_CREDENTIALS } from "../src/services/authService.js";
import { demoData } from "../src/data/demoData.js";

const funcionario = { role: ROLES.FUNCIONARIO, comunaId: "06301" };
test("invitado sin cuenta solo tiene acceso público", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission(null, permission), permission === P.VIEW_PUBLIC);
});
test("administrador accede a todos los permisos", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission({ role: ROLES.ADMIN }, permission), true);
});
test("consultor consulta, reporta y usa filtros avanzados sin modificar", () => {
  for (const permission of Object.values(P)) assert.equal(hasPermission({ role: ROLES.CONSULTOR }, permission), [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.ADVANCED_FILTERS].includes(permission));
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
test("cuentas, restauración, errores y cierre de sesión demo", async () => {
  const values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) } });
  assert.equal(await authService.getSession(), null);
  for (const account of DEMO_CREDENTIALS) {
    const user = await authService.login({ ...account, email: ` ${account.email.toUpperCase()} `, role: "inventado" });
    assert.equal(user.role, account.role);
    assert.equal("password" in user, false);
    const listed = demoData.usuarios.find(({ id }) => id === user.id);
    assert.deepEqual(listed, {
      id: user.id, nombre: user.name, email: user.email, role: user.role, comunaId: user.comunaId, estado: "Activa",
    });
    assert.equal((await authService.getSession()).id, user.id);
    assert.equal([...values.values()].includes(account.password), false);
    await authService.logout();
    assert.equal(await authService.getSession(), null);
  }
  await assert.rejects(authService.login({ email: "admin@sigat.example", password: "incorrecta" }), /incorrectos/);
  values.set("sigat.demo.session.v1", JSON.stringify({ role: ROLES.ADMIN }));
  assert.equal(await authService.getSession(), null);
  delete globalThis.sessionStorage;
  assert.equal(await authService.getSession(), null);
});
