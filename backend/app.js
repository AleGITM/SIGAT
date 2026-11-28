const express = require("express");
const cors = require("cors");
const { businessRoutes } = require("./routes/business.routes");
const { municipalitiesRoutes } = require("./routes/municipalities.routes");
const { createAuthService } = require("./services/auth.service");
const defaultUsers = require("./repositories/users.repository");
const defaultRecords = require("./repositories/records.repository");
const healthRoutes = require("./routes/health.routes");
const { HttpError, notFound, handleError } = require("./middleware/http");

function createApp({ config, pool, users = defaultUsers, records = defaultRecords }) {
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
  app.use("/api/municipalidades", municipalitiesRoutes(pool));
  const auth = createAuthService({ config, users });
  app.use("/api", businessRoutes({ auth, records }));
  app.use(notFound);
  app.use(handleError);
  return app;
}

module.exports = { createApp };
