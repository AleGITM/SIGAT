const express = require("express");
const { authenticate } = require("../middleware/auth");
const { HttpError, send } = require("../middleware/http");
const { optional, required, text, integer, numeric, validate } = require("../validators/request");
const { polygonsOf, polygonShape } = require("../validators/polygons");

const uuid = (value) => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const geometry = (value) => value?.type === "Polygon" && polygonShape(value)
  && polygonsOf(value).flat().reduce((total, ring) => total + ring.length, 0) <= 5000;
const editFields = {
  nombre: optional(text(100)),
  descripcion: optional((value) => value === null || typeof value === "string" && value.length <= 1000),
  geometry: optional(geometry),
  color: optional((value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)),
  transparencia: optional(integer(0, 100)),
};
const createFields = {
  ...editFields,
  id: required(uuid), nombre: required(editFields.nombre.check), geometry: required(geometry),
  color: required(editFields.color.check), transparencia: required(editFields.transparencia.check),
};
const params = { id: required(uuid) };
const version = integer(1, 2147483647);
const ids = (value) => typeof value === "string" && value.length <= 739
  && value.split(",").length <= 20 && value.split(",").every(uuid);

function polygonsRoutes(auth, repo) {
  const router = express.Router();
  router.use("/poligonos-personalizados", authenticate(auth), (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/poligonos-personalizados", validate({ query: { ids: optional(ids) } }), async (req, res) => {
    send(res, await repo.list(req.sessionId, req.input.query.ids?.split(",") ?? null));
  });
  router.get("/poligonos-personalizados/:id", validate({ params }), async (req, res) => {
    const [record] = await repo.list(req.sessionId, [req.input.params.id]);
    if (!record) throw new HttpError(404, "NOT_FOUND", "El polígono no está disponible");
    send(res, record);
  });
  router.post("/poligonos-personalizados", validate({ body: createFields }), async (req, res) => {
    const { id, ...polygon } = req.input.body;
    send(res, await repo.save(req.sessionId, id, null, polygon), 201);
  });
  router.patch("/poligonos-personalizados/:id", validate({ params, body: {
    ...editFields, version: required(version),
  } }), async (req, res) => {
    const { version: expected, ...polygon } = req.input.body;
    if (!Object.keys(polygon).length) throw new HttpError(400, "VALIDATION_ERROR", "Indica un cambio para guardar");
    send(res, await repo.save(req.sessionId, req.input.params.id, expected, polygon));
  });
  router.delete("/poligonos-personalizados/:id", validate({ params, query: { version: required(numeric(version)) } }), async (req, res) => {
    await repo.remove(req.sessionId, req.input.params.id, Number(req.input.query.version));
    send(res, null);
  });
  return router;
}

module.exports = { polygonsRoutes };
