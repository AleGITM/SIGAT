import { Link } from "react-router-dom";
import { savedRoute } from "../utils/routeFilters";

export default function NotFound() {
  return (
    <section>
      <h1>Página no encontrada</h1>
      <p>Revisa la dirección o vuelve a una sección de consulta.</p>
      <Link to={savedRoute("/dashboard", "dashboard")}>Ir al Dashboard</Link>
    </section>
  );
}
