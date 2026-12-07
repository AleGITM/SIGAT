const { HttpError } = require("../middleware/http");
const { mapError } = require("./investments.repository");

async function unavailable() {
  throw new HttpError(503, "AUTH_UNAVAILABLE", "El servicio de identidad no está disponible");
}

function createUsersRepository(pool, authPool) {
  if (!pool || !authPool) return { findByEmail: unavailable, findById: unavailable };
  const query = async (client, sql, values) => {
    try { return (await client.query(sql, values)).rows[0]; }
    catch (error) { throw mapError(error); }
  };
  return {
    findByEmail: (email) => query(authPool, "SELECT * FROM sigat_api.identidad_login($1)", [email]),
    createSession: (id, revision, ttl) => query(authPool, "SELECT * FROM sigat_api.crear_sesion($1,$2,$3)", [id, revision, ttl]),
    findById: (id, session) => query(pool, "SELECT * FROM sigat_api.identidad_sesion($1,$2)", [session, id]),
    revokeSession: (id, session) => query(pool, "SELECT sigat_api.revocar_sesion($1,$2)", [session,id]),
  };
}

module.exports = { createUsersRepository };
