
import { Routes, Route } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Dashboard from "./pages/Dashboard";
import "./App.css";

function PaginaProvisional({ titulo }) {
  return (
    <section>
      <h1>{titulo}</h1>
      <p>Sección en desarrollo de SIGAT.</p>
    </section>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route path="/" element={<Dashboard />} />

        <Route
          path="/mapa"
          element={<PaginaProvisional titulo="Mapa territorial" />}
        />

        <Route
          path="/recursos"
          element={<PaginaProvisional titulo="Recursos" />}
        />

        <Route
          path="/zonas"
          element={<PaginaProvisional titulo="Zonas" />}
        />

        <Route
          path="*"
          element={<PaginaProvisional titulo="Página no encontrada" />}
        />
      </Route>
    </Routes>
  );
}
