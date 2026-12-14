import { api } from "./api.js";

import { investmentLocationFields } from "./recordLocation.js";

export function investmentFields(kind, draft, original) {
  const dateField = kind === "recursos" ? "fechaAsignacion" : "fechaPresupuestaria";
  const date = draft[dateField] || null;
  const dateChanged = draft[dateField] !== undefined && date !== (original?.[dateField] ?? null);
  const { nombre, descripcion, comunaId, subareaId, prioridad } = draft;
  return {
    nombre, descripcion, comunaId, subareaId, prioridad, categoria_id: Number(draft.categoria_id),
    anio: Number(draft.anio),
    ...((!original || dateChanged) && { [dateField]: date }),
    ...(draft.cambiarUbicacion && { ubicacion: investmentLocationFields(draft) }),
    ...(kind === "recursos"
      ? { zona_id: draft.zona_id ? Number(draft.zona_id) : null, monto_asignado: Number(draft.monto_asignado) }
      : { estado: draft.estado, presupuesto: Number(draft.presupuesto), fechaInicio: draft.fechaInicio || null, fechaTermino: draft.fechaTermino || null }),
  };
}

export function requestFields(kind, record, tipo, justificacion, draft, extra) {
  return {
    kind, registroId: record.id, version: record.version, tipo, justificacion, ...extra,
    ...(draft && { campos: {
      ...investmentFields(kind, draft, record),
      ...(draft.retirarUbicacion && { ubicacion: null }),
    } }),
  };
}

const patch = (path, body) => api(path, { method: "PATCH", body });
export const investments = {
  areas: (signal) => api("/areas", { signal }),
  portfolio: (signal) => api("/inversiones?geometria=false", { signal }),
  proposedLocation: (kind, id, signal) => api(`/inversiones/${kind}/${id}/ubicacion`, { signal }),
  verifyLocation: (kind, id, version, fuente) => patch(`/inversiones/${kind}/${id}/ubicacion`, { version, fuente }),
  requests: (signal) => api("/solicitudes", { signal }),
  users: (signal) => api("/usuarios", { signal }),
  createRecord: (kind, body, key) => api(`/${kind}`, { method: "POST", body, headers: { "Idempotency-Key": key } }),
  createFundedProject: (body, key) => api("/proyectos/con-financiamiento", { method: "POST", body, headers: { "Idempotency-Key": key } }),
  editProjectFunding: (id, body, key) => api(`/proyectos/${id}/financiamiento`, { method: "POST", body, headers: { "Idempotency-Key": key } }),
  createRequest: (body, key) => api("/solicitudes", { method: "POST", body, headers: { "Idempotency-Key": key } }),
  resolve: (id, aprobada, resolucion) => patch(`/solicitudes/${id}/resolucion`, { aprobada, resolucion }),
  prioritize: (id, prioridad) => patch(`/solicitudes/${id}/prioridad`, { prioridad }),
  markRead: (id) => patch(`/solicitudes/${id}/lectura`),
  setAreaActive: (id, activa) => patch(`/areas/${id}`, { activa }),
};
