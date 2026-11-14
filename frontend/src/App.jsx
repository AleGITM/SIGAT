
import { Routes, Route } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import AuthorizedSection from "./pages/AuthorizedSection";
import { PERMISSIONS as P } from "./config/permissions";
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
      <Route path="/login" element={<Login />} />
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

        <Route element={<ProtectedRoute permission={P.VIEW_REPORTS} />}>
          <Route path="/reportes" element={<AuthorizedSection title="Reportes e indicadores" description="Consulta regional para perfiles autenticados autorizados." />} />
        </Route>
        {[
          ["recursos", P.CREATE_RESOURCE, "Gestión de recursos"],
          ["proyectos", P.CREATE_PROJECT, "Gestión de proyectos"],
          ["zonas", P.MANAGE_ZONES, "Gestión de zonas"],
          ["categorias", P.MANAGE_CATEGORIES, "Gestión de categorías"],
          ["usuarios", P.MANAGE_USERS, "Gestión de usuarios"],
        ].map(([path, permission, title]) => (
          <Route key={path} element={<ProtectedRoute permission={permission} />}>
            <Route path={`/gestion/${path}`} element={<AuthorizedSection title={title} description="Área de gestión municipal con permisos según tu perfil." />} />
          </Route>
        ))}
        <Route
          path="*"
          element={<PaginaProvisional titulo="Página no encontrada" />}
        />
      </Route>
    </Routes>
  );
}
