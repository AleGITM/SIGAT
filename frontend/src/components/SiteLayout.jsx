
import { createPath, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useRef, useState } from "react";
import logoSigat from "../assets/logo-sigat.webp";
import { savedRoute } from "../utils/routeFilters";
import usePageFocus from "../hooks/usePageFocus";
import RequestInbox from "./solicitudes/RequestInbox";
import { canUseRequests } from "../services/requestRules";
import PageLoadBoundary from "./PageLoadBoundary";
import SiteFooter from "./SiteFooter";
import { usePortfolio } from "../context/portfolioState";
import { useAuth } from "../context/useAuth";
import { PERMISSIONS as P, ROLE_LABELS } from "../config/permissions";
import {
  History, Home, Inbox,
  LayoutDashboard,
  Map,
  FolderOpen,
  MapPin,
  FileBarChart,
  Settings,
  Users,
  Menu,
  LogIn,
  LogOut
} from "lucide-react";

const solicitudes = { ruta: "/gestion/solicitudes", filtros: "solicitudes", nombre: "Solicitudes", Icono: Inbox, permiso: P.VIEW_REQUESTS };

const grupos = (gestionaInversiones) => [
  { nombre: "Consulta", enlaces: [
    { ruta: "/", nombre: "Inicio", Icono: Home },
    { ruta: "/dashboard", filtros: "dashboard", nombre: "Dashboard", Icono: LayoutDashboard },
    { ruta: "/mapa", filtros: "mapa-regional", nombre: "Mapa territorial", Icono: Map },
    { ruta: "/recursos", filtros: "consulta-recursos", nombre: "Recursos y proyectos", Icono: FolderOpen },
    { ruta: "/reportes", filtros: "reportes", nombre: "Reportes", Icono: FileBarChart },
    ...(!gestionaInversiones ? [solicitudes] : []),
  ] },
  { nombre: "Gestión municipal", enlaces: [
    { ruta: "/gestion/proyectos", filtros: "gestion-proyectos", nombre: "Registro y gestión", Icono: FolderOpen, permiso: P.CREATE_PROJECT },
    ...(gestionaInversiones ? [solicitudes] : []),
    { ruta: "/gestion/historial", filtros: "historial", nombre: "Historial de cambios", Icono: History, permiso: P.VIEW_HISTORY },
  ] },
  { nombre: "Administración", enlaces: [
    { ruta: "/gestion/categorias", filtros: "areas", nombre: "Áreas y subáreas", Icono: Settings, permiso: P.MANAGE_CATEGORIES },
    { ruta: "/gestion/zonas", filtros: "zonas-admin", nombre: "Catálogo de distritos", Icono: MapPin, permiso: P.MANAGE_ZONES },
    { ruta: "/gestion/usuarios", filtros: "usuarios", nombre: "Usuarios y permisos", Icono: Users, permiso: P.MANAGE_USERS },
  ] },
];

export default function SiteLayout() {
  const { user, loading, sessionEnded, logout, hasPermission, suspended, connectionError } = useAuth();
  const { catalogOnly, portfolioLoading, portfolioError, portfolioAwaitingSync, refreshPortfolio, requestsAwaitingSync, requestsError, refreshRequests } = usePortfolio();
  const gestionaInversiones = hasPermission(P.CREATE_RESOURCE) || hasPermission(P.CREATE_PROJECT);
  const location = useLocation();
  const navigate = useNavigate();
  const mapOrigin = location.pathname === "/mapa" ? createPath(location) : null;
  const { mainRef, rememberLink } = usePageFocus();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef(null);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");
  function closeMenu(event) {
    if (event.key !== "Escape" || !menuOpen || !menuToggle.current?.offsetWidth) return;
    event.preventDefault();
    event.stopPropagation();
    setMenuOpen(false);
    menuToggle.current.focus();
  }
  async function cerrarSesion() {
    setClosing(true);
    setError("");
    try {
      await logout();
      navigate("/", { replace: true });
    } catch { setError("No se pudo cerrar sesión. Intenta nuevamente."); }
    finally { setClosing(false); }
  }
  return (
    <div className="app-shell">
      <header className="site-header">
        <img className="brand" src={logoSigat} width="600" height="236"
          alt="SIGAT — Sistema de Gestión y Análisis Territorial" />
        <div className="site-auth">
          {loading ? <span role="status">Comprobando sesión…</span> : user ? <>
            <div className="site-auth-identity"><strong>{user.name}</strong><span>{ROLE_LABELS[user.role]}{user.comunaNombre ? ` · ${user.comunaNombre}` : ""}</span></div>
            {canUseRequests(user) && <RequestInbox key={user.id} />}
            <button type="button" className="site-logout" onClick={cerrarSesion} disabled={closing}><LogOut size={16} aria-hidden="true" /><span className="site-auth-label">{closing ? "Cerrando…" : "Cerrar sesión"}</span></button>
          </> : <><span>Acceso público</span><NavLink to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}><LogIn size={16} aria-hidden="true" />Iniciar sesión</NavLink></>}
        </div>
      </header>

      <div className="site-body">
        <aside className="site-sidebar" onKeyDown={closeMenu}>
          <button ref={menuToggle} className="nav-toggle" type="button" aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}><Menu size={18} aria-hidden="true" />Secciones</button>
          <nav id="main-navigation" className="site-nav" data-open={menuOpen} aria-label="Navegación principal">
            {grupos(gestionaInversiones).map((grupo) => {
              const visibles = grupo.enlaces.filter(({ permiso }) => !permiso || (!loading && hasPermission(permiso)));
              if (!visibles.length) return null;
              const links = visibles.map(({ ruta, filtros, nombre, Icono }) => <NavLink key={ruta} to={location.pathname === ruta ? { pathname: location.pathname, search: location.search, hash: location.hash } : filtros ? savedRoute(ruta, filtros) : ruta} end={ruta === "/"}
                  state={ruta === "/dashboard" && mapOrigin ? { mapOrigin } : undefined}
                  onClick={(event) => {
                    if (location.pathname === ruta && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                      event.preventDefault();
                      if (menuOpen) menuToggle.current?.focus();
                    }
                    setMenuOpen(false);
                  }}
                  className={({ isActive }) => `nav-link ${isActive || (ruta === "/mapa" && location.pathname === "/zonas") ||
                    (ruta === "/gestion/proyectos" && location.pathname === "/gestion/recursos") ? "active" : ""}`}>
                  <Icono size={17} aria-hidden="true" /><span>{nombre}</span>
                </NavLink>);
              return <section className="nav-group" key={grupo.nombre} aria-label={grupo.nombre}>
                {grupo.nombre === "Administración"
                  ? <details open={visibles.some(({ ruta }) => ruta === location.pathname)}>
                    <summary>{grupo.nombre}</summary>{links}
                  </details>
                  : <><h2>{grupo.nombre}</h2>{links}</>}
              </section>;
            })}
          </nav>
        </aside>

        <main className="site-content" ref={mainRef} tabIndex={-1} onClickCapture={rememberLink}>
          {error && <p role="alert">{error}</p>}
          {connectionError && !suspended && user && <p role="status">No se pudo comprobar la sesión. SIGAT volverá a intentarlo al recuperar la conexión.</p>}
          {sessionEnded && <p role="status">La sesión terminó. Vuelve a iniciar sesión para continuar.</p>}
          {portfolioLoading && <p role="status">{portfolioAwaitingSync
            ? "Los cambios se guardaron. Actualizando los datos visibles…"
            : catalogOnly ? "Actualizando el catálogo de áreas…" : "Actualizando información de inversiones…"}</p>}
          {portfolioError && <div role="alert">
            {portfolioAwaitingSync ? "Los cambios se guardaron. El listado todavía no está actualizado."
              : catalogOnly ? "No se pudo actualizar el catálogo de áreas. Los datos visibles pueden estar desactualizados."
                : "No se pudo actualizar la información de inversiones. Los datos visibles pueden estar desactualizados."}
            {" "}{portfolioError} <button type="button" onClick={() => refreshPortfolio()}>Reintentar actualización</button>
          </div>}
          {requestsAwaitingSync && requestsError && <div role="alert">
            Los cambios de solicitudes se guardaron. La bandeja todavía no está actualizada.{" "}
            <button type="button" onClick={() => refreshRequests()}>Actualizar bandeja</button>
          </div>}
          <div className="page-content">
            <PageLoadBoundary key={location.pathname}>
              <Outlet />
            </PageLoadBoundary>
          </div>
          <SiteFooter />
        </main>
      </div>
    </div>
  );
}
