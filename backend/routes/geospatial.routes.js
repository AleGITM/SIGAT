const express = require("express");
const { HttpError, send } = require("../middleware/http");
const { optional, required, validate } = require("../validators/request");

const numberIn = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const latitude = numberIn(-90, 90);
const longitude = numberIn(-180, 180);
const decimal = (check) => (value) => typeof value === "string" && value.length <= 64
  && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && check(Number(value));
const maxVertices = 5000;
const maxConcurrent = 2;
const statementTimeoutMs = 2000;
const polygonsOf = (geometry) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
const point = (value) => Array.isArray(value) && value.length === 2 && longitude(value[0]) && latitude(value[1]);

function polygonShape(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates) || Object.hasOwn(geometry, "crs")) return false;
  const polygons = polygonsOf(geometry);
  return ["Polygon", "MultiPolygon"].includes(geometry.type) && polygons.length > 0
    && polygons.every((polygon) => Array.isArray(polygon) && polygon.length > 0
      && polygon.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(point)));
}

function geospatialRoutes(pool) {
  const router = express.Router();

  let active = 0;

  async function read(sql, params) {
    if (typeof pool?.connect !== "function") throw new HttpError(503, "GEO_UNAVAILABLE", "La consulta territorial no está disponible");
    if (active >= maxConcurrent) throw new HttpError(429, "GEO_BUSY", "Hay otras consultas territoriales en curso. Intenta nuevamente en unos instantes.");
    active++;
    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN READ ONLY");
      await client.query(`SET LOCAL statement_timeout = '${statementTimeoutMs}ms'`);
      const { rows } = await client.query({ text: sql, values: params, query_timeout: statementTimeoutMs + 1000 });
      return rows[0].data;
    } catch (error) {
      if (error.code === "57014" || /^Query read timeout/.test(error.message)) {
        throw new HttpError(503, "GEO_TIMEOUT", "La consulta territorial excedió el tiempo disponible. Intenta nuevamente o reduce la superficie.");
      }
      if (error.code === "22023" || error.code === "SG422") throw new HttpError(422, "INVALID_GEOMETRY", error.message);
      if (error.code === "SG503" || error.code === "42883" || error.code?.startsWith("08")
        || ["57P01", "57P02", "57P03", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOENT"].includes(error.code)
        || /^(Connection terminated|timeout exceeded when trying to connect)/.test(error.message)) {
        throw new HttpError(503, "GEO_UNAVAILABLE", "La consulta territorial no está disponible en este momento");
      }
      throw error;
    } finally {
      let rollbackError;
      try {
        await client?.query({ text: "ROLLBACK", query_timeout: 1000 });
      } catch (error) {
        rollbackError = error;
      } finally {
        active--;
        client?.release(rollbackError);
      }
    }
  }

  router.get("/punto", validate({ query: { latitud: required(decimal(latitude)), longitud: required(decimal(longitude)) } }),
    async (req, res) => {
      const { longitud, latitud } = req.input.query;
      send(res, await read("SELECT sigat_api.identificar_punto($1,$2) AS data", [Number(longitud), Number(latitud)]));
    });

  router.post("/superficie", validate({ body: {
    geometry: optional(polygonShape),
    geometries: optional((value) => Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every(polygonShape)),
  } }), async (req, res) => {
    const { geometry, geometries } = req.input.body;
    if (Boolean(geometry) === Boolean(geometries)) {
      throw new HttpError(400, "VALIDATION_ERROR", "Envía una geometría o una lista de superficies");
    }
    const selection = geometries ?? [geometry];
    const vertices = selection.flatMap(polygonsOf).flat().reduce((count, ring) => count + ring.length, 0);
    if (vertices > maxVertices) {
      throw new HttpError(422, "INVALID_GEOMETRY", "La selección admite hasta 5.000 vértices en total");
    }
    send(res, await read("SELECT sigat_api.medir_superficie($1::jsonb) AS data", [JSON.stringify(selection)]));
  });

  router.post("/distancia", validate({ body: { inicio: required(point), termino: required(point) } }), async (req, res) => {
    const { inicio, termino } = req.input.body;
    const metros = await read("SELECT sigat_api.medir_distancia($1,$2,$3,$4) AS data", [...inicio, ...termino]);
    send(res, { metros });
  });

  return router;
}

module.exports = { geospatialRoutes };
