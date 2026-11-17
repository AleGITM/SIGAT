
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Dashboard from "./pages/dashboard";
import Recursos from "./pages/Recursos";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import Zonas from "./pages/Zonas";
import MapaTerritorial from "./pages/MapaTerritorial";
import Reportes from "./pages/Reportes";
import RecordManagement from "./pages/gestion/RecordManagement";
import Areas from "./pages/gestion/Areas";
import Usuarios from "./pages/gestion/Usuarios";
import ZonasAdmin from "./pages/gestion/ZonasAdmin";
import { PERMISSIONS as P } from "./config/permissions";
import "./App.css";

function PaginaPendiente({ titulo }) {
  return (
    <section>
      <h1>{titulo}</h1>
      <p>Sección en desarrollo de SIGAT.</p>
    </section>
  );
}

function LegacyZonas() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/zonas", search, hash }} replace />;
}

function TerritorialRoute() {
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  // Compatibilidad con las fichas distritales enlazadas desde el mapa anterior.
  if (params.has("distrito") && !params.has("municipio")) return <Navigate to={{ pathname: "/zonas", search, hash }} replace />;
  return <MapaTerritorial />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<SiteLayout />}>
        <Route index element={<Dashboard />} />

        <Route
          path="mapa"
          element={<TerritorialRoute />}
        />

        <Route path="recursos" element={<Recursos />} />

        <Route
          path="zonas"
          element={<Zonas />}
        />
        <Route path="zonas-preview.html" element={<LegacyZonas />} />

        <Route element={<ProtectedRoute permission={P.VIEW_REPORTS} />}>
          <Route path="/reportes" element={<Reportes />} />
        </Route>
        {[
          ["recursos", P.CREATE_RESOURCE, <RecordManagement key="recursos" kind="recursos" />],
          ["proyectos", P.CREATE_PROJECT, <RecordManagement key="proyectos" kind="proyectos" />],
          ["zonas", P.MANAGE_ZONES, <ZonasAdmin />],
          ["categorias", P.MANAGE_CATEGORIES, <Areas />],
          ["usuarios", P.MANAGE_USERS, <Usuarios />],
        ].map(([path, permission, page]) => (
          <Route key={path} element={<ProtectedRoute permission={permission} />}>
            <Route path={`/gestion/${path}`} element={page} />
          </Route>
        ))}
        <Route
          path="*"
          element={<PaginaPendiente titulo="Página no encontrada" />}
        />
      </Route>
    </Routes>
  );
}
