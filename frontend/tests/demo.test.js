import test from "node:test";
import assert from "node:assert/strict";
import { createDemoStore } from "./fixtures/demoStore.js";
import { normalizeText } from "../src/utils/normalizeText.js";
import { buildReport } from "../src/services/reporting.js";
import { demoData } from "./fixtures/demoData.js";
import { ROLES } from "../src/config/permissions.js";

const admin = { id: "demo-admin", name: "Administración", role: ROLES.ADMIN };
const funcionario = { id: "demo-funcionario", name: "Municipal", role: ROLES.FUNCIONARIO, comunaId: "06301" };
const consultor = { id: "demo-consultor", role: ROLES.CONSULTOR };
const resource = (store) => ({ ...store.getSnapshot().recursos[0], nombre: "Nuevo recurso" });
const modify = (store, user, kind, registroId, draft) => store.createRequest(user, { kind, registroId, draft, tipo: "modificacion", justificacion: "Cambio de prueba" });
const cancel = (store, user, registroId, justificacion) => store.createRequest(user, { kind: "recursos", registroId, justificacion, tipo: "cancelacion" });


test("almacén local aislado, inmutable y sin modificar la semilla", () => {
  const first = createDemoStore();
  const second = createDemoStore();
  assert.throws(() => { first.getSnapshot().recursos[0].nombre = "Cambio externo"; }, TypeError);
  let changes = 0;
  const unsubscribe = first.subscribe(() => changes++);
  first.saveRecord("recursos", admin, resource(first));
  assert.equal(changes, 1);
  assert.equal(second.getSnapshot().recursos.length, demoData.recursos.length);
  assert.equal(demoData.recursos[0].nombre, "Mejoramiento de plaza");
  unsubscribe();
  first.saveRecord("recursos", admin, resource(first));
  assert.equal(changes, 1);
});

test("registro y edición de recursos respetan rol y comuna original y destino", () => {
  const store = createDemoStore();
  const draft = resource(store);
  for (const user of [null, consultor]) assert.throws(() => store.saveRecord("recursos", user, draft), /permiso/);
  const saved = store.saveRecord("recursos", funcionario, draft);
  assert.equal(saved.comunaId, "06301");
  assert.throws(() => store.saveRecord("recursos", funcionario, { ...draft, comunaId: "06101" }), /permiso/);
  assert.throws(() => modify(store, funcionario, "recursos", saved.id, { ...draft, comunaId: "06101" }), /permiso/);
  assert.throws(() => modify(store, funcionario, "recursos", 3, { ...store.getSnapshot().recursos[2], comunaId: "06301" }), /permiso/);
  const request = modify(store, admin, "recursos", saved.id, { ...draft, comunaId: "06101" });
  store.resolveRequest(admin, request.id, true, "Traslado autorizado");
  assert.equal(store.getSnapshot().recursos.at(-1).comunaId, "06101");
});

test("formularios locales rechazan montos, años, áreas y prioridades inválidos", () => {
  const store = createDemoStore();
  const draft = resource(store);
  for (const patch of [
    { nombre: "  " }, { monto_asignado: "" }, { monto_asignado: -1 }, { monto_asignado: 0.5 },
    { anio: "" }, { anio: 2101 }, { prioridad: "Urgente" }, { comunaId: "99999" },
    { categoria_id: 999 }, { subareaId: "infra-equipamiento" }, { zona_id: 999 },
  ]) assert.throws(() => store.saveRecord("recursos", admin, { ...draft, ...patch }));
  assert.equal(store.getSnapshot().recursos.length, demoData.recursos.length);
});

test("cancelación exige justificación y aprobación administrativa; conserva historial y registro", () => {
  const store = createDemoStore();
  assert.throws(() => cancel(store, funcionario, 3, "Fuera de mi comuna"), /permiso/);
  assert.throws(() => cancel(store, consultor, 1, "Ejemplo"), /permiso/);
  assert.throws(() => cancel(store, funcionario, 1, "  "), /obligatoria/);
  const pending = cancel(store, funcionario, 1, "Duplicación detectada en el ejemplo");
  assert.equal(store.getSnapshot().recursos[0].estado, "Activo");
  assert.equal(pending.estado, "Pendiente");
  assert.throws(() => cancel(store, funcionario, 1, "Segunda solicitud"), /pendiente/);
  assert.throws(() => modify(store, admin, "recursos", 1, resource(store)), /pendiente/);
  assert.throws(() => store.resolveRequest(funcionario, pending.id, true, "Revisado"), /administrador/);
  assert.throws(() => store.resolveRequest(admin, pending.id, true, " "), /justificada/);
  store.resolveRequest(admin, pending.id, false, "Se mantiene la asignación");
  assert.equal(store.getSnapshot().recursos[0].estado, "Activo");
  const again = cancel(store, funcionario, 1, "Nuevos antecedentes de ejemplo");
  store.resolveRequest(admin, again.id, true, "Antecedentes aceptados");
  assert.equal(store.getSnapshot().recursos.length, demoData.recursos.length);
  assert.equal(store.getSnapshot().recursos[0].estado, "Cancelado");
  assert.deepEqual(store.getSnapshot().solicitudes.map((request) => request.estado), ["Rechazada", "Aprobada"]);
  assert.throws(() => store.resolveRequest(admin, again.id, false, "Cambiar decisión"), /pendiente/);
  assert.throws(() => modify(store, admin, "recursos", 1, resource(store)), /cancelado/);
  assert.equal(buildReport(store.getSnapshot(), { anio: "2026" }).current.monto, 21000000);
});

test("proyectos: registrar, editar presupuesto y estado sin ampliar la comuna del funcionario", () => {
  const store = createDemoStore();
  const draft = { ...store.getSnapshot().proyectos[0], nombre: "Nuevo proyecto" };
  const saved = store.saveRecord("proyectos", funcionario, draft);
  assert.equal(saved.presupuesto, 48000000);
  const request = modify(store, funcionario, "proyectos", saved.id, { ...saved, estado: "Finalizado", presupuesto: 50000000 });
  store.resolveRequest(admin, request.id, true, "Cierre validado");
  assert.equal(store.getSnapshot().proyectos.at(-1).estado, "Finalizado");
  assert.throws(() => modify(store, funcionario, "proyectos", saved.id, { ...saved, comunaId: "06101" }), /permiso/);
  assert.throws(() => store.saveRecord("proyectos", consultor, draft), /permiso/);
  assert.throws(() => store.saveRecord("proyectos", admin, { ...draft, estado: "Inventado" }), /estado/);
});

test("ocho áreas fijas: sin creación libre, renombrado ni cambio de colores; historial compatible", () => {
  const store = createDemoStore();
  const draft = { nombre: "Área libre", color: "#123456", subareas: [] };
  assert.throws(() => store.saveArea(funcionario, draft), /permiso/);
  assert.throws(() => store.saveArea(admin, draft), /catálogo fijo/);
  const area = store.getSnapshot().areas.find((item) => item.id === 2);
  assert.throws(() => store.saveArea(admin, { ...area, nombre: "Otro nombre" }, area.id), /fijos/);
  assert.throws(() => store.saveArea(admin, { ...area, color: "#ffffff" }, area.id), /fijos/);
  assert.throws(() => store.saveArea(admin, { ...area, subareas: [] }, area.id), /controlado/);
  assert.equal(store.getSnapshot().areas.length, 8);
  store.setAreaActive(admin, area.id, false);
  const record = { ...resource(store), categoria_id: area.id, subareaId: area.subareas[0].id };
  assert.throws(() => store.saveRecord("recursos", admin, record), /activa/);
  store.setAreaActive(admin, area.id, true);
  const saved = store.saveRecord("recursos", admin, record);
  store.setAreaActive(admin, area.id, false);
  const request = modify(store, admin, "recursos", saved.id, { ...saved, nombre: "Historial conservado" });
  store.resolveRequest(admin, request.id, true, "Se conserva el área histórica");
  assert.equal(store.getSnapshot().recursos.at(-1).categoria_id, area.id);
  assert.throws(() => store.setAreaActive(consultor, area.id, true), /permiso/);
  assert.equal(store.getSnapshot().recursos.find((item) => item.id === saved.id).subareaId, area.subareas[0].id);
});

test("reportes: comparación anual exacta, filtros combinados y años sin montos", () => {
  const report = buildReport(demoData, { anio: "2026", comparar: "2025" });
  assert.equal(report.current.monto, 46000000);
  assert.equal(report.current.recursos, 3);
  assert.equal(report.current.presupuesto, 69000000);
  assert.equal(report.previous.monto, 34000000);
  assert.deepEqual(report.annual.map((row) => row.anio), [2024, 2025, 2026]);
  const filtered = buildReport(demoData, { comuna: "06301", area: "1", anio: "2026", comparar: "2025" });
  assert.equal(filtered.current.monto, 12000000);
  assert.equal(filtered.previous.monto, 16000000);
  assert.equal(filtered.variation, -0.25);
  const empty = buildReport(demoData, { comuna: "06101", anio: "2024", comparar: "2026" });
  assert.equal(empty.current.monto, 0);
  assert.equal(empty.variation, null);
  assert.equal(normalizeText("  Espacios PÚBLICOS  "), "espacios publicos");
});
