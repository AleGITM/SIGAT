import { Link } from "react-router-dom";
import "./SiteFooter.css";

const enlaces = [
  ["/acerca-de", "Acerca de"],
  ["/acerca-de#nosotros", "Nosotros"],
  ["/acerca-de#contacto", "Contáctanos"],
];

export default function SiteFooter() {
  return <footer className="site-footer">
    <p>© {new Date().getFullYear()} SIGAT. Todos los derechos reservados.</p>
    <nav aria-label="Información del sitio">
      {enlaces.map(([ruta, nombre]) => <Link key={ruta} to={ruta}>{nombre}</Link>)}
    </nav>
  </footer>;
}
