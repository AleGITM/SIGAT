import { demoData } from "./demoData.js";
import { communes } from "../../src/data/territory.js";
import { estadosProyecto, prioridades } from "../../src/data/recordCatalog.js";
import { areaCatalog, reconcileAreaCatalog } from "./areaCatalog.js";
import { canAccessRecord, hasPermission, normalizeComuna, PERMISSIONS as P } from "../../src/config/permissions.js";

import { proposedLocation } from "../../src/services/recordLocation.js";
import { createRequestWorkflow } from "../../src/services/requestWorkflow.js";

const requireCondition = (condition, message) => { if (!condition) throw new Error(message); };
const text = (value) => String(value ?? "").trim();
const nextId = (records) => Math.max(0, ...records.map((record) => record.id)) + 1;
const freeze = (value) => {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};

// Adaptador de demostración independiente de la futura API. Solo memoria de esta
// pestaña: no usa red, base de datos ni almacenamiento persistente de registros.
export function createDemoStore(seed = demoData, now = () => new Date().toISOString()) {
  let state = freeze(structuredClone({ ...seed, areas: reconcileAreaCatalog(seed.areas) }));
  const listeners = new Set();
  const publish = (patch) => {
    state = freeze({ ...state, ...patch });
    listeners.forEach((listener) => listener());
  };
  function validateRecord(kind, draft, original, { preserveProposedLocation = false } = {}) {
    const isResource = kind === "recursos";
    const comunaId = normalizeComuna(draft.comunaId);
    const ubicacion = preserveProposedLocation
      ? draft.ubicacion
      : original && draft.cambiarUbicacion ? proposedLocation(draft)
        : original?.comunaId === comunaId ? original?.ubicacion ?? null : null;
    const record = {
      nombre: text(draft.nombre), descripcion: text(draft.descripcion),
      comunaId, categoria_id: Number(draft.categoria_id),
      subareaId: text(draft.subareaId), anio: Number(draft.anio), prioridad: draft.prioridad,
      ubicacion,
      ...(isResource ? { monto_asignado: Number(draft.monto_asignado), zona_id: draft.zona_id ? Number(draft.zona_id) : null, estado: original?.estado ?? "Activo" }
        : { presupuesto: Number(draft.presupuesto), estado: draft.estado }),
    };
    requireCondition(record.nombre.length > 0 && record.nombre.length <= 160, "Ingresa un nombre de hasta 160 caracteres.");
    requireCondition(record.descripcion.length <= 10000, "La descripción admite hasta 10.000 caracteres.");
    requireCondition(communes.some((comuna) => comuna.id === record.comunaId), "Selecciona una comuna del catálogo local.");
    requireCondition(Number.isInteger(record.anio) && record.anio >= 1900 && record.anio <= 2100, "Ingresa un año entre 1900 y 2100.");
    const amount = isResource ? record.monto_asignado : record.presupuesto;
    requireCondition(Number.isSafeInteger(amount) && amount >= 0 && text(isResource ? draft.monto_asignado : draft.presupuesto) !== "", "Ingresa un monto entero válido en pesos chilenos.");
    requireCondition(prioridades.includes(record.prioridad), "Selecciona una prioridad válida.");
    const area = state.areas.find((item) => item.id === record.categoria_id);
    requireCondition(area && (area.activa || original?.categoria_id === area.id), "Selecciona un área activa.");
    const subarea = area.subareas.find((item) => item.id === record.subareaId);
    requireCondition(subarea && (subarea.activa || original?.subareaId === subarea.id), "Selecciona una subárea activa del área elegida.");
    if (isResource && record.zona_id !== null) {
      requireCondition(state.zonas.some((zone) => zone.id === record.zona_id && (!zone.comunaId || zone.comunaId === comunaId)),
        "Selecciona una zona válida.");
    }
    if (!isResource) requireCondition(estadosProyecto.includes(record.estado), "Selecciona un estado de proyecto válido.");
    return original ? { ...original, ...record } : record;
  }

  function saveRecord(kind, user, draft, id) {
    requireCondition(id == null, "Para editar un registro debes enviar una solicitud.");
    requireCondition(["recursos", "proyectos"].includes(kind), "Tipo de registro inválido.");
    const permission = kind === "recursos" ? P.CREATE_RESOURCE : P.CREATE_PROJECT;
    requireCondition(canAccessRecord(user, permission, draft), "No tienes permiso para registrar en esta comuna.");
    const records = state[kind];
    const result = { ...validateRecord(kind, draft), id: nextId(records) };
    publish({ [kind]: [...records, result] });
    return result;
  }

  const workflow = createRequestWorkflow({ getSnapshot: () => state, publish, validateRecord, now });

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
    saveRecord, ...workflow, saveArea, setAreaActive,
  };
}

export const demoStore = createDemoStore();
