const { HttpError } = require("../middleware/http");

async function unavailable() {
  throw new HttpError(501, "NOT_IMPLEMENTED", "Persistencia de usuarios pendiente del esquema SQL");
}

module.exports = { findByEmail: unavailable, findById: unavailable };
