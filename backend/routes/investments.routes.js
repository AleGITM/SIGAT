const express = require("express");
const { authenticate, authorize, municipalScope } = require("../middleware/auth");
const { HttpError, send } = require("../middleware/http");
const { fields, validate, required, optional, text, integer, numeric, oneOf } = require("../validators/request");
const { P, ROLES } = require("../config/permissions");
const contracts = require("../validators/contracts");

const kinds = ["recursos","proyectos"];
const operationKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function idempotencyKey(req) {
  const key = req.get("Idempotency-Key");
  if (!operationKey.test(key ?? "")) {
    throw new HttpError(400, "INVALID_OPERATION_KEY", "Se requiere una clave de operación UUID v4");
  }
  return key;
}

const requestBody = {
  kind: required(oneOf(...kinds)), registroId: required(integer(1)), version: required(integer(1)),
  tipo: required(oneOf("modificacion","cancelacion","revision")), justificacion: required(text(4000)),
  correccionSugerida: optional(text(4000)), revisionOrigenId: optional(integer(1)),
  campos: optional((value) => value && typeof value === "object" && !Array.isArray(value)),
};

const resourceIds = (value) => Array.isArray(value) && value.length <= 100
  && value.every(integer(1)) && new Set(value).size === value.length;
const fundingChanges = { agregar: required(resourceIds), retirar: required(resourceIds) };
const newFundingResource = { nombre: required(text(160)), monto_asignado: required(integer(0)) };
const fundedProject = {
  proyecto: required((value) => value && typeof value === "object" && !Array.isArray(value)),
  existentes: required(resourceIds),
  nuevos: required((value) => Array.isArray(value) && value.length <= 30),
};

function validateDateOrder({ fechaInicio, fechaTermino }) {
  if (fechaInicio && fechaTermino && fechaTermino < fechaInicio) {
    throw new HttpError(422, "INVALID_PROJECT_DATES", "Revisa las fechas del proyecto", [
      { field: "fechaTermino", issue: "Debe ser igual o posterior a la fecha de inicio" },
    ]);
  }
}

function validateProposal(input) {
  if ((input.correccionSugerida !== undefined && input.tipo !== "revision")
    || (input.revisionOrigenId !== undefined && input.tipo !== "modificacion")) {
    throw new HttpError(400, "INVALID_PROPOSAL", "Los datos no corresponden al tipo de solicitud");
  }
  if (input.tipo !== "modificacion") {
    if (input.campos !== undefined) throw new HttpError(400,"INVALID_PROPOSAL","La cancelación o revisión no admite cambios en campos oficiales");
    return;
  }
  const rules = input.kind === "recursos" ? contracts.resource : contracts.project;
  // V028 contrasta los años históricos con el original bajo bloqueo al enviar y aprobar.
  fields(input.campos, { ...rules, anio: required(integer(1900, 2100)), ubicacion: contracts.locationChange }, "Datos de la propuesta");
  validateDateOrder(input.campos);
}

function investmentsRoutes(auth, repo) {
  const router = express.Router();
  const identify = authenticate(auth);
  const member = authorize({ permission: P.VIEW_REQUESTS });
  const reviewer = authorize({ permission: P.REVIEW_REQUESTS });
  const admin = authorize({ roles:[ROLES.ADMIN] });
  const privateResponse = (_req,res,next) => { res.set("Cache-Control","no-store"); next(); };

  router.get("/areas", validate({ query: contracts.areasQuery }), async (req, res) => {
    const { buscar, estado } = req.input.query;
    const active = estado === undefined ? null : estado === "true";
    const areas = await repo.readAreas(active);
    send(res, buscar ? areas.filter(({ nombre }) => nombre.toLowerCase().includes(buscar.toLowerCase())) : areas);
  });
  router.get("/inversiones", async (_req,res) => send(res,await repo.readPortfolio()));
  router.get("/inversiones/:kind/:id", validate({ params: {
    kind: required(oneOf(...kinds)), id: required(numeric(integer(1))),
  } }), async (req, res) => {
    const { kind, id } = req.input.params;
    const record = await repo.readPublicInvestment(kind, id);
    if (!record) throw new HttpError(404, "RECORD_NOT_FOUND", "La inversión vigente ya no está disponible");
    send(res, record);
  });
  router.get("/solicitudes", identify,member,privateResponse,async (req,res) => send(res,await repo.readRequests(req.sessionId)));
  router.post("/solicitudes",identify,member,privateResponse,validate({body:requestBody}),async (req,res) => {
    if (req.user.role === ROLES.CONSULTOR && req.input.body.tipo !== "revision") {
      throw new HttpError(403, "FORBIDDEN", "Tu perfil solo puede enviar solicitudes de revisión");
    }
    validateProposal(req.input.body);
    send(res,{id:Number(await repo.createRequest(req.sessionId,idempotencyKey(req),req.input.body))},201);
  });
  router.patch("/solicitudes/:id/resolucion",identify,reviewer,privateResponse,validate({params:contracts.officialId,body:contracts.review}),async (req,res) => {
    await repo.resolve(req.sessionId,req.input.params.id,req.input.body);
    send(res,null);
  });
  router.patch("/solicitudes/:id/prioridad",identify,reviewer,privateResponse,validate({
    params:contracts.officialId,body:{prioridad:required(oneOf("Alta","Media","Baja"))},
  }),async (req,res) => {
    await repo.prioritize(req.sessionId,req.input.params.id,req.input.body.prioridad);
    send(res,null);
  });
  router.patch("/solicitudes/:id/lectura",identify,member,privateResponse,validate({params:contracts.officialId}),async (req,res) => {
    await repo.markRead(req.sessionId,req.input.params.id);
    send(res,null);
  });
  router.post("/proyectos/con-financiamiento", identify,
    authorize({ permission: P.CREATE_PROJECT }), authorize({ permission: P.CREATE_RESOURCE }),
    privateResponse, validate({ body: fundedProject }),
    async (req, res) => {
      const { proyecto, existentes, nuevos } = req.input.body;
      fields(proyecto, contracts.project, "Datos del proyecto");
      validateDateOrder(proyecto);
      for (const item of nuevos) fields(item, newFundingResource, "Datos del recurso asociado");
      send(res, await repo.saveFunding(req.sessionId, idempotencyKey(req), null, { proyecto, nuevos }, existentes, []), 201);
    });
  router.post("/proyectos/:id/financiamiento", identify,
    authorize({ permission: P.EDIT_PROJECT }), authorize({ permission: P.EDIT_RESOURCE }),
    privateResponse, validate({ params: contracts.officialId, body: fundingChanges }),
    async (req, res) => {
      const { agregar, retirar } = req.input.body;
      if (!agregar.length && !retirar.length) throw new HttpError(400, "VALIDATION_ERROR", "Selecciona un cambio de financiamiento");
      send(res, await repo.saveFunding(req.sessionId, idempotencyKey(req), req.input.params.id, null, agregar, retirar));
    });
  for (const kind of kinds) {
    const resource = kind === "recursos";
    router.post(`/${kind}`,identify,authorize({permission:resource ? P.CREATE_RESOURCE : P.CREATE_PROJECT}),
      validate({body:resource ? contracts.resource : contracts.project}),
      municipalScope({ destination:(req) => req.input.body.comunaId }),
      async (req,res) => {
        validateDateOrder(req.input.body);
        send(res,await repo.create(req.sessionId, idempotencyKey(req), kind, req.input.body),201);
      });
  }
  router.get("/usuarios",identify,admin,privateResponse,validate({query:contracts.usersQuery}),async (req,res) => {
    const { buscar,rol } = req.input.query;
    const rows = await repo.readUsers(req.sessionId);
    send(res,rows.filter((item) => (!rol || item.role===rol) && (!buscar || `${item.nombre} ${item.email}`.toLowerCase().includes(buscar.toLowerCase()))));
  });
  router.patch("/areas/:id",identify,admin,validate({params:contracts.officialId,body:contracts.areaActive}),async (req,res) => {
    await repo.setAreaActive(req.sessionId,req.input.params.id,req.input.body.activa);
    send(res,null);
  });
  return router;
}

module.exports = { investmentsRoutes };
