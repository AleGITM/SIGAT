import { canAccessRecord, hasPermission, normalizeComuna, PERMISSIONS as P, ROLES } from "../config/permissions.js";
import { normalizeText } from "../utils/normalizeText.js";

export const requestPriorities = ["Alta", "Media", "Baja"];
export const requestTypes = { modificacion: "Modificación", cancelacion: "Cancelación", revision: "Revisión por inconsistencia" };
export const requestStates = ["Pendiente", "Aprobada", "Rechazada"];
export const requestPriorityRank = (value) => ({ Alta: 3, Media: 2, Baja: 1 })[value] ?? 0;
export const recordKind = { recursos: "Recurso", proyectos: "Proyecto" };
export const canUseRequests = (user) => hasPermission(user, P.VIEW_REQUESTS);
export const isOwnRequest = (request, user) => Boolean(user?.id)
  && (request.propia ?? request.solicitante?.id === user.id);
export const isAppliedChange = (request) => request.estado === "Aprobada" && request.tipo !== "revision";
export const changePermission = (kind, type) => {
  if (kind === "recursos") return type === "cancelacion" ? P.DELETE_RESOURCE : P.EDIT_RESOURCE;
  return type === "cancelacion" ? P.DELETE_PROJECT : P.EDIT_PROJECT;
};

const fields = {
  nombre: ["Nombre", "Baja"], descripcion: ["Descripción", "Baja"],
  comunaId: ["Comuna", "Alta"], anio: ["Año presupuestario", "Alta"],
  monto_asignado: ["Monto asignado", "Alta"], presupuesto: ["Presupuesto", "Alta"],
  categoria_id: ["Área", "Media"], subareaId: ["Subárea", "Media"],
  estado: ["Estado", "Media"], ubicacion: ["Ubicación", "Media"],
  fechaAsignacion: ["Fecha de asignación", "Media"], fechaPresupuestaria: ["Fecha presupuestaria", "Media"],
  fechaInicio: ["Fecha de inicio", "Media"], fechaTermino: ["Fecha de término", "Media"],
  prioridad: ["Prioridad del registro", "Media"], zona_id: ["Zona de referencia", "Alta"],
};

export function recordChanges(before, after) {
  return Object.entries(fields).flatMap(([name, [label, priority]]) => {
    const previous = before?.[name] ?? null;
    const next = after?.[name] ?? null;
    return JSON.stringify(previous) === JSON.stringify(next) ? [] : [{ name, label, priority, previous, next }];
  });
}

export function suggestRequestPriority(type, changes) {
  return type === "cancelacion" ? "Alta" : requestPriorities.find((priority) => changes.some((change) => change.priority === priority)) ?? "Baja";
}

export function maySeeRequest(user, request) {
  return user?.role === ROLES.ADMIN || (canUseRequests(user) && Boolean(user.id)
    && isOwnRequest(request, user)
    && normalizeComuna(request.original.comunaId) === normalizeComuna(user.comunaId)
    && canAccessRecord(user, changePermission(request.kind, request.tipo), request.original));
}

export function visibleRequests(requests, user) {
  return requests.filter((request) => maySeeRequest(user, request));
}

export function inboxItems(requests, user) {
  const admin = user?.role === ROLES.ADMIN;
  if (!canUseRequests(user)) return [];
  return requests
    .filter((request) => request.estado === "Pendiente" ? admin : isOwnRequest(request, user))
    .sort((a, b) => (admin ? Number(b.estado === "Pendiente") - Number(a.estado === "Pendiente") : 0)
      || (b.resolucion?.fecha ?? b.fecha).localeCompare(a.resolucion?.fecha ?? a.fecha) || b.id - a.id);
}

export function filterRequests(requests, filters, { history = false } = {}) {
  const query = normalizeText(filters.buscar);
  const date = (request) => history ? request.resolucion?.fecha : request.fecha;
  const matchesTerritory = (record) => (!filters.comuna || record.comunaId === filters.comuna)
    && (!filters.area || String(record.categoria_id) === filters.area)
    && (!filters.subarea || record.subareaId === filters.subarea);
  const localDay = (value) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(new Date(value));
  return requests.filter((request) => {
    if (history && !isAppliedChange(request)) return false;
    const { original, propuesto, aplicado, solicitante, resolucion } = request;
    const destination = history ? aplicado ?? propuesto : propuesto;
    const day = filters.desde || filters.hasta ? localDay(date(request)) : "";
    return (!query || normalizeText(`${original.nombre} ${destination.nombre} ${solicitante?.nombre ?? ""} ${request.id} ${request.registroId} ${requestTypes[request.tipo]}`).includes(query))
      && (matchesTerritory(original) || matchesTerritory(destination))
      && (!filters.solicitante || solicitante?.id === filters.solicitante || (history && resolucion?.administrador?.id === filters.solicitante))
      && (!filters.rol || solicitante?.role === filters.rol)
      && (!filters.tipo || request.tipo === filters.tipo)
      && (!filters.estado || request.estado === filters.estado)
      && (!filters.prioridad || request.prioridad === filters.prioridad)
      && (!filters.desde || day >= filters.desde) && (!filters.hasta || day <= filters.hasta);
  }).sort((a, b) => {
    const byDate = date(b).localeCompare(date(a)) || b.id - a.id;
    if (filters.orden === "asc") return -byDate;
    if (filters.orden === "prioridad") return requestPriorityRank(b.prioridad) - requestPriorityRank(a.prioridad) || byDate;
    return byDate;
  });
}
