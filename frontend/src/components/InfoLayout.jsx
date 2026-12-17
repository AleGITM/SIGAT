import { Link, NavLink, Outlet } from "react-router-dom";
import { LogIn } from "lucide-react";
import logo from "../assets/logo-sigat-claro.webp";
import { useAuth } from "../context/useAuth";
import { paginasInformativas } from "../data/paginasInformativas";
import SiteFooter from "./SiteFooter";
import "./InfoLayout.css";

export default function InfoLayout() {
  const { user } = useAuth();
  return <div className="info-shell">
    <header className="info-header">
      <Link to={user ? "/" : "/login"} className="info-marca">
        <img src={logo} width="420" height="191" alt="SIGAT — Sistema de Gestión y Análisis Territorial" />
      </Link>
      {!user && <>
        <nav aria-label="Información del sitio">
          {paginasInformativas.map(([ruta, nombre]) => <NavLink key={ruta} to={ruta}>{nombre}</NavLink>)}
        </nav>
        <Link className="info-entrar" to="/login"><LogIn size={16} aria-hidden="true" />Iniciar sesión</Link>
      </>}
    </header>
    <main className="info-contenido">
      <Outlet />
      <SiteFooter />
    </main>
  </div>;
}
