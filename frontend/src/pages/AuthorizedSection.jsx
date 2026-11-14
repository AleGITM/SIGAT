import { useAuth } from "../context/useAuth";
import { ROLES } from "../config/permissions";
export default function AuthorizedSection({ title, description }) {
  const { user } = useAuth();
  return <section className="auth-status-panel"><p className="auth-demo-label">MODO DEMOSTRACIÓN</p><h1>{title}</h1><p>{description}</p><p>Sección preparada con control de acceso. Las operaciones y los reportes reales están pendientes de implementación.</p>{user?.role === ROLES.FUNCIONARIO && <p>Consulta regional: 33 comunas. Las modificaciones de recursos y proyectos se limitan a tu comuna asignada: <strong>{user.comunaNombre} ({user.comunaId})</strong>.</p>}<small>Los permisos del frontend son demostrativos. La autorización definitiva deberá ejecutarse en el backend.</small></section>;
}
