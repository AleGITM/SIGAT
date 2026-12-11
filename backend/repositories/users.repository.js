const { HttpError } = require("../middleware/http");
const { mapError } = require("./investments.repository");

async function unavailable() {
  throw new HttpError(503, "AUTH_UNAVAILABLE", "El servicio de identidad no está disponible");
}

function createUsersRepository(pool, authPool) {
  if (!pool || !authPool) return {
    findByEmail: unavailable, findById: unavailable,
    requestAccount: unavailable, pendingAccounts: unavailable, resolveAccount: unavailable,
  };
  const query = async (client, sql, values) => {
    try { return (await client.query(sql, values)).rows[0]; }
    catch (error) { throw mapError(error); }
  };
  return {
    requestAccount: (name, email, hash) => query(pool, "SELECT sigat_api.solicitar_cuenta($1,$2,$3)", [name,email,hash]),
    pendingAccounts: async (session) => (await query(pool, "SELECT coalesce(jsonb_agg(s ORDER BY s.\"creadaEn\",s.id),'[]') AS data FROM sigat_api.listar_solicitudes_cuenta($1) s", [session])).data,
    resolveAccount: (session, id, approved, role, commune) => query(pool,
      "SELECT sigat_api.resolver_solicitud_cuenta($1,$2,$3,$4,$5)", [session,id,approved,role,commune]).catch((error) => {
      if (error.code === "REQUEST_CONFLICT") throw new HttpError(409, "ACCOUNT_REQUEST_RESOLVED", "La solicitud de cuenta ya fue resuelta");
      if (error.code === "DUPLICATE_REQUEST") throw new HttpError(409, "ACCOUNT_EMAIL_EXISTS", "Ya existe una cuenta con ese correo");
      throw error;
    }),
    findByEmail: (email) => query(authPool, "SELECT * FROM sigat_api.identidad_login($1)", [email]),
    createSession: (id, revision, ttl) => query(authPool, "SELECT * FROM sigat_api.crear_sesion($1,$2,$3)", [id, revision, ttl]),
    findById: (id, session) => query(pool, "SELECT * FROM sigat_api.identidad_sesion($1,$2)", [session, id]),
    revokeSession: (id, session) => query(pool, "SELECT sigat_api.revocar_sesion($1,$2)", [session,id]),
  };
}

module.exports = { createUsersRepository };
