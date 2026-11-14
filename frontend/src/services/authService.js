import { ROLES } from "../config/permissions.js";

const SESSION_KEY = "sigat.demo.session.v1";
const accounts = [
  { id: "demo-admin", name: "Ana Administradora", email: "admin@sigat.example", password: "DemoAdmin2026!", role: ROLES.ADMIN, comunaId: null, comunaNombre: null },
  { id: "demo-funcionario", name: "Felipe Municipal", email: "funcionario@sigat.example", password: "DemoFuncionario2026!", role: ROLES.FUNCIONARIO, comunaId: "06301", comunaNombre: "San Fernando" },
  { id: "demo-consultor", name: "Camila Consultora", email: "consultor@sigat.example", password: "DemoConsultor2026!", role: ROLES.CONSULTOR, comunaId: null, comunaNombre: null },
];
const publicUser = ({ id, name, email, role, comunaId, comunaNombre }) => ({ id, name, email, role, comunaId, comunaNombre });
export const DEMO_CREDENTIALS = accounts.map(({ email, password, role }) => ({ email, password, role }));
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
    const account = accounts.find((item) => item.id === readSession());
    if (!account) { saveSession(null); return null; }
    return publicUser(account);
  },
  async login({ email, password }) {
    const account = accounts.find((item) => item.email === email.trim().toLowerCase() && item.password === password);
    if (!account) throw new Error("Correo o contraseña de demostración incorrectos.");
    saveSession(account.id);
    return publicUser(account);
  },
  async logout() { saveSession(null); },
};
