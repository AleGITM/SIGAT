import { api } from "./api.js";

// Usa la vigencia calculada por el servidor y descuenta toda la latencia de la consulta.
function timedSession(user, expiresAt, serverTime, startedAt) {
  if (!Number.isFinite(expiresAt) || !Number.isFinite(serverTime)) {
    throw new Error("No se pudo comprobar la vigencia de la sesión.");
  }
  return { user, deadline: startedAt + Math.max(0, expiresAt - serverTime) };
}

export const authService = {
  async getSession(signal) {
    const startedAt = Date.now();
    try {
      const { expiresAt, serverTime, ...user } = await api("/auth/session", { signal });
      return timedSession(user, expiresAt, serverTime, startedAt);
    }
    catch (error) { if (error.status === 401) return null; throw error; }
  },
  async login({ email, password }) {
    const startedAt = Date.now();
    const session = await api("/auth/login", { method: "POST", headers: { "X-SIGAT-Session": "cookie" }, body: { email: email.trim(), password } });
    return timedSession(session.user, session.expiresAt, session.serverTime, startedAt);
  },
  async changePassword({ actual, nueva }) {
    const startedAt = Date.now();
    const session = await api("/auth/clave", { method: "POST", headers: { "X-SIGAT-Session": "cookie" }, body: { actual, nueva } });
    return timedSession(session.user, session.expiresAt, session.serverTime, startedAt);
  },
  async logout() {
    try { await api("/auth/logout", { method: "POST" }); }
    catch (error) { if (error.status !== 401) throw error; }
  },
};
