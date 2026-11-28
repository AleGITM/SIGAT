const express = require("express");
const { HttpError, send } = require("../middleware/http");
const { validate } = require("../validators/request");
const { communeParams, municipalityQuery, municipalityRecordsQuery } = require("../validators/contracts");
const { createMunicipalitiesRepository } = require("../repositories/municipalities.repository");

const connectionErrors = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOENT", "ENOTFOUND", "EAI_AGAIN",
  "57P01", "57P02", "57P03", "53300",
]);

async function read(query) {
  try {
    return await query();
  } catch (error) {
    if (error.code?.startsWith("08") || connectionErrors.has(error.code)
      || /^(Query read timeout|Connection terminated|timeout exceeded when trying to connect)/.test(error.message)) {
      throw new HttpError(503, "DATABASE_UNAVAILABLE", "La consulta municipal no está disponible en este momento");
    }
    throw error;
  }
}

function municipalitiesRoutes(pool) {
  const router = express.Router();
  const municipalities = createMunicipalitiesRepository(pool);

  router.get("/", validate({ query: municipalityQuery }), async (req, res) => {
    send(res, await read(() => municipalities.list(req.input.query)));
  });

  router.get("/:comunaId", validate({ params: communeParams }), async (req, res) => {
    const municipality = await read(() => municipalities.findByCut(req.input.params.comunaId));
    if (!municipality) throw new HttpError(404, "MUNICIPALITY_NOT_FOUND", "Municipalidad no encontrada");
    send(res, municipality);
  });

  router.get("/:comunaId/registros", validate({ params: communeParams, query: municipalityRecordsQuery }), () => {
    throw new HttpError(501, "NOT_IMPLEMENTED", "Operación de municipalidades pendiente de implementación");
  });

  return router;
}

module.exports = { municipalitiesRoutes };
