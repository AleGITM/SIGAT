const express = require("express");
const { authenticate, authorize, municipalScope } = require("../middleware/auth");
const { HttpError, send } = require("../middleware/http");
const { validate } = require("../validators/request");
const { required, optional, text, integer, oneOf } = require("../validators/request");
const { P, ROLES } = require("../config/permissions");
const contracts = require("../validators/contracts");

const kinds = ["recursos","proyectos"];
const roles = [ROLES.ADMIN,ROLES.FUNCIONARIO];
const requestBody = {
  kind: required(oneOf(...kinds)), registroId: required(integer(1)), version: required(integer(1)),
  tipo: required(oneOf("modificacion","cancelacion")), justificacion: required(text(4000)),
  campos: optional((value) => value && typeof value === "object" && !Array.isArray(value)),
};

function validateFields(input) {
  if (input.tipo === "cancelacion") {
    if (input.campos !== undefined) throw new HttpError(400,"INVALID_PROPOSAL","La cancelación no recibe cambios de campos");
    return;
  }
  const fields = input.campos;
  const rules = input.kind === "recursos" ? contracts.resource : contracts.project;
  const modifiedLocation = fields?.ubicacion;
  if (!fields || Object.keys(fields).some((key) => key !== "ubicacion" && !Object.hasOwn(rules,key))) {
    throw new HttpError(400,"INVALID_PROPOSAL","La propuesta contiene campos desconocidos");
  }
  for (const [key,rule] of Object.entries(rules)) {
    if (!rule.check(fields[key]) && !(fields[key] === undefined && !rule.required)) {
      throw new HttpError(400,"INVALID_PROPOSAL",`Revisa el campo ${key}`);
    }
  }
  if (modifiedLocation !== undefined && (!modifiedLocation || modifiedLocation.tipo !== "propuesta"
    || typeof modifiedLocation.latitud !== "number" || typeof modifiedLocation.longitud !== "number"
    || typeof modifiedLocation.fuente !== "string" || modifiedLocation.fuente.length > 2048)) {
    throw new HttpError(400,"INVALID_PROPOSAL","Revisa las coordenadas y la fuente");
  }
}

function investmentsRoutes(auth, repo) {
  const router = express.Router();
  const identify = authenticate(auth);
  const member = authorize({ roles });
  const admin = authorize({ roles:[ROLES.ADMIN] });
  const privateResponse = (_req,res,next) => { res.set("Cache-Control","no-store"); next(); };

  router.get("/inversiones", async (_req,res) => send(res,await repo.readPortfolio()));
  router.get("/solicitudes", identify,member,privateResponse,async (req,res) => send(res,await repo.readRequests(req.sessionId)));
  router.post("/solicitudes",identify,member,privateResponse,validate({body:requestBody}),async (req,res) => {
    validateFields(req.input.body);
    send(res,{id:Number(await repo.createRequest(req.sessionId,req.input.body))},201);
  });
  router.patch("/solicitudes/:id/resolucion",identify,admin,privateResponse,validate({params:contracts.officialId,body:contracts.review}),async (req,res) => {
    await repo.resolve(req.sessionId,req.input.params.id,req.input.body);
    send(res,null);
  });
  router.patch("/solicitudes/:id/prioridad",identify,admin,privateResponse,validate({
    params:contracts.officialId,body:{prioridad:required(oneOf("Alta","Media","Baja"))},
  }),async (req,res) => {
    await repo.prioritize(req.sessionId,req.input.params.id,req.input.body.prioridad);
    send(res,null);
  });
  router.patch("/solicitudes/:id/lectura",identify,member,privateResponse,validate({params:contracts.officialId}),async (req,res) => {
    await repo.markRead(req.sessionId,req.input.params.id);
    send(res,null);
  });
  for (const kind of kinds) {
    const resource = kind === "recursos";
    router.post(`/${kind}`,identify,authorize({permission:resource ? P.CREATE_RESOURCE : P.CREATE_PROJECT}),
      validate({body:resource ? contracts.resource : contracts.project}),
      municipalScope({ destination:(req) => req.input.body.comunaId }),
      async (req,res) => send(res,await repo.create(req.sessionId,kind,req.input.body),201));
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
