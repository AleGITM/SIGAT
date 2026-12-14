const express = require("express");
const { authenticate } = require("../middleware/auth");
const { HttpError, send } = require("../middleware/http");
const { periodParams, portfolioRevisionSql, spatialPeriodSql, spatialPeriodReport } = require("../services/periods");
const { spatialFilters, spatialPeriodQuery } = require("../validators/contracts");
const { optional, required, validate } = require("../validators/request");
const { point, polygonsOf, polygonShape } = require("../validators/polygons");

const numberIn = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const latitude = numberIn(-90, 90);
const longitude = numberIn(-180, 180);
const decimal = (check) => (value) => typeof value === "string" && value.length <= 64
  && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && check(Number(value));
const maxVertices = 5000;
const maxConcurrent = 2;
const statementTimeoutMs = 2000;
const officialReference = (value) => value && typeof value === "object" && Object.keys(value).length === 1
  && ((typeof value.comuna === "string" && /^06\d{3}$/.test(value.comuna))
    || (typeof value.distrito === "string" && /^6\d{5}$/.test(value.distrito)));
const surface = (value) => officialReference(value) || polygonShape(value);
const selectionBody = {
  geometry: optional(surface),
  geometries: optional((value) => Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every(surface)),
};

function selectionParam({ geometry, geometries }) {
  if (Boolean(geometry) === Boolean(geometries)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Envía una geometría o una lista de superficies");
  }
  const selection = geometries ?? [geometry];
  const vertices = selection.filter((item) => !officialReference(item)).flatMap(polygonsOf).flat().reduce((count, ring) => count + ring.length, 0);
  if (vertices > maxVertices) {
    throw new HttpError(422, "INVALID_GEOMETRY", "La selección admite hasta 5.000 vértices en total");
  }
  return JSON.stringify(selection);
}

const filterParams = ({ comuna, area, anio, zona, tipo }) =>
  [comuna ?? null, area ?? null, anio ?? null, zona === "sin-zona" ? 0 : zona ?? null, tipo ?? null];

function geospatialRoutes(pool, cancellationPool, auth) {
  const router = express.Router();
  const identify = authenticate(auth);
  // Las referencias oficiales se resuelven en PostGIS. Una sola geometría
  // aportada por el cliente hace privada toda la selección, incluido el detalle.
  function authorizeSurfaces(req, res, next) {
    const { geometry, geometries } = req.input.body;
    if ([geometry, ...(geometries ?? [])].every((item) => item === undefined || officialReference(item))) {
      return next();
    }
    res.set("Cache-Control", "no-store");
    return identify(req, res, next);
  }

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

  router.post("/territorio/superficie", validate({ body: selectionBody }), authorizeSurfaces, async (req, res) => {
    await answer(res, "SELECT sigat_api.medir_superficie($1::jsonb) AS data", [selectionParam(req.input.body)]);
  });

  function analyze(comparison) {
    return async (req, res) => {
      const filters = req.input.query;
      const params = periodParams(filters);
      const selection = selectionParam(req.input.body);
      const timeout = comparison ? 12000 : statementTimeoutMs;
      const complete = filters.detalle === "completo";
      const byDate = filters.periodicidad && filters.periodicidad !== "anual";
      const layerCount = filters.capas === "areas" ? req.input.body.geometries?.length ?? 1 : 0;
      if (complete || byDate || filters.provincia || filters.subarea || layerCount) {
        // El mapa permite consultar todos los años en una selección anual.
        if (!byDate && !filters.anio) params[0] = null;
        return answer(res, spatialPeriodSql, [...params, selection, comparison, layerCount > 0],
          (data) => spatialPeriodReport(data, complete, layerCount), complete ? 12000 : timeout);
      }
      const operation = comparison ? "comparar_poligonos" : "analizar_inversiones_espaciales";
      await answer(res, `SELECT sigat_api.${operation}($1,$2,$3,$4,$5,$6)
        || jsonb_build_object('revisionCartera', ${portfolioRevisionSql}) AS data`,
        [selection, ...filterParams({ ...filters, anio: filters.anio === "todos" ? null : filters.anio })], undefined, timeout);
    };
  }
  const spatialQuery = validate({ query: spatialPeriodQuery, body: selectionBody });
  router.post("/dashboard/analisis-territorial", validate({
    query: { ...spatialPeriodQuery, detalle: optional((value) => value === "completo"),
      capas: optional((value) => value === "areas") }, body: selectionBody,
  }), authorizeSurfaces, analyze(false));
  router.post("/dashboard/comparacion-territorial", spatialQuery, authorizeSurfaces, analyze(true));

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
