import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import AccessDenied from "../pages/AccessDenied";
import CambiarClave from "../pages/CambiarClave";

export default function ProtectedRoute({ permission, children }) {
  const { user, loading, hasPermission, suspended, connectionError, retrySession } = useAuth();
  const location = useLocation();
  if (loading) return <p role="status">Comprobando sesión…</p>;
  if (suspended || (!user && connectionError)) return <section>
    <p role="status">{suspended ? "La vigencia de la sesión terminó. Vuelve a conectarte para verificarla antes de acceder a información privada."
      : "No se pudo comprobar la sesión. Vuelve a conectarte para acceder a información privada."}</p>
    <button type="button" onClick={retrySession}>Verificar sesión</button>
  </section>;
  if (!user) {
    const next = location.pathname + location.search;
    return <Navigate to={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (user.debeCambiarClave) return <CambiarClave />;
  if (permission && !hasPermission(permission)) return <AccessDenied />;
  return children ?? <Outlet />;
}
