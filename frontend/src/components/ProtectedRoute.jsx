import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import AccessDenied from "../pages/AccessDenied";

export default function ProtectedRoute({ permission, children }) {
  const { user, loading, hasPermission } = useAuth();
  const location = useLocation();
  if (loading) return <p role="status">Comprobando sesión de demostración…</p>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (permission && !hasPermission(permission)) return <AccessDenied />;
  return children ?? <Outlet />;
}
