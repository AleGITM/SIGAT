const express = require("express");
const { HttpError, send } = require("../middleware/http");
const { spatialFilters } = require("../validators/contracts");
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

const selectionBody = {
  geometry: optional(polygonShape),
  geometries: optional((value) => Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every(polygonShape)),
};

function selectionParam({ geometry, geometries }) {
  if (Boolean(geometry) === Boolean(geometries)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Envía una geometría o una lista de superficies");
  }
  const selection = geometries ?? [geometry];
  const vertices = selection.flatMap(polygonsOf).flat().reduce((count, ring) => count + ring.length, 0);
  if (vertices > maxVertices) {
    throw new HttpError(422, "INVALID_GEOMETRY", "La selección admite hasta 5.000 vértices en total");
  }
  return JSON.stringify(selection);
}

const filterParams = ({ comuna, area, anio, zona, tipo }) =>
  [comuna ?? null, area ?? null, anio ?? null, zona === "sin-zona" ? 0 : zona ?? null, tipo ?? null];

function geospatialRoutes(pool, cancellationPool) {
  const router = express.Router();

  let active = 0;

  async function read(response, sql, params, timeoutMs) {
    if (typeof pool?.connect !== "function") throw new HttpError(503, "GEO_UNAVAILABLE", "La consulta territorial no está disponible");
    if (active >= maxConcurrent) throw new HttpError(429, "GEO_BUSY", "Hay otras consultas territoriales en curso. Intenta nuevamente en unos instantes.");
    active++;
    let client;
    let cancellation;
    let disposeClient;
    function cancel() {
      if (response.writableFinished || cancellation || !cancellationPool) return;
      // El backend de esta conexión permanece reservado hasta recibir el
      // resultado de la señal y el de la consulta original.
      cancellation = cancellationPool.query({
        text: "SELECT pg_cancel_backend($1::integer)",
        values: [client.processID], query_timeout: 1000,
      }).catch((error) => { disposeClient = error; });
    }
    try {
      client = await pool.connect();
      await client.query("BEGIN READ ONLY");
      await client.query(`SET LOCAL statement_timeout = '${timeoutMs}ms'`);
      if (response.destroyed) return;
      response.once("close", cancel);
      const { rows } = await client.query({ text: sql, values: params, query_timeout: timeoutMs + 1000 });
      return rows[0].data;
    } catch (error) {
      if (response.destroyed) return;
      if (error.code === "57014" || /^Query read timeout/.test(error.message)) {
        throw new HttpError(503, "GEO_TIMEOUT", "La consulta territorial excedió el tiempo disponible. Intenta nuevamente o reduce el radio o la superficie.");
      }
      if (error.code === "22023" || error.code === "SG422") throw new HttpError(422, "INVALID_GEOMETRY", error.message);
      if (error.code === "SG503" || error.code === "42883" || error.code?.startsWith("08")
        || ["57P01", "57P02", "57P03", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOENT"].includes(error.code)
        || /^(Connection terminated|timeout exceeded when trying to connect)/.test(error.message)) {
        throw new HttpError(503, "GEO_UNAVAILABLE", "La consulta territorial no está disponible en este momento");
      }
      throw error;
    } finally {
      response.off("close", cancel);
      await cancellation;
      let rollbackError;
      try {
        await client?.query({ text: "ROLLBACK", query_timeout: 1000 });
      } catch (error) {
        rollbackError = error;
      } finally {
        active--;
        client?.release(rollbackError ?? disposeClient);
      }
    }
  }

  async function answer(res, sql, params, format = (data) => data, timeoutMs = statementTimeoutMs) {
    const data = await read(res, sql, params, timeoutMs);
    if (!res.destroyed) send(res, format(data));
  }

  router.get("/territorio/punto", validate({ query: { latitud: required(decimal(latitude)), longitud: required(decimal(longitude)) } }),
    async (req, res) => {
      const { longitud, latitud } = req.input.query;
      await answer(res, "SELECT sigat_api.identificar_punto($1,$2) AS data", [Number(longitud), Number(latitud)]);
    });

  router.post("/territorio/superficie", validate({ body: selectionBody }), async (req, res) => {
    await answer(res, "SELECT sigat_api.medir_superficie($1::jsonb) AS data", [selectionParam(req.input.body)]);
  });

  router.post("/dashboard/analisis-territorial", validate({ query: spatialFilters, body: selectionBody }), async (req, res) => {
    await answer(res, "SELECT sigat_api.analizar_inversiones_espaciales($1,$2,$3,$4,$5,$6) AS data",
      [selectionParam(req.input.body), ...filterParams(req.input.query)]);
  });

  router.post("/dashboard/comparacion-territorial", validate({ query: spatialFilters, body: selectionBody }), async (req, res) => {
    await answer(res, "SELECT sigat_api.comparar_poligonos($1,$2,$3,$4,$5,$6) AS data",
      [selectionParam(req.input.body), ...filterParams(req.input.query)], undefined, 12000);
  });

  router.post("/territorio/proximidad", validate({ query: spatialFilters, body: {
    centro: required(point), radioMetros: required(numberIn(1, 100000)),
  } }), async (req, res) => {
    const { centro, radioMetros } = req.input.body;
    await answer(res, "SELECT sigat_api.inversiones_proximas($1,$2,$3,$4,$5,$6,$7,$8) AS data",
      [...centro, radioMetros, ...filterParams(req.input.query)]);
  });

  router.post("/territorio/distancia", validate({ body: { inicio: required(point), termino: required(point) } }), async (req, res) => {
    const { inicio, termino } = req.input.body;
    await answer(res, "SELECT sigat_api.medir_distancia($1,$2,$3,$4) AS data", [...inicio, ...termino], (metros) => ({ metros }));
  });

  return router;
}

module.exports = { geospatialRoutes };
