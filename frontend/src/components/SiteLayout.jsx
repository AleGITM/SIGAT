
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import PageLoadBoundary from "./PageLoadBoundary";
import { useAuth } from "../context/useAuth";
import { PERMISSIONS as P, ROLE_LABELS } from "../config/permissions";
import {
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

const grupos = [
  { nombre: "Consulta", enlaces: [
    { ruta: "/", nombre: "Dashboard", Icono: LayoutDashboard },
    { ruta: "/mapa", nombre: "Mapa territorial", Icono: Map },
    { ruta: "/recursos", nombre: "Recursos y proyectos", Icono: FolderOpen },
    { ruta: "/reportes", nombre: "Reportes", Icono: FileBarChart, permiso: P.VIEW_REPORTS },
  ] },
  { nombre: "Gestión municipal", enlaces: [
    { ruta: "/gestion/recursos", nombre: "Gestionar recursos", Icono: Settings, permiso: P.CREATE_RESOURCE },
    { ruta: "/gestion/proyectos", nombre: "Gestionar proyectos", Icono: FolderOpen, permiso: P.CREATE_PROJECT },
  ] },
  { nombre: "Administración", enlaces: [
    { ruta: "/gestion/categorias", nombre: "Áreas y subáreas", Icono: Settings, permiso: P.MANAGE_CATEGORIES },
    { ruta: "/gestion/zonas", nombre: "Administrar zonas", Icono: MapPin, permiso: P.MANAGE_ZONES },
    { ruta: "/gestion/usuarios", nombre: "Usuarios y permisos", Icono: Users, permiso: P.MANAGE_USERS },
  ] },
];

export default function SiteLayout() {
  const { user, loading, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");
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
        <div className="brand">
          <strong>SIGAT</strong>
          <span>Gestión y análisis territorial</span>
        </div>
        <div className="site-auth">
          {loading ? <span role="status">Comprobando sesión…</span> : user ? <>
            <div className="site-auth-identity"><strong>{user.name}</strong><span>{ROLE_LABELS[user.role]}{user.comunaNombre ? ` · ${user.comunaNombre}` : ""}</span></div>
            <button type="button" onClick={cerrarSesion} disabled={closing}><LogOut size={16} aria-hidden="true" />{closing ? "Cerrando…" : "Cerrar sesión"}</button>
          </> : <><span>Acceso público</span><NavLink to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}><LogIn size={16} aria-hidden="true" />Iniciar sesión</NavLink></>}
        </div>
      </header>

      <div className="site-body">
        <aside className="site-sidebar">
          <button className="nav-toggle" type="button" aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}><Menu size={18} aria-hidden="true" />Secciones</button>
          <nav id="main-navigation" className="site-nav" data-open={menuOpen} aria-label="Navegación principal">
            {grupos.map((grupo) => {
              const visibles = grupo.enlaces.filter(({ permiso }) => !permiso || (!loading && hasPermission(permiso)));
              if (!visibles.length) return null;
              return <section className="nav-group" key={grupo.nombre} aria-label={grupo.nombre}>
                <h2>{grupo.nombre}</h2>
                {visibles.map(({ ruta, nombre, Icono }) => <NavLink key={ruta} to={ruta} end={ruta === "/"}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => `nav-link ${isActive || (ruta === "/mapa" && location.pathname === "/zonas") ? "active" : ""}`}>
                  <Icono size={17} aria-hidden="true" /><span>{nombre}</span>
                </NavLink>)}
              </section>;
            })}
          </nav>
        </aside>

        <main className="site-content">
          {error && <p role="alert">{error}</p>}
          <p className="site-demo-note">Datos de gestión ficticios · Los cambios son locales y se reinician al recargar la página.</p>
          <div className="page-content">
            <PageLoadBoundary key={location.pathname}>
              <Outlet />
            </PageLoadBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
