
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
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
  LogIn,
  LogOut
} from "lucide-react";

const enlaces = [
  { ruta: "/", nombre: "Dashboard", Icono: LayoutDashboard },
  { ruta: "/mapa", nombre: "Mapa territorial", Icono: Map },
  { ruta: "/recursos", nombre: "Recursos", Icono: FolderOpen },
  { ruta: "/zonas-preview.html", nombre: "Zonas", Icono: MapPin, documento: true },
  { ruta: "/reportes", nombre: "Reportes", Icono: FileBarChart, permiso: P.VIEW_REPORTS },
  { ruta: "/gestion/recursos", nombre: "Gestionar recursos", Icono: Settings, permiso: P.CREATE_RESOURCE },
  { ruta: "/gestion/proyectos", nombre: "Gestionar proyectos", Icono: FolderOpen, permiso: P.CREATE_PROJECT },
  { ruta: "/gestion/zonas", nombre: "Gestionar zonas", Icono: MapPin, permiso: P.MANAGE_ZONES },
  { ruta: "/gestion/categorias", nombre: "Categorías", Icono: Settings, permiso: P.MANAGE_CATEGORIES },
  { ruta: "/gestion/usuarios", nombre: "Usuarios", Icono: Users, permiso: P.MANAGE_USERS },
];

export default function SiteLayout() {
  const { user, loading, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const independiente = location.pathname === "/zonas-preview.html";
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");
  async function cerrarSesion() {
    setClosing(true);
    setError("");
    try {
      await logout();
      if (independiente) window.location.assign("/");
      else navigate("/", { replace: true });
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
            <div className="site-auth-identity"><strong>{user.name}</strong><span>{ROLE_LABELS[user.role]}{user.comunaNombre ? ` · ${user.comunaNombre}` : ""}</span><small>Sesión de demostración</small></div>
            <button type="button" onClick={cerrarSesion} disabled={closing}><LogOut size={16} aria-hidden="true" />{closing ? "Cerrando…" : "Cerrar sesión"}</button>
          </> : <><span>Acceso público</span><NavLink to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} reloadDocument={independiente}><LogIn size={16} aria-hidden="true" />Iniciar sesión</NavLink></>}
        </div>
      </header>

      <div className="site-body">
        <nav className="site-nav" aria-label="Navegación principal">
          {enlaces.filter(({ permiso }) => !permiso || (!loading && hasPermission(permiso))).map(({ ruta, nombre, Icono, documento }) => (
            <NavLink
              key={ruta}
              to={ruta}
              reloadDocument={documento || independiente}
              end={ruta === "/"}
              className={({ isActive }) =>
                `nav-link ${isActive ? "active" : ""}`
              }
            >
              <Icono size={18} aria-hidden="true" />
              <span>{nombre}</span>
            </NavLink>
          ))}
        </nav>

        <main className="site-content">
          {error && <p role="alert">{error}</p>}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
