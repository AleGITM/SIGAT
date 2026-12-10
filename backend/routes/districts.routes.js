const express = require("express");
const { HttpError, send } = require("../middleware/http");
const { validate } = require("../validators/request");
const { districtParams, districtEdition, zonesQuery } = require("../validators/contracts");
const { createDistrictsRepository } = require("../repositories/districts.repository");

function districtsRoutes(pool) {
  const router = express.Router();
  const districts = createDistrictsRepository(pool);

  router.get("/", validate({ query: zonesQuery }), async (req, res) => {
    const query = req.input.query;
    if (query.geometria === "true" && !query.comuna) {
      throw new HttpError(400, "VALIDATION_ERROR", "Indica la comuna para consultar las geometrías distritales");
    }
    send(res, await districts.list(query));
  });

  router.get("/:codigo", validate({ params: districtParams, query: districtEdition }), async (req, res) => {
    const district = await districts.find(req.input.params.codigo, req.input.query.anio);
    if (!district) throw new HttpError(404, "DISTRICT_NOT_FOUND", "Distrito censal no encontrado");
    send(res, district);
  });
  return router;
}

module.exports = { districtsRoutes };
