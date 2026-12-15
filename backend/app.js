const express = require("express");
const cors = require("cors");
const { accountRequestsRoutes } = require("./routes/account-requests.routes");
const { businessRoutes } = require("./routes/business.routes");
const { geospatialRoutes } = require("./routes/geospatial.routes");
const { districtsRoutes } = require("./routes/districts.routes");
const { municipalitiesRoutes } = require("./routes/municipalities.routes");
const { createAuthService } = require("./services/auth.service");
const { createUsersRepository } = require("./repositories/users.repository");
const { createInvestmentsRepository } = require("./repositories/investments.repository");
const { investmentsRoutes } = require("./routes/investments.routes");
const { polygonsRoutes } = require("./routes/polygons.routes");
const { createPolygonsRepository } = require("./repositories/polygons.repository");
const healthRoutes = require("./routes/health.routes");
const { HttpError, notFound, handleError } = require("./middleware/http");

function createApp({ config, pool, authPool, geoPool = pool, geoCancellationPool, users = createUsersRepository(pool, authPool) }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({
    credentials: true,
    origin(origin, done) {
      if (!origin || config.origins.includes(origin)) return done(null, Boolean(origin));
      return done(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen CORS no permitido"));
    },
  }));
  // CORS omite las solicitudes sin Origin. Las escrituras con sesión web sí lo necesitan.
  if (config.requireCookieOrigin) {
    app.use("/api", (req, res, next) => {
      const usesCookie = req.get("X-SIGAT-Session") === "cookie" || /(?:^|;\s*)sigat_session=/.test(req.get("Cookie") ?? "");
      if (usesCookie && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.get("Origin")) {
        return next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Se requiere el origen de la aplicación"));
      }
      next();
    });
  }
  app.use(express.json({ limit: "256kb" }));
  app.use("/api", healthRoutes(pool));
  app.use("/api/municipalidades", municipalitiesRoutes(pool));
  app.use("/api/zonas/distritos", districtsRoutes(pool));
  const auth = createAuthService({ config, users });
  app.use("/api", geospatialRoutes(geoPool, geoCancellationPool, auth));
  if (typeof pool?.query === "function") app.use("/api", investmentsRoutes(auth, createInvestmentsRepository(pool)));
  if (typeof pool?.query === "function") app.use("/api", polygonsRoutes(auth, createPolygonsRepository(pool)));
  app.use("/api", accountRequestsRoutes(auth, users));
  app.use("/api", businessRoutes({ auth }));
  app.use(notFound);
  app.use(handleError);
  return app;
}

module.exports = { createApp };
