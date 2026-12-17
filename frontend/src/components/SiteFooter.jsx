import { Link } from "react-router-dom";
import { paginasInformativas } from "../data/paginasInformativas";
import "./SiteFooter.css";

export default function SiteFooter() {
  return <footer className="site-footer">
    <p>© {new Date().getFullYear()} SIGAT. Todos los derechos reservados.</p>
    <nav aria-label="Información del sitio">
      {paginasInformativas.map(([ruta, nombre]) => <Link key={ruta} to={ruta}>{nombre}</Link>)}
    </nav>
  </footer>;
}
