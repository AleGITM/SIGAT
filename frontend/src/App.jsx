import { lazy } from "react";
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import NotFound from "./pages/NotFound";
import { PERMISSIONS as P } from "./config/permissions";
import InfoLayout from "./components/InfoLayout";
import "./App.css";

const Inicio = lazy(() => import("./pages/Inicio"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Recursos = lazy(() => import("./pages/Recursos"));
const Zonas = lazy(() => import("./pages/Zonas"));
const MapaTerritorial = lazy(() => import("./pages/MapaTerritorial"));
const Reportes = lazy(() => import("./pages/Reportes"));
const Acerca = lazy(() => import("./pages/Acerca"));
const Nosotros = lazy(() => import("./pages/Nosotros"));
const Contacto = lazy(() => import("./pages/Contacto"));
const Solicitudes = lazy(() => import("./pages/gestion/Solicitudes"));
const GestionRecursos = lazy(() => import("./pages/gestion/GestionRecursos"));
const GestionProyectos = lazy(() => import("./pages/gestion/GestionProyectos"));
const Areas = lazy(() => import("./pages/gestion/Areas"));
const Usuarios = lazy(() => import("./pages/gestion/Usuarios"));
const CatalogoDistritos = lazy(() => import("./pages/gestion/CatalogoDistritos"));

function HomeRoute() {
  const { search, hash, state } = useLocation();
  // Conservar los enlaces al Dashboard anteriores a la incorporación de Inicio.
  if (search) return <Navigate to={{ pathname: "/dashboard", search, hash }} state={state} replace />;
  return <Inicio />;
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
      <Route element={<InfoLayout />}>
        <Route path="acerca-de" element={<Acerca />} />
        <Route path="nosotros" element={<Nosotros />} />
        <Route path="contacto" element={<Contacto />} />
      </Route>
      <Route element={<ProtectedRoute />}>
      <Route element={<SiteLayout />}>
        <Route index element={<HomeRoute />} />
        <Route path="dashboard" element={<Dashboard />} />

        <Route
          path="mapa"
          element={<TerritorialRoute />}
        />

        <Route path="recursos" element={<Recursos />} />
        <Route path="areas-inversion" element={<Navigate to="/recursos" replace />} />

        <Route
          path="zonas"
          element={<Zonas />}
        />
        <Route path="zonas-preview.html" element={<LegacyZonas />} />

        <Route path="/reportes" element={<Reportes />} />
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
      </Route>
    </Routes>
  );
}
