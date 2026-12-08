import { api } from "./api.js";

export const authService = {
  async getSession(signal) {
    try { return await api("/auth/session", { signal }); }
    catch (error) { if (error.status === 401) return null; throw error; }
  },
  async login({ email, password }) {
    const session = await api("/auth/login", { method: "POST", headers: { "X-SIGAT-Session": "cookie" }, body: { email: email.trim(), password } });
    return session.user;
  },
  async logout() {
    try { await api("/auth/logout", { method: "POST" }); }
    catch (error) { if (error.status !== 401) throw error; }
  },
};
