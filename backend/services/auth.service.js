const jwt = require("jsonwebtoken");
const { HttpError } = require("../middleware/http");
const { isCut, ROLES } = require("../config/permissions");

const issuer = "sigat-api";
const audience = "sigat";
const invalidCredentials = () => new HttpError(401, "INVALID_CREDENTIALS", "Credenciales inválidas");
const validPassword = (password) => typeof password === "string" && password.length > 0 && Buffer.byteLength(password) <= 72;
const activeUser = (user) => user?.estado === "Activa" && Object.values(ROLES).includes(user.role)
  && (user.role !== ROLES.FUNCIONARIO || isCut(user.comunaId));
const publicUser = ({ id, name, email, role, comunaId, comunaNombre }) => ({
  id, name, email, role, comunaId: comunaId ?? null, comunaNombre: comunaNombre ?? null,
});

async function hashPassword(password) {
  if (!validPassword(password)) throw new HttpError(400, "INVALID_PASSWORD", "La contraseña debe ocupar entre 1 y 72 bytes");
  return require("bcrypt").hash(password, 12);
}

async function verifyPassword(password, hash) {
  return validPassword(password) && typeof hash === "string" && require("bcrypt").compare(password, hash);
}

// Hash de relleno para mantener el coste de bcrypt también con cuentas inexistentes.
const bcryptHash = /^\$2[ab]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;
const dummyHash = "$2b$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

function createAuthService({ users, config }) {
  return {
    async login({ email, password }) {
      const user = await users.findByEmail(email.trim().toLowerCase());
      const hash = user?.passwordHash;
      const hasHash = typeof hash === "string" && bcryptHash.test(hash);
      const matches = await verifyPassword(password, hasHash ? hash : dummyHash);
      if (!activeUser(user) || !hasHash || !matches) throw invalidCredentials();
      const token = jwt.sign({}, config.jwtSecret, {
        algorithm: "HS256", issuer, audience, subject: String(user.id), expiresIn: config.jwtTtl,
      });
      return { token, tokenType: "Bearer", expiresIn: config.jwtTtl, user: publicUser(user) };
    },
    verifyToken(token) {
      try {
        const claims = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"], issuer, audience });
        if (typeof claims.sub !== "string" || !claims.sub || typeof claims.exp !== "number") throw invalidCredentials();
        return claims.sub;
      } catch {
        throw new HttpError(401, "INVALID_TOKEN", "Token inválido o expirado");
      }
    },
    async getIdentity(id) {
      const user = await users.findById(id);
      if (!activeUser(user) || String(user.id) !== id) throw invalidCredentials();
      return publicUser(user);
    },
  };
}

module.exports = { createAuthService, hashPassword, verifyPassword, validPassword };
