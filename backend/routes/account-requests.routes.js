const express = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const { HttpError, send } = require("../middleware/http");
const { createLoginLimit } = require("../middleware/login-limit");
const { P, ROLES } = require("../config/permissions");
const { required, optional, text, oneOf, isCut, validate } = require("../validators/request");
const { login } = require("../validators/contracts");
const { hashPassword, validPassword, temporaryPassword } = require("../services/auth.service");

const submission = {
  nombre: required(text(100)), email: login.email,
  password: optional(validPassword),
};
const params = { id: required((value) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) };
const resolution = {
  aprobada: required((value) => typeof value === "boolean"),
  rol: optional(oneOf(...Object.values(ROLES))),
  comunaId: optional(isCut),
};

function accountRequestsRoutes(auth, users) {
  const router = express.Router();
  const identify = authenticate(auth);
  const manage = authorize({ permission: P.MANAGE_USERS });
  router.use("/solicitudes-cuenta", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const limit = createLoginLimit({
    byAccount: 5, byAddress: 20, code: "ACCOUNT_REQUEST_LIMIT",
    message: "Demasiados envíos de solicitudes. Intenta más tarde.",
  });

  router.post("/solicitudes-cuenta", validate({ body: submission }), limit, async (req, res) => {
    const { nombre, email } = req.input.body;
    await users.requestAccount(nombre.trim(), email.trim().toLowerCase(), null);
    send(res, null, 202);
  });
  router.get("/solicitudes-cuenta", identify, manage, async (req, res) => {
    send(res, await users.pendingAccounts(req.sessionId));
  });
  router.patch("/solicitudes-cuenta/:id", identify, manage, validate({ params, body: resolution }), async (req, res) => {
    const { aprobada, rol, comunaId } = req.input.body;
    if (aprobada ? !rol || (rol === ROLES.FUNCIONARIO) !== Boolean(comunaId) : rol || comunaId) {
      throw new HttpError(400, "INVALID_ACCOUNT_RESOLUTION", "Revisa el rol y la comuna de la cuenta");
    }
    const clave = aprobada ? temporaryPassword() : null;
    await users.resolveAccount(req.sessionId, req.input.params.id, aprobada, rol, comunaId, clave && await hashPassword(clave));
    send(res, clave ? { claveTemporal: clave } : null);
  });
  return router;
}

module.exports = { accountRequestsRoutes };
