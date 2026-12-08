import { canAccessRecord, canModifyRecord, ROLES } from "../config/permissions.js";
import { changePermission, maySeeRequest, recordChanges, requestPriorities, suggestRequestPriority } from "./requestRules.js";

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function reasonText(value, message) {
  const reason = String(value ?? "").trim();
  requireCondition(reason.length > 0 && reason.length <= 4000, message);
  return reason;
}

const actor = (user) => ({ id: user.id, nombre: user.name });

export function createRequestWorkflow({ getSnapshot, publish, validateRecord, now }) {
  const pendingFor = (kind, id) => getSnapshot().solicitudes.some((request) =>
    request.kind === kind && request.registroId === id && request.estado === "Pendiente");
  const findRecord = (kind, id) => getSnapshot()[kind]?.find((record) => record.id === id);
  const replace = (request) => getSnapshot().solicitudes.map((item) => item.id === request.id ? request : item);

  function createRequest(user, { kind, registroId, tipo, draft, original, justificacion }) {
    requireCondition(["recursos", "proyectos"].includes(kind) && ["modificacion", "cancelacion"].includes(tipo), "Tipo de solicitud inválido.");
    const current = findRecord(kind, registroId);
    const permission = changePermission(kind, tipo);
    requireCondition(current && user?.id && canAccessRecord(user, permission, current), "No tienes permiso sobre este registro.");
    requireCondition(current.estado !== "Cancelado", "El registro está cancelado.");
    requireCondition(!pendingFor(kind, registroId), "Ya existe una solicitud pendiente para este registro.");
    requireCondition(!original || !recordChanges(current, original).length, "El registro cambió mientras editabas. Vuelve a abrirlo para revisar los valores actuales.");
    const reason = reasonText(justificacion, "La justificación es obligatoria y admite hasta 4.000 caracteres.");
    const proposed = tipo === "cancelacion"
      ? { ...current, estado: "Cancelado" }
      : validateRecord(kind, draft, current);
    requireCondition(canModifyRecord(user, permission, current, proposed), "No tienes permiso para la comuna de destino.");
    const changes = recordChanges(current, proposed);
    requireCondition(changes.length > 0, "Cambia al menos un campo para enviar la solicitud.");
    const suggested = suggestRequestPriority(tipo, changes);
    const requests = getSnapshot().solicitudes;
    const request = {
      id: (requests.at(-1)?.id ?? 0) + 1, tipo, kind, registroId,
      original: current, propuesto: proposed, solicitante: actor(user),
      fecha: now(), justificacion: reason, estado: "Pendiente",
      prioridadSugerida: suggested, prioridad: suggested, resolucion: null, leidaEn: null,
    };
    publish({ solicitudes: [...requests, request] });
    return request;
  }

  function pendingForAdmin(user, id) {
    requireCondition(user?.role === ROLES.ADMIN && user.id, "Solo un administrador puede revisar solicitudes.");
    const request = getSnapshot().solicitudes.find((item) => item.id === id);
    requireCondition(request?.estado === "Pendiente", "La solicitud ya no está pendiente.");
    return request;
  }

  function reclassifyRequest(user, id, priority) {
    const request = pendingForAdmin(user, id);
    requireCondition(requestPriorities.includes(priority), "Selecciona una prioridad válida.");
    if (request.prioridad !== priority) publish({ solicitudes: replace({ ...request, prioridad: priority }) });
  }

  function resolveRequest(user, id, approved, reason) {
    const request = pendingForAdmin(user, id);
    requireCondition(typeof approved === "boolean", "Selecciona una resolución.");
    const motivo = reasonText(reason, "La resolución debe ser justificada y admite hasta 4.000 caracteres.");
    const { kind, registroId, original, propuesto, tipo } = request;
    const current = findRecord(kind, registroId);
    let patch = {};
    if (approved) {
      requireCondition(current && !recordChanges(original, current).length, "El registro cambió desde la solicitud. Revisa los valores actuales antes de resolver; no se aplicaron los cambios.");
      const saved = tipo === "cancelacion" ? propuesto : validateRecord(kind, propuesto, current, { preserveProposedLocation: true });
      patch = { [kind]: getSnapshot()[kind].map((item) => item.id === registroId ? saved : item) };
    }
    const resolved = { ...request, estado: approved ? "Aprobada" : "Rechazada",
      resolucion: { administrador: actor(user), fecha: now(), motivo } };
    publish({ ...patch, solicitudes: replace(resolved) });
    return resolved;
  }

  function markRequestRead(user, id) {
    const request = getSnapshot().solicitudes.find((item) => item.id === id);
    requireCondition(request?.resolucion && request.solicitante?.id === user?.id && maySeeRequest(user, request), "La notificación no está disponible.");
    if (!request.leidaEn) publish({ solicitudes: replace({ ...request, leidaEn: now() }) });
  }

  return { pendingFor, createRequest, reclassifyRequest, resolveRequest, markRequestRead };
}
