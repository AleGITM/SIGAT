import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, MapPin, ArrowRight, Info } from "lucide-react";
import { useAuth } from "../context/useAuth";
import { DEMO_CREDENTIALS } from "../services/authService";
import { ROLE_LABELS } from "../config/permissions";
import "./Login.css";

function safeDestination(value) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/";
  const allowed = ["/", "/mapa", "/recursos", "/zonas", "/zonas-preview.html", "/reportes", "/gestion/recursos", "/gestion/proyectos", "/gestion/zonas", "/gestion/categorias", "/gestion/usuarios"];
  return allowed.includes(value.split(/[?#]/)[0]) ? value : "/";
}
export default function Login() {
  const { user, loading, login, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const destination = safeDestination(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function go(path) {
    if (path.split(/[?#]/)[0] === "/zonas-preview.html") window.location.assign(path);
    else navigate(path, { replace: true });
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setError("Ingresa un correo válido y tu contraseña de demostración.");
      return;
    }
    setBusy(true);
    try { await login({ email, password }); go(destination); }
    catch (failure) { setError(failure.message || "No se pudo iniciar sesión. Intenta nuevamente."); }
    finally { setBusy(false); }
  }
  async function guest() {
    setBusy(true);
    try { await logout(); go("/"); }
    catch { setError("No se pudo continuar como invitado. Intenta nuevamente."); }
    finally { setBusy(false); }
  }
  if (loading) return <main className="login-page"><p role="status">Comprobando sesión…</p></main>;
  if (user && !busy) {
    // El enlace de documento conserva la entrada independiente de Zonas.
    if (destination.split(/[?#]/)[0] === "/zonas-preview.html") return <main className="login-page"><div className="login-card"><h1>Sesión iniciada</h1><a href={destination}>Continuar a Zonas Territoriales</a></div></main>;
    return <Navigate to={destination} replace />;
  }
  return <main className="login-page"><div className="login-shell"><section className="login-intro"><Link className="login-brand" to="/">SIGAT</Link><span className="login-kicker">GESTIÓN Y ANÁLISIS TERRITORIAL</span><div className="login-symbol"><MapPin size={42} aria-hidden="true" /></div><h1>Una mirada territorial.<br />Mejores decisiones.</h1><p>Explora la distribución de recursos y proyectos municipales de la Región de O’Higgins.</p><div className="login-region"><strong>33 comunas</strong><span>Un territorio conectado por la información</span></div><Link to="/">Explorar información pública <ArrowRight size={16} aria-hidden="true" /></Link></section><section className="login-card" aria-labelledby="login-title"><p className="login-kicker">BIENVENIDO A SIGAT</p><h2 id="login-title">Iniciar sesión</h2><p className="login-description">Ingresa con una cuenta de demostración para explorar los permisos de tu perfil.</p><div className="login-notice"><Info size={18} aria-hidden="true" /><span>Autenticación simulada. Usa únicamente las credenciales ficticias indicadas abajo; no ingreses contraseñas reales.</span></div><form onSubmit={submit} noValidate aria-busy={busy}><label htmlFor="login-email">Correo electrónico</label><input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="nombre@sigat.example" required disabled={busy} aria-describedby={error ? "login-error" : undefined} /><label htmlFor="login-password">Contraseña</label><div className="login-password"><input id="login-password" type={visible ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required disabled={busy} aria-describedby={error ? "login-error" : undefined} /><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={visible}>{visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button></div>{error && <p id="login-error" className="login-error" role="alert">{error}</p>}<button className="login-submit" type="submit" disabled={busy}>{busy ? "Procesando…" : "Iniciar sesión"}<ArrowRight size={17} aria-hidden="true" /></button><button className="login-guest" type="button" onClick={guest} disabled={busy}>Continuar como invitado</button></form><p className="login-guest-note">El acceso público no crea una cuenta ni una sesión autenticada.</p><details className="login-accounts"><summary>Credenciales ficticias de prueba</summary>{DEMO_CREDENTIALS.map((account) => <div key={account.email}><strong>{ROLE_LABELS[account.role]}</strong><span>{account.email}</span><code>{account.password}</code></div>)}<p>El rol pertenece a cada cuenta; no se selecciona en el formulario. El funcionario está asignado a San Fernando.</p></details></section></div></main>;
}
