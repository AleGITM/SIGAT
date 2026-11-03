
import { NavLink, Outlet } from "react-router-dom";
import {
  LayoutDashboard,
  Map,
  FolderOpen,
  MapPin
} from "lucide-react";

const enlaces = [
  { ruta: "/", nombre: "Dashboard", Icono: LayoutDashboard },
  { ruta: "/mapa", nombre: "Mapa territorial", Icono: Map },
  { ruta: "/recursos", nombre: "Recursos", Icono: FolderOpen },
  { ruta: "/zonas", nombre: "Zonas", Icono: MapPin },
];

export default function SiteLayout() {
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand">
          <strong>SIGAT</strong>
          <span>Gestión y análisis territorial</span>
        </div>
        <span className="public-label">Acceso público</span>
      </header>

      <div className="site-body">
        <nav className="site-nav" aria-label="Navegación principal">
          {enlaces.map(({ ruta, nombre, Icono }) => (
            <NavLink
              key={ruta}
              to={ruta}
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
          <Outlet />
        </main>
      </div>
    </div>
  );
}
