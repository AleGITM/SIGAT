const express = require("express");
const { health, databaseHealth } = require("../controllers/health.controller");

module.exports = function healthRoutes(pool) {
  const router = express.Router();
  router.get("/health", health);
  router.get("/health/db", databaseHealth(pool));
  return router;
};
