import { Link } from "react-router-dom";
import { ShieldX } from "lucide-react";
export default function AccessDenied() {
  return <section className="auth-status-panel" aria-labelledby="denied-title"><ShieldX size={32} aria-hidden="true" /><h1 id="denied-title">Acceso denegado</h1><p>Tu cuenta no tiene permisos para acceder a esta sección.</p><Link to="/dashboard">Volver al Dashboard público</Link></section>;
}
