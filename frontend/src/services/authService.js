import { demoAccounts } from "../data/demoAccounts.js";

const SESSION_KEY = "sigat.demo.session.v1";
const publicUser = ({ id, name, email, role, comunaId, comunaNombre }) => ({ id, name, email, role, comunaId, comunaNombre });
export const DEMO_CREDENTIALS = demoAccounts.map(({ email, password, role }) => ({ email, password, role }));
function storage() {
  try { return globalThis.sessionStorage; } catch { return null; }
}
function readSession() {
  try { return storage()?.getItem(SESSION_KEY); } catch { return null; }
}
function saveSession(id) {
  try {
    if (id) storage()?.setItem(SESSION_KEY, id);
    else storage()?.removeItem(SESSION_KEY);
  } catch { /* Sin almacenamiento, la sesión solo dura en memoria hasta cambiar de documento. */ }
}

// Adaptador DEMO, sin tokens ni seguridad real. Sustituir estas operaciones por
// Axios hacia Express (sesión/cookie segura) conservando el contrato de usuario.
// El servidor deberá derivar rol/comuna y autorizar cada petición; nunca confiar en el cliente.
export const authService = {
  async getSession() {
    const account = demoAccounts.find((item) => item.id === readSession());
    if (!account) { saveSession(null); return null; }
    return publicUser(account);
  },
  async login({ email, password }) {
    const account = demoAccounts.find((item) => item.email === email.trim().toLowerCase() && item.password === password);
    if (!account) throw new Error("Correo o contraseña de demostración incorrectos.");
    saveSession(account.id);
    return publicUser(account);
  },
  async logout() { saveSession(null); },
};
