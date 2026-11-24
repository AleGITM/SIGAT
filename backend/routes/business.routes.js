const express = require("express");
const { authenticate, authorize, municipalScope } = require("../middleware/auth");
const { HttpError } = require("../middleware/http");
const { validate } = require("../validators/request");
const v = require("../validators/contracts");
const { P, ROLES } = require("../config/permissions");
const { authController } = require("../controllers/auth.controller");

const unavailable = (module) => new HttpError(501, "NOT_IMPLEMENTED", `Operación de ${module} pendiente de implementación`);

function businessRoutes({ auth, records }) {
  const router = express.Router();
  const identify = authenticate(auth);
  const permission = (value) => authorize({ permission: value });
  const add = (method, path, module, rules, guards = []) => {
    router[method](path, ...guards, validate(rules), () => { throw unavailable(module); });
  };
  const scoped = (kind, edit) => municipalScope({
    destination: (req) => req.input.body?.comunaId,
    loadOriginal: edit ? (req) => records.findScope(kind, req.input.params.id) : undefined,
  });
  const write = (method, path, kind, access, rules, scope) => {
    router[method](path, identify, permission(access), validate(rules), scope, () => { throw unavailable(kind); });
  };

  const sessions = authController(auth);
  router.post("/auth/login", validate({ body: v.login }), sessions.login);
  router.get("/auth/session", identify, validate(), sessions.session);
  add("post", "/auth/logout", "revocación de sesión", {}, [identify]);

  const userGuard = [identify, permission(P.MANAGE_USERS)];
  add("get", "/usuarios", "usuarios", { query: v.usersQuery }, userGuard);
  add("get", "/usuarios/:id", "usuarios", { params: v.userParams }, userGuard);

  add("get", "/municipalidades", "municipalidades", { query: v.municipalityQuery });
  add("get", "/municipalidades/:comunaId", "municipalidades", { params: v.communeParams });
  add("get", "/municipalidades/:comunaId/registros", "municipalidades", { params: v.communeParams, query: v.municipalityRecordsQuery });

  for (const [kind, query, body, create, edit] of [
    ["recursos", v.resourceQuery, v.resource, P.CREATE_RESOURCE, P.EDIT_RESOURCE],
    ["proyectos", v.projectQuery, v.project, P.CREATE_PROJECT, P.EDIT_PROJECT],
  ]) {
    add("get", `/${kind}`, kind, { query });
    add("get", `/${kind}/:id`, kind, { params: v.officialId });
    write("post", `/${kind}`, kind, create, { body }, scoped(kind, false));
    write("put", `/${kind}/:id`, kind, edit, { params: v.officialId, body }, scoped(kind, true));
  }

  add("get", "/areas", "áreas", { query: v.areasQuery });
  add("get", "/areas/:id/subareas", "subáreas", { params: v.officialId });
  const categoryGuard = [identify, permission(P.MANAGE_CATEGORIES)];
  add("patch", "/areas/:id", "áreas", { params: v.officialId, body: v.areaActive }, categoryGuard);
  add("patch", "/areas/:id/subareas/:subareaId", "subáreas", { params: v.subareaParams, body: v.areaActive }, categoryGuard);

  add("get", "/zonas/referencia", "zonas de referencia", {});
  add("get", "/zonas/distritos", "distritos", { query: v.zonesQuery });
  add("get", "/zonas/distritos/:codigo", "distritos", { params: v.districtParams });

  router.get("/cancelaciones", identify, permission(P.DELETE_RESOURCE),
    validate({ query: v.cancellationsQuery }),
    municipalScope({ destination: (req) => req.input.query.comuna ?? req.user.comunaId }),
    (req) => {
      if (req.user.role === ROLES.FUNCIONARIO) req.input.query.comuna = req.user.comunaId;
      throw unavailable("cancelaciones");
    });
  write("post", "/recursos/:id/cancelaciones", "cancelaciones", P.DELETE_RESOURCE,
    { params: v.officialId, body: v.cancellation }, scoped("recursos", true));
  add("patch", "/cancelaciones/:id", "cancelaciones", { params: v.officialId, body: v.review },
    [identify, authorize({ roles: [ROLES.ADMIN], permission: P.DELETE_RESOURCE })]);

  add("get", "/dashboard", "dashboard", { query: v.dashboardQuery });
  add("post", "/dashboard/analisis-territorial", "análisis territorial", { query: v.dashboardQuery, body: v.spatialAnalysis });
  add("get", "/reportes", "reportes", { query: v.reportQuery }, [identify, permission(P.VIEW_REPORTS)]);
  return router;
}

module.exports = { businessRoutes };
