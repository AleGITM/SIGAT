export const ROLES = Object.freeze({ ADMIN: "administrador", FUNCIONARIO: "funcionario", CONSULTOR: "consultor" });
export const ROLE_LABELS = Object.freeze({ administrador: "Administrador", funcionario: "Funcionario municipal", consultor: "Consultor" });
export const PERMISSIONS = Object.freeze({
  VIEW_PUBLIC: "publico.consultar",
  VIEW_REPORTS: "reportes.consultar",
  VIEW_REQUESTS: "solicitudes.consultar",
  REPORT_INCONSISTENCY: "solicitudes.reportar",
  VIEW_HISTORY: "historial.consultar",
  REVIEW_REQUESTS: "solicitudes.resolver",
  ADVANCED_FILTERS: "filtros.avanzados",
  CREATE_RESOURCE: "recursos.crear", EDIT_RESOURCE: "recursos.editar", DELETE_RESOURCE: "recursos.eliminar",
  CREATE_PROJECT: "proyectos.crear", EDIT_PROJECT: "proyectos.editar", DELETE_PROJECT: "proyectos.eliminar",
  MANAGE_ZONES: "zonas.gestionar", MANAGE_CATEGORIES: "categorias.gestionar", MANAGE_USERS: "usuarios.gestionar",
});
const P = PERMISSIONS;
const comunaScoped = [P.CREATE_RESOURCE, P.EDIT_RESOURCE, P.DELETE_RESOURCE, P.CREATE_PROJECT, P.EDIT_PROJECT, P.DELETE_PROJECT];
const grants = {
  [ROLES.ADMIN]: Object.values(P),
  [ROLES.FUNCIONARIO]: [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.VIEW_REQUESTS, P.REPORT_INCONSISTENCY, P.VIEW_HISTORY, ...comunaScoped],
  [ROLES.CONSULTOR]: [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.ADVANCED_FILTERS, P.VIEW_REQUESTS, P.REPORT_INCONSISTENCY],
};
export const normalizeComuna = (value) => /^\d{4,5}$/.test(String(value ?? "")) ? String(value).padStart(5, "0") : null;

// Permiso de interfaz. Para escribir registros se debe usar canAccessRecord con la comuna destino.
export function hasPermission(user, permission) {
  if (!user) return permission === P.VIEW_PUBLIC || permission === P.VIEW_REPORTS;
  return grants[user.role]?.includes(permission) ?? false;
}

// El backend deberá comprobar identidad, rol y comuna sobre cada operación y registro real.
export function canAccessRecord(user, permission, record) {
  if (!hasPermission(user, permission)) return false;
  if (user?.role !== ROLES.FUNCIONARIO || !(comunaScoped.includes(permission) || permission === P.REPORT_INCONSISTENCY)) return true;
  const assigned = normalizeComuna(user.comunaId);
  const target = normalizeComuna(record?.comunaId);
  return Boolean(assigned && target && assigned === target);
}

export function canModifyRecord(user, permission, original, destination = original) {
  if (!comunaScoped.includes(permission)) return false;
  // Evita tanto tomar registros ajenos como mover los propios a otra comuna.
  return canAccessRecord(user, permission, original) && canAccessRecord(user, permission, destination);
}
