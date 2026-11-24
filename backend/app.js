const express = require("express");
const cors = require("cors");
const healthRoutes = require("./routes/health.routes");
const { HttpError, notFound, handleError } = require("./middleware/http");

function createApp({ config, pool, api }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({
    origin(origin, done) {
      if (!origin || config.origins.includes(origin)) return done(null, Boolean(origin));
      return done(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origen CORS no permitido"));
    },
  }));
  app.use(express.json({ limit: "256kb" }));
  app.use("/api", healthRoutes(pool));
  if (api) app.use("/api", api);
  app.use(notFound);
  app.use(handleError);
  return app;
}

module.exports = { createApp };
