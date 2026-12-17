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

const temporaryAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
function temporaryPassword() {
  const { randomInt } = require("node:crypto");
  const group = () => Array.from({ length: 4 }, () => temporaryAlphabet[randomInt(temporaryAlphabet.length)]).join("");
  return [group(), group(), group()].join("-");
}

async function verifyPassword(password, hash) {
  return validPassword(password) && typeof hash === "string" && require("bcrypt").compare(password, hash);
}

// Hash de relleno para mantener el coste de bcrypt también con cuentas inexistentes.
const bcryptHash = /^\$2[ab]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;
const dummyHash = "$2b$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

function createAuthService({ users, config }) {
  return {
    secureCookies: config.secureCookies,
    async login({ email, password }) {
      const user = await users.findByEmail(email.trim().toLowerCase());
      const hash = user?.passwordHash;
      const hasHash = typeof hash === "string" && bcryptHash.test(hash);
      const matches = await verifyPassword(password, hasHash ? hash : dummyHash);
      if (!activeUser(user) || !hasHash || !matches) throw invalidCredentials();
      const session = users.createSession
        ? await users.createSession(user.id,user.revisionCredencial,config.jwtTtl) : null;
      const token = jwt.sign(session ? { iat:Number(session.iat),exp:Number(session.exp) } : {}, config.jwtSecret, {
        algorithm: "HS256", issuer, audience, subject: String(user.id),
        ...(session ? { jwtid:session.jti } : { expiresIn:config.jwtTtl }),
      });
      const mustChange = users.mustChangePassword ? Boolean(await users.mustChangePassword(user.id)) : false;
      return { token, tokenType: "Bearer", expiresIn: config.jwtTtl, expiresAt: jwt.decode(token).exp * 1000,
        user: { ...publicUser(user), debeCambiarClave: mustChange } };
    },
    verifyToken(token) {
      try {
        const claims = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"], issuer, audience });
        if (typeof claims.sub !== "string" || !claims.sub || typeof claims.exp !== "number") throw invalidCredentials();
        if (users.createSession && !/^[0-9a-f-]{36}$/i.test(claims.jti ?? "")) throw invalidCredentials();
        return claims;
      } catch {
        throw new HttpError(401, "INVALID_TOKEN", "Token inválido o expirado");
      }
    },
    async getIdentity({ sub, jti }) {
      const user = await users.findById(sub,jti);
      if (!activeUser(user) || String(user.id) !== sub) throw invalidCredentials();
      return publicUser(user);
    },
    async logout(id, session) { await users.revokeSession?.(id,session); },
    async mustChangePassword(id) { return users.mustChangePassword ? Boolean(await users.mustChangePassword(id)) : false; },
    async changePassword(identity, session, { actual, nueva }) {
      const user = await users.findByEmail(identity.email);
      const hash = user?.passwordHash;
      const hasHash = typeof hash === "string" && bcryptHash.test(hash);
      const matches = await verifyPassword(actual, hasHash ? hash : dummyHash);
      if (!activeUser(user) || String(user.id) !== String(identity.id) || !hasHash || !matches) {
        throw new HttpError(400, "INVALID_CURRENT_PASSWORD", "La contraseña actual no es correcta");
      }
      if (actual === nueva) throw new HttpError(400, "SAME_PASSWORD", "La nueva contraseña debe ser distinta de la actual");
      await users.changePassword(session, identity.id, await hashPassword(nueva));
      return this.login({ email: identity.email, password: nueva });
    },
  };
}

module.exports = { createAuthService, hashPassword, verifyPassword, validPassword, temporaryPassword };
