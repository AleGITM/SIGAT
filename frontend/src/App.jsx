
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Dashboard from "./pages/Dashboard";
import Recursos from "./pages/Recursos";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import Zonas from "./pages/Zonas";
import MapaTerritorial from "./pages/MapaTerritorial";
import Reportes from "./pages/Reportes";
import GestionRecursos from "./pages/gestion/GestionRecursos";
import GestionProyectos from "./pages/gestion/GestionProyectos";
import NotFound from "./pages/NotFound";
import Areas from "./pages/gestion/Areas";
import Usuarios from "./pages/gestion/Usuarios";
import CatalogoDistritos from "./pages/gestion/CatalogoDistritos";
import { PERMISSIONS as P } from "./config/permissions";
import "./App.css";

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
          ["recursos", P.CREATE_RESOURCE, <GestionRecursos />],
          ["proyectos", P.CREATE_PROJECT, <GestionProyectos />],
          ["zonas", P.MANAGE_ZONES, <CatalogoDistritos />],
          ["categorias", P.MANAGE_CATEGORIES, <Areas />],
          ["usuarios", P.MANAGE_USERS, <Usuarios />],
        ].map(([path, permission, page]) => (
          <Route key={path} element={<ProtectedRoute permission={permission} />}>
            <Route path={`/gestion/${path}`} element={page} />
          </Route>
        ))}
        <Route
          path="*"
          element={<NotFound />}
        />
      </Route>
    </Routes>
  );
}
