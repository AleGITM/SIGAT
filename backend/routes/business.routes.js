const express = require("express");
const { authenticate } = require("../middleware/auth");
const { validate } = require("../validators/request");
const v = require("../validators/contracts");
const { createLoginLimit } = require("../middleware/login-limit");
const { authController } = require("../controllers/auth.controller");

function businessRoutes({ auth }) {
  const router = express.Router();
  const identify = authenticate(auth);
  const sessions = authController(auth);
  router.post("/auth/login", validate({ body: v.login }), createLoginLimit(), sessions.login);
  router.get("/auth/session", identify, validate(), sessions.session);
  router.post("/auth/logout", identify, validate(), sessions.logout);
  router.post("/auth/clave", identify, validate({ body: v.passwordChange }), sessions.changePassword);

  return router;
}

module.exports = { businessRoutes };
