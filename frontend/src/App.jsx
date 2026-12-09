import { lazy } from "react";
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import NotFound from "./pages/NotFound";
import { PERMISSIONS as P } from "./config/permissions";
import "./App.css";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const AreasInversion = lazy(() => import("./pages/AreasInversion"));
const Recursos = lazy(() => import("./pages/Recursos"));
const Zonas = lazy(() => import("./pages/Zonas"));
const MapaTerritorial = lazy(() => import("./pages/MapaTerritorial"));
const Reportes = lazy(() => import("./pages/Reportes"));
const Solicitudes = lazy(() => import("./pages/gestion/Solicitudes"));
const GestionRecursos = lazy(() => import("./pages/gestion/GestionRecursos"));
const GestionProyectos = lazy(() => import("./pages/gestion/GestionProyectos"));
const Areas = lazy(() => import("./pages/gestion/Areas"));
const Usuarios = lazy(() => import("./pages/gestion/Usuarios"));
const CatalogoDistritos = lazy(() => import("./pages/gestion/CatalogoDistritos"));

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
        <Route path="areas-inversion" element={<AreasInversion />} />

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
          ["solicitudes", P.VIEW_REQUESTS, <Solicitudes />],
          ["historial", P.VIEW_HISTORY, <Solicitudes history />],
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
