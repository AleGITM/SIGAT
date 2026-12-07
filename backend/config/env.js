const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });

function loadConfig(env = process.env) {
  const required = (name) => {
    if (!env[name]?.trim()) throw new Error(`${name} es obligatoria`);
    return env[name];
  };
  const integer = (name, fallback, min, max) => {
    const input = env[name] ?? String(fallback);
    const value = Number(input);
    if (!/^\d+$/.test(input) || value < min || value > max) {
      throw new Error(`${name} debe ser un entero entre ${min} y ${max}`);
    }
    return value;
  };
  const origins = (env.CORS_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  for (const origin of origins) {
    let url;
    try { url = new URL(origin); } catch { /* El origen se valida abajo. */ }
    if (!url || !["https:", "http:"].includes(url.protocol) || url.origin !== origin) {
      throw new Error("CORS_ORIGINS debe contener orígenes HTTP(S) exactos, separados por comas");
    }
  }
  const jwtSecret = required("JWT_SECRET");
  if (Buffer.byteLength(jwtSecret) < 32) throw new Error("JWT_SECRET debe tener al menos 32 bytes");
  return {
    port: integer("PORT", 3000, 1, 65535),
    host: env.HOST || "127.0.0.1",
    origins,
    jwtSecret,
    secureCookies: env.SIGAT_SECURE_COOKIES === "true" || env.NODE_ENV === "production",
    identity: env.DB_AUTH_USER && env.DB_AUTH_PASSWORD ? { user: env.DB_AUTH_USER, password: env.DB_AUTH_PASSWORD } : null,
    jwtTtl: integer("JWT_TTL_SECONDS", 3600, 60, 86400),
    database: {
      host: required("DB_HOST"),
      port: integer("DB_PORT", 5432, 1, 65535),
      database: required("DB_NAME"),
      user: required("DB_USER"),
      password: required("DB_PASSWORD"),
      connectionTimeoutMillis: integer("DB_CONNECT_TIMEOUT_MS", 3000, 100, 30000),
      query_timeout: integer("DB_QUERY_TIMEOUT_MS", 5000, 100, 60000),
    },
  };
}

module.exports = { loadConfig };
