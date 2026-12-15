const { HttpError } = require("../middleware/http");
const { checkDatabase } = require("../repositories/health.repository");

function health(req, res) {
  res.json({
    status: "OK",
    message: "API de SIGAT funcionando correctamente"
  });
}

function databaseHealth(pool) {
  return async (req, res) => {
    try {
      await checkDatabase(pool);
    } catch (error) {
      console.error("Error al consultar PostgreSQL:", {
        code: error.code,
        message: error.message,
        detail: error.detail
      });

      throw new HttpError(
        503,
        "DATABASE_UNAVAILABLE",
        "Conexión a PostgreSQL no disponible"
      );
    }

    res.json({
      status: "OK",
      message: "Conexión a PostgreSQL disponible"
    });
  };
}

module.exports = { health, databaseHealth };