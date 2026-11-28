const { HttpError } = require("../middleware/http");

async function findScope() {
  throw new HttpError(501, "NOT_IMPLEMENTED", "Consulta de alcance municipal pendiente del esquema SQL");
}

module.exports = { findScope };
