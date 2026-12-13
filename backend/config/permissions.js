const ROLES = Object.freeze({ ADMIN: "administrador", FUNCIONARIO: "funcionario", CONSULTOR: "consultor" });
const P = Object.freeze({
  VIEW_PUBLIC: "publico.consultar",
  VIEW_REPORTS: "reportes.consultar",
  VIEW_REQUESTS: "solicitudes.consultar",
  REPORT_INCONSISTENCY: "solicitudes.reportar",
  VIEW_HISTORY: "historial.consultar",
  REVIEW_REQUESTS: "solicitudes.resolver",
  ADVANCED_FILTERS: "filtros.avanzados",
  CREATE_RESOURCE: "recursos.crear",
  EDIT_RESOURCE: "recursos.editar",
  DELETE_RESOURCE: "recursos.eliminar",
  CREATE_PROJECT: "proyectos.crear",
  EDIT_PROJECT: "proyectos.editar",
  DELETE_PROJECT: "proyectos.eliminar",
  MANAGE_ZONES: "zonas.gestionar",
  MANAGE_CATEGORIES: "categorias.gestionar",
  MANAGE_USERS: "usuarios.gestionar",
});
const municipalPermissions = [
  P.CREATE_RESOURCE, P.EDIT_RESOURCE, P.DELETE_RESOURCE,
  P.CREATE_PROJECT, P.EDIT_PROJECT, P.DELETE_PROJECT,
];
const grants = new Map([
  [ROLES.ADMIN, Object.values(P)],
  [ROLES.FUNCIONARIO, [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.VIEW_REQUESTS, P.REPORT_INCONSISTENCY, P.VIEW_HISTORY, ...municipalPermissions]],
  [ROLES.CONSULTOR, [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.ADVANCED_FILTERS, P.VIEW_REQUESTS, P.REPORT_INCONSISTENCY]],
]);
const isCut = (value) => typeof value === "string" && /^\d{5}$/.test(value);
const hasPermission = (role, permission) => role == null ? permission === P.VIEW_REPORTS : grants.get(role)?.includes(permission) ?? false;

module.exports = { ROLES, P, isCut, hasPermission };
