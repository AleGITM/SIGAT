import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, MapPin, ArrowRight } from "lucide-react";
import { useAuth } from "../context/useAuth";
import "./Login.css";

function safeDestination(value) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/";
  const allowed = ["/", "/mapa", "/recursos", "/areas-inversion", "/zonas", "/zonas-preview.html", "/reportes", "/gestion/recursos", "/gestion/proyectos", "/gestion/zonas", "/gestion/categorias", "/gestion/usuarios", "/gestion/solicitudes", "/gestion/historial"];
  return allowed.includes(value.split(/[?#]/)[0]) ? value.replace(/^\/zonas-preview\.html(?=[?#]|$)/, "/zonas") : "/";
}
export default function Login() {
  const { user, loading, sessionEnded, login, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const destination = safeDestination(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function go(path) {
    navigate(path, { replace: true });
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setError("Ingresa un correo válido y tu contraseña.");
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
    return <Navigate to={destination} replace />;
  }
  return <main className="login-page"><div className="login-shell"><section className="login-intro"><Link className="login-brand" to="/">SIGAT</Link><span className="login-kicker">GESTIÓN Y ANÁLISIS TERRITORIAL</span><div className="login-symbol"><MapPin size={42} aria-hidden="true" /></div><h1>SIGAT</h1><p>Explora la distribución de recursos y proyectos municipales de la Región de O’Higgins.</p><div className="login-region"><strong>33 comunas</strong><span>Región de O’Higgins</span></div><Link to="/">Explorar información pública <ArrowRight size={16} aria-hidden="true" /></Link></section><section className="login-card" aria-labelledby="login-title"><h2 id="login-title">Iniciar sesión</h2><p className="login-description">Ingresa con tu cuenta de SIGAT.</p>{sessionEnded && <p role="status">La sesión terminó. Vuelve a iniciar sesión para continuar.</p>}<form onSubmit={submit} noValidate aria-busy={busy}><label htmlFor="login-email">Correo electrónico</label><input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="nombre@municipalidad.cl" required disabled={busy} aria-describedby={error ? "login-error" : undefined} /><label htmlFor="login-password">Contraseña</label><div className="login-password"><input id="login-password" type={visible ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required disabled={busy} aria-describedby={error ? "login-error" : undefined} /><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={visible}>{visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button></div>{error && <p id="login-error" className="login-error" role="alert">{error}</p>}<button className="login-submit" type="submit" disabled={busy}>{busy ? "Procesando…" : "Iniciar sesión"}<ArrowRight size={17} aria-hidden="true" /></button><button className="login-guest" type="button" onClick={guest} disabled={busy}>Continuar como invitado</button></form></section></div></main>;
}
