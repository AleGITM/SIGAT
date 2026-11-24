const ROLES = Object.freeze({ ADMIN: "administrador", FUNCIONARIO: "funcionario", CONSULTOR: "consultor" });
const P = Object.freeze({
  VIEW_PUBLIC: "publico.consultar",
  VIEW_REPORTS: "reportes.consultar",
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
  [ROLES.FUNCIONARIO, [P.VIEW_PUBLIC, P.VIEW_REPORTS, ...municipalPermissions]],
  [ROLES.CONSULTOR, [P.VIEW_PUBLIC, P.VIEW_REPORTS, P.ADVANCED_FILTERS]],
]);
const isCut = (value) => typeof value === "string" && /^\d{5}$/.test(value);
const hasPermission = (role, permission) => grants.get(role)?.includes(permission) ?? false;

module.exports = { ROLES, P, isCut, hasPermission };
