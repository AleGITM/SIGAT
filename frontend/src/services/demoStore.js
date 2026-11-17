import { demoData, comunasDemo } from "../data/demoData.js";
import { areaCatalog, reconcileAreaCatalog } from "../data/areaCatalog.js";
import { canAccessRecord, canModifyRecord, hasPermission, normalizeComuna, PERMISSIONS as P, ROLES } from "../config/permissions.js";

export const prioridades = ["Alta", "Media", "Baja"];
export const estadosProyecto = ["En formulación", "En ejecución", "Finalizado", "Suspendido"];
export const normalizeText = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-CL").trim();
const requireCondition = (condition, message) => { if (!condition) throw new Error(message); };
const text = (value) => String(value ?? "").trim();
const nextId = (records) => Math.max(0, ...records.map((record) => record.id)) + 1;
const freeze = (value) => {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};

// Adaptador de demostración independiente de la futura API. Solo memoria de esta
// pestaña: no usa red, base de datos ni almacenamiento persistente de registros.
export function createDemoStore(seed = demoData) {
  let state = freeze(structuredClone({ ...seed, areas: reconcileAreaCatalog(seed.areas) }));
  const listeners = new Set();
  const publish = (patch) => {
    state = freeze({ ...state, ...patch });
    listeners.forEach((listener) => listener());
  };
  const pending = (id) => state.solicitudes.some((request) => request.recursoId === id && request.estado === "Pendiente");

  function saveRecord(kind, user, draft, id) {
    requireCondition(["recursos", "proyectos"].includes(kind), "Tipo de registro inválido.");
    const isResource = kind === "recursos";
    const records = state[kind];
    const original = id == null ? null : records.find((item) => item.id === id);
    requireCondition(id == null || original, "El registro ya no está disponible.");
    const record = {
      nombre: text(draft.nombre), descripcion: text(draft.descripcion),
      comunaId: normalizeComuna(draft.comunaId), categoria_id: Number(draft.categoria_id),
      subareaId: text(draft.subareaId), anio: Number(draft.anio), prioridad: draft.prioridad,
      ubicacion: original?.comunaId === normalizeComuna(draft.comunaId) ? original.ubicacion ?? null : null,
      ...(isResource ? { monto_asignado: Number(draft.monto_asignado), zona_id: Number(draft.zona_id), estado: original?.estado ?? "Activo" }
        : { presupuesto: Number(draft.presupuesto), estado: draft.estado }),
    };
    const permission = isResource ? (original ? P.EDIT_RESOURCE : P.CREATE_RESOURCE) : (original ? P.EDIT_PROJECT : P.CREATE_PROJECT);
    requireCondition(original ? canModifyRecord(user, permission, original, record) : canAccessRecord(user, permission, record), "No tienes permiso para modificar registros de esta comuna.");
    requireCondition(record.nombre.length > 0 && record.nombre.length <= 160, "Ingresa un nombre de hasta 160 caracteres.");
    requireCondition(comunasDemo.some((comuna) => comuna.id === record.comunaId), "Selecciona una comuna del catálogo local.");
    requireCondition(Number.isInteger(record.anio) && record.anio >= 1900 && record.anio <= 2100, "Ingresa un año entre 1900 y 2100.");
    const amount = isResource ? record.monto_asignado : record.presupuesto;
    requireCondition(Number.isSafeInteger(amount) && amount >= 0 && text(isResource ? draft.monto_asignado : draft.presupuesto) !== "", "Ingresa un monto entero válido en pesos chilenos.");
    requireCondition(prioridades.includes(record.prioridad), "Selecciona una prioridad válida.");
    const area = state.areas.find((item) => item.id === record.categoria_id);
    requireCondition(area && (area.activa || original?.categoria_id === area.id), "Selecciona un área activa.");
    const subarea = area.subareas.find((item) => item.id === record.subareaId);
    requireCondition(subarea && (subarea.activa || original?.subareaId === subarea.id), "Selecciona una subárea activa del área elegida.");
    if (isResource) {
      requireCondition(state.zonas.some((zone) => zone.id === record.zona_id), "Selecciona una zona válida.");
      requireCondition(!original || (original.estado !== "Cancelado" && !pending(id)), "El recurso está cancelado o tiene una solicitud pendiente.");
    } else requireCondition(estadosProyecto.includes(record.estado), "Selecciona un estado de proyecto válido.");
    const result = { ...record, id: original?.id ?? nextId(records) };
    publish({ [kind]: original ? records.map((item) => item.id === id ? result : item) : [...records, result] });
    return result;
  }

  function requestCancellation(user, recursoId, justification) {
    const resource = state.recursos.find((item) => item.id === recursoId);
    requireCondition(resource && canAccessRecord(user, P.DELETE_RESOURCE, resource), "No tienes permiso para solicitar la cancelación de este recurso.");
    requireCondition(text(justification).length > 0, "La justificación es obligatoria.");
    requireCondition(resource.estado !== "Cancelado" && !pending(recursoId), "El recurso ya está cancelado o tiene una solicitud pendiente.");
    const request = { id: nextId(state.solicitudes), recursoId, justificacion: text(justification), solicitante: user.name, solicitanteId: user.id, estado: "Pendiente", resolucion: "", revisor: "" };
    publish({ solicitudes: [...state.solicitudes, request] });
    return request;
  }

  function reviewCancellation(user, id, approved, reason) {
    // La aprobación reutiliza el permiso de cancelación existente y se restringe
    // al administrador. No se añaden permisos ni se amplían los del funcionario.
    requireCondition(user?.role === ROLES.ADMIN && hasPermission(user, P.DELETE_RESOURCE), "Solo un administrador puede resolver solicitudes.");
    requireCondition(typeof approved === "boolean" && text(reason).length > 0, "Indica una resolución justificada.");
    const request = state.solicitudes.find((item) => item.id === id);
    requireCondition(request?.estado === "Pendiente", "La solicitud ya no está pendiente.");
    publish({
      solicitudes: state.solicitudes.map((item) => item.id === id ? { ...item, estado: approved ? "Aprobada" : "Rechazada", resolucion: text(reason), revisor: user.name } : item),
      recursos: approved ? state.recursos.map((item) => item.id === request.recursoId ? { ...item, estado: "Cancelado" } : item) : state.recursos,
    });
  }

  function saveArea(user, draft, id) {
    requireCondition(hasPermission(user, P.MANAGE_CATEGORIES), "No tienes permiso para administrar áreas.");
    const original = state.areas.find((area) => area.id === id);
    const fixed = areaCatalog.find((area) => area.id === id);
    requireCondition(original && fixed, "Las áreas principales pertenecen a un catálogo fijo; no se pueden crear libremente.");
    requireCondition(draft.nombre === fixed.nombre && draft.color === fixed.color, "Los nombres y colores de las áreas principales son fijos.");
    requireCondition(Array.isArray(draft.subareas) && draft.subareas.length === fixed.subareas.length && fixed.subareas.every((sub) => draft.subareas.some((item) => item.id === sub.id && item.nombre === sub.nombre)), "Las subáreas pertenecen a un catálogo controlado y no se pueden renombrar, añadir ni eliminar libremente.");
    const area = { ...original, subareas: fixed.subareas.map((sub) => ({ ...sub, activa: draft.subareas.find((item) => item.id === sub.id).activa !== false })) };
    publish({ areas: state.areas.map((item) => item.id === id ? area : item) });
    return area;
  }

  function setAreaActive(user, id, active) {
    requireCondition(hasPermission(user, P.MANAGE_CATEGORIES), "No tienes permiso para administrar áreas.");
    requireCondition(state.areas.some((area) => area.id === id) && typeof active === "boolean", "Área o estado inválido.");
    publish({ areas: state.areas.map((area) => area.id === id ? { ...area, activa: active } : area) });
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    saveRecord, requestCancellation, reviewCancellation, saveArea, setAreaActive,
  };
}

export const demoStore = createDemoStore();
