import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, MapPin, ArrowRight, Check } from "lucide-react";
import logoSigat from "../assets/logo-sigat-claro.webp";
import photos from "../data/inicio.json";
import AccountRequestForm from "../components/AccountRequestForm";
import LocalDevelopmentAccounts from "../components/LocalDevelopmentAccounts";
import { useAuth } from "../context/useAuth";
import useReducedMotion from "../hooks/useReducedMotion";
import { elegirVisita } from "../services/visitante";
import "./Login.css";

function safeDestination(value) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/";
  const allowed = ["/", "/dashboard", "/mapa", "/recursos", "/areas-inversion", "/zonas", "/zonas-preview.html", "/reportes", "/gestion/recursos", "/gestion/proyectos", "/gestion/zonas", "/gestion/categorias", "/gestion/usuarios", "/gestion/solicitudes", "/gestion/historial"];
  return allowed.includes(value.split(/[?#]/)[0]) ? value.replace(/^\/zonas-preview\.html(?=[?#]|$)/, "/zonas") : "/";
}
const highlights = ["Inversión municipal de las 33 comunas", "Mapas, distritos y zonas de análisis", "Indicadores y reportes en PDF o CSV"];

export default function Login() {
  const { user, loading, sessionEnded, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const destination = safeDestination(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const reduced = useReducedMotion();
  const [slide, setSlide] = useState({ current: 0, previous: null });
  const photo = photos[slide.current];
  useEffect(() => {
    if (reduced) return;
    const next = (slide.current + 1) % photos.length;
    new Image().src = photos[next].src;
    const timer = setTimeout(() => setSlide({ current: next, previous: slide.current }), 7000);
    return () => clearTimeout(timer);
  }, [reduced, slide]);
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
  if (loading) return <main className="login-page"><p role="status">Comprobando sesión…</p></main>;
  if (user && !busy) {
    return <Navigate to={destination} replace />;
  }
  return <main className="login-page">
    <aside className="login-showcase">
      {[slide.previous, slide.current].map((index) => index !== null && <div key={photos[index].src} aria-hidden="true"
        className={`login-backdrop${index === slide.current && slide.previous !== null ? " login-backdrop-in" : ""}`}
        style={{ backgroundImage: `url(${photos[index].src})`, backgroundPosition: `50% ${photos[index].position}%` }} />)}
      <img className="login-logo" src={logoSigat} width="420" height="191" alt="SIGAT — Sistema de Gestión y Análisis Territorial" />
      <div className="login-showcase-text">
        <h2>Gestión y análisis territorial de la Región de O’Higgins</h2>
        <ul>{highlights.map((item) => <li key={item}><Check size={17} aria-hidden="true" />{item}</li>)}</ul>
      </div>
      <p className="login-photo"><MapPin size={14} aria-hidden="true" />{photo.place} · {photo.author} · {photo.license}</p>
    </aside>
    <nav className="login-info" aria-label="Información del sitio">
      <Link to="/acerca-de">Acerca de</Link>
      <Link to="/acerca-de#nosotros">Nosotros</Link>
      <Link to="/acerca-de#contacto">Contáctanos</Link>
    </nav>
    <div className="login-shell">
      <header className="login-brand">
        <MapPin size={25} aria-hidden="true" />
        <div><strong>SIGAT</strong><span>Gestión y análisis territorial</span></div>
      </header>
      <section className="login-card" aria-labelledby="login-title">
        {requesting ? <AccountRequestForm onBack={() => setRequesting(false)} /> : <>
          <h1 id="login-title">Iniciar sesión</h1>
          {sessionEnded && <p role="status">La sesión terminó. Vuelve a iniciar sesión para continuar.</p>}
          <form onSubmit={submit} noValidate aria-busy={busy}>
            <label htmlFor="login-email">Correo electrónico</label>
            <input id="login-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)}
              autoComplete="username" required disabled={busy} aria-describedby={error ? "login-error" : undefined} />
            <label htmlFor="login-password">Contraseña</label>
            <div className="login-password">
              <input id="login-password" type={visible ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password" required disabled={busy} aria-describedby={error ? "login-error" : undefined} />
              <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-pressed={visible}>{visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button>
            </div>
            {error && <p id="login-error" className="login-error" role="alert">{error}</p>}
            <button className="login-submit" type="submit" disabled={busy}>{busy ? "Procesando…" : "Iniciar sesión"}<ArrowRight size={17} aria-hidden="true" /></button>
          </form>
          {import.meta.env.DEV && <LocalDevelopmentAccounts disabled={busy} onSelect={(account) => {
            setEmail(account.email);
            setPassword(account.password);
            setVisible(false);
            setError("");
          }} />}
          <div className="login-links">
            <button className="login-guest" type="button" onClick={() => { setPassword(""); setError(""); setRequesting(true); }}
              disabled={busy}>Solicitar cuenta</button>
            <button className="login-guest" type="button" onClick={() => { elegirVisita(); go("/"); }} disabled={busy}>Continuar como invitado</button>
          </div>
        </>}
      </section>
      <p className="login-copy">© {new Date().getFullYear()} SIGAT. Todos los derechos reservados.</p>
    </div>
  </main>;
}
