import test from "node:test";
import assert from "node:assert/strict";
import { ROLES } from "../src/config/permissions.js";
import { getRecordPoint } from "../src/data/territory.js";
import { createDemoStore } from "./fixtures/demoStore.js";
import { createRequestWorkflow } from "../src/services/requestWorkflow.js";
import { filterRequests, inboxItems, recordChanges, suggestRequestPriority, visibleRequests } from "../src/services/requestRules.js";
import { buildReport } from "../src/services/reporting.js";
import { buildDashboardAnalysis } from "../src/services/dashboardAnalysis.js";

const admin = { id: "adm", name: "Administración", role: ROLES.ADMIN };
const staff = { id: "own", name: "Municipal", role: ROLES.FUNCIONARIO, comunaId: "06301" };
const other = { id: "outside", name: "Otro", role: ROLES.FUNCIONARIO, comunaId: "06101" };
const sameMunicipality = { ...staff, id: "colleague" };
const consultant = { id: "read", role: ROLES.CONSULTOR };
const time = "2026-12-07T02:30:00.000Z";
const change = (store, user, patch, register = store.getSnapshot().recursos[0]) => store.createRequest(user, {
  kind: "recursos", tipo: "modificacion", registroId: register.id,
  original: register, draft: { ...register, ...patch }, justificacion: "Comprobación",
});

test("solicitar conserva los valores originales, clasifica el mayor impacto y bloquea operaciones incompatibles", () => {
  const store = createDemoStore(undefined, () => time);
  const original = store.getSnapshot().recursos[0];
  const request = change(store, staff, { nombre: "Nuevo", monto_asignado: 123, prioridad: "Baja" });
  assert.equal(store.getSnapshot().recursos[0], original);
  assert.equal(request.original, original);
  assert.equal(request.propuesto.monto_asignado, 123);
  assert.equal(request.prioridad, "Alta");
  assert.equal(request.fecha, time);
  assert.equal(request.solicitante.nombre, staff.name);
  assert.throws(() => store.createRequest(staff, { kind: "recursos", tipo: "cancelacion", registroId: 1 }), /pendiente/);
  assert.throws(() => store.saveRecord("recursos", staff, original, original.id), /solicitud/);
  assert.equal(suggestRequestPriority("modificacion", recordChanges(original, { ...original, nombre: "Errata" })), "Baja");
  assert.equal(suggestRequestPriority("modificacion", recordChanges(original, { ...original, ubicacion: { type: "Point", coordinates: [-71, -34] } })), "Media");
});

test("las pruebas del almacén de demostración conservan el alcance de sus solicitudes", () => {
  const store = createDemoStore();
  const request = change(store, staff, { nombre: "Corrección" });
  assert.throws(() => change(store, other, { nombre: "Ajeno" }), /permiso/);
  assert.throws(() => change(store, staff, { comunaId: "06101" }), /pendiente/);
  assert.throws(() => store.resolveRequest(staff, request.id, true, "Intento"), /administrador/);
  assert.throws(() => store.reclassifyRequest(staff, request.id, "Alta"), /administrador/);
  for (const user of [null, other, sameMunicipality, consultant, { ...staff, comunaId: "06101" }]) {
    assert.deepEqual(visibleRequests(store.getSnapshot().solicitudes, user), []);
  }
  assert.equal(inboxItems(store.getSnapshot().solicitudes, admin).length, 1);
  assert.equal(inboxItems(store.getSnapshot().solicitudes, staff).length, 0);
  store.reclassifyRequest(admin, request.id, "Alta");
  store.resolveRequest(admin, request.id, true, "Se verificó la corrección");
  const notifications = () => inboxItems(store.getSnapshot().solicitudes, staff);
  assert.equal(inboxItems(store.getSnapshot().solicitudes, admin).length, 0);
  assert.equal(notifications()[0].estado, "Aprobada");
  assert.equal(notifications().filter((item) => !item.leidaEn).length, 1);
  assert.equal(notifications()[0].prioridadSugerida, "Baja");
  assert.equal(notifications()[0].prioridad, "Alta");
  assert.throws(() => store.markRequestRead(other, request.id), /disponible/);
  store.markRequestRead(staff, request.id);
  const read = notifications()[0].leidaEn;
  store.markRequestRead(staff, request.id);
  assert.equal(notifications()[0].leidaEn, read);
  assert.equal(notifications().filter((item) => !item.leidaEn).length, 0);
  const [history] = filterRequests(store.getSnapshot().solicitudes, {}, { history: true });
  assert.equal(history.original.nombre, request.original.nombre);
  assert.equal(history.propuesto.nombre, "Corrección");
  assert.equal(history.resolucion.administrador.id, admin.id);
  assert.equal(store.getSnapshot().recursos[0].nombre, "Corrección");
  assert.throws(() => store.resolveRequest(admin, request.id, false, "Duplicada"), /pendiente/);
});

test("rechazar conserva el registro, permite nueva propuesta y notifica sin generar historial", () => {
  const store = createDemoStore(undefined, () => time);
  const request = change(store, staff, { nombre: "No aplicar" });
  store.resolveRequest(admin, request.id, false, "Faltan antecedentes");
  const all = store.getSnapshot().solicitudes;
  assert.equal(store.getSnapshot().recursos[0].nombre, request.original.nombre);
  assert.equal(inboxItems(all, staff)[0].resolucion.motivo, "Faltan antecedentes");
  assert.deepEqual(filterRequests(all, {}, { history: true }), []);
  assert.throws(() => change(store, staff, { comunaId: "06101" }), /comuna de destino/);
  assert.ok(change(store, staff, { nombre: "Nueva propuesta" }));
});

test("aprobación detecta cambios concurrentes y rechaza sobrescribir el registro", () => {
  let snapshot = { solicitudes: [], recursos: [{ id: 1, nombre: "Original", comunaId: "06301" }] };
  const workflow = createRequestWorkflow({
    getSnapshot: () => snapshot, publish: (patch) => { snapshot = { ...snapshot, ...patch }; },
    validateRecord: (_kind, draft, original) => ({ ...original, ...draft }), now: () => time,
  });
  const request = change({ ...workflow, getSnapshot: () => snapshot }, staff, { nombre: "Solicitado" });
  snapshot = { ...snapshot, recursos: [{ ...snapshot.recursos[0], nombre: "Concurrente" }] };
  assert.throws(() => workflow.resolveRequest(admin, request.id, true, "Validada"), /cambió/);
  assert.equal(snapshot.recursos[0].nombre, "Concurrente");
  assert.equal(snapshot.solicitudes[0].estado, "Pendiente");
  assert.throws(() => change({ ...workflow, getSnapshot: () => snapshot }, staff, { nombre: "Obsoleto" }, request.original), /pendiente|cambió/);
});

test("filtra de forma combinable por valores anteriores o nuevos y usa el día de Santiago", () => {
  const store = createDemoStore(undefined, () => time);
  const low = change(store, staff, { nombre: "Vía" });
  const high = change(store, admin, { comunaId: "06101", monto_asignado: 42 }, store.getSnapshot().recursos[1]);
  const rows = store.getSnapshot().solicitudes;
  assert.deepEqual(filterRequests(rows, { orden: "prioridad" }).map((item) => item.id), [high.id, low.id]);
  assert.deepEqual(filterRequests(rows, {
    buscar: "via", comuna: "06301", area: "2", subarea: low.original.subareaId,
    tipo: "modificacion", estado: "Pendiente", solicitante: staff.id, desde: "2026-12-06", hasta: "2026-12-06", prioridad: "Baja",
  }).map((item) => item.id), [low.id]);
  assert.deepEqual(filterRequests(rows, { comuna: "06101", desde: "2026-12-07" }), []);
  assert.deepEqual(filterRequests(rows, { comuna: "06101" }).map((item) => item.id), [high.id]);
});

test("cancelar proyectos preserva la consulta histórica y excluye de los indicadores vigentes", () => {
  const store = createDemoStore();
  const request = store.createRequest(staff, { kind: "proyectos", tipo: "cancelacion", registroId: 1, justificacion: "No se ejecutará" });
  assert.equal(request.prioridad, "Alta");
  store.resolveRequest(admin, request.id, true, "Cancelación aprobada");
  const payload = store.getSnapshot();
  assert.equal(payload.proyectos[0].estado, "Cancelado");
  assert.ok(!buildDashboardAnalysis(payload).projects.some((item) => item.id === 1));
  assert.equal(buildReport(payload, { anio: "2026" }).current.presupuesto, 21000000);
});

test("aprobar una ubicación propuesta conserva la fuente sin declararla verificada", () => {
  const store = createDemoStore();
  const request = change(store, staff, { cambiarUbicacion: true, latitud: "-34.58", longitud: "-70.98", fuenteUbicacion: "https://example.org/fixture" });
  assert.equal(request.prioridad, "Media");
  store.resolveRequest(admin, request.id, true, "Ubicación recibida para verificar");
  const record = store.getSnapshot().recursos[0];
  assert.equal(record.ubicacion.verificada, false);
  assert.deepEqual(record.ubicacion.coordinates, [-70.98, -34.58]);
  assert.equal(getRecordPoint(record), null);
});

test("las revisiones pueden filtrarse por rol y quedan fuera del historial oficial", () => {
  const original = { nombre: "Plaza", comunaId: "06301" };
  const base = { estado: "Aprobada", original, propuesto: original, prioridad: "Media", fecha: "2026-12-01T12:00:00Z",
    resolucion: { fecha: "2026-12-02T12:00:00Z", administrador: null }, registroId: 1 };
  const review = { ...base, id: 1, tipo: "revision", solicitante: { id: "c", role: "consultor", nombre: "Consulta" }, propia: true };
  const change = { ...base, id: 2, tipo: "modificacion", solicitante: null, propia: false };
  assert.deepEqual(filterRequests([review, change], { rol: "consultor" }).map(({ id }) => id), [1]);
  assert.deepEqual(filterRequests([review, change], {}, { history: true }).map(({ id }) => id), [2]);
  assert.deepEqual(inboxItems([review, change], consultant).map(({ id }) => id), [1]);
});

test("el contrato comunal acepta identidades reservadas y usa el destino aplicado en el historial", () => {
  const original = { nombre: "Plaza", comunaId: "06101" };
  const aplicado = { nombre: "Plaza trasladada", comunaId: "06301" };
  const row = { id: 12, kind: "recursos", registroId: 1, tipo: "modificacion", estado: "Aprobada",
    original, propuesto: original, aplicado, solicitante: null, propia: false,
    fecha: time, resolucion: { fecha: time, administrador: null } };
  assert.deepEqual(inboxItems([row], staff), []);
  assert.deepEqual(inboxItems([row], null), []);
  assert.deepEqual(visibleRequests([row], staff), []);
  assert.deepEqual(filterRequests([row], { solicitante: admin.id }, { history: true }), []);
  assert.deepEqual(filterRequests([row], { buscar: "trasladada", comuna: "06301" }, { history: true }), [row]);
  assert.deepEqual(filterRequests([row], { buscar: "trasladada", comuna: "06301" }), []);
  assert.deepEqual(inboxItems([{ ...row, propia: true }], staff).map(({ id }) => id), [12]);
});
