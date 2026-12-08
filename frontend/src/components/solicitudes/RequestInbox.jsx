import { useEffect, useRef, useState } from "react";
import { Inbox } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/useAuth";
import { usePortfolio } from "../../context/portfolioState";
import { ROLES } from "../../config/permissions";
import { inboxItems, requestTypes } from "../../services/requestRules";
import { RequestPriority, RequestState } from "./RequestLabels";
import { requestDate } from "./requestPresentation";

export default function RequestInbox() {
  const { user } = useAuth();
  const { solicitudes, requestsLoading, requestsError, refreshRequests } = usePortfolio();
  const location = useLocation();
  const [openedAt, setOpenedAt] = useState(null);
  const open = openedAt === location.key;
  const container = useRef(null);
  const button = useRef(null);
  const admin = user.role === ROLES.ADMIN;
  const entries = inboxItems(solicitudes, user);
  const count = admin ? entries.filter((item) => item.estado === "Pendiente").length : entries.filter((item) => !item.leidaEn).length;
  const label = admin ? "Solicitudes pendientes" : "Notificaciones no leídas";

  useEffect(() => {
    if (!open) return;
    const outside = (event) => { if (!container.current?.contains(event.target)) setOpenedAt(null); };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      setOpenedAt(null);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div className="request-inbox" ref={container}>
    <button className="request-inbox-trigger" type="button" ref={button} aria-label={`${label}: ${count}`}
      aria-controls="request-inbox-panel" aria-expanded={open} onClick={() => { if (!open) refreshRequests({ reuseRecent: true }); setOpenedAt(open ? null : location.key); }}>
      <Inbox size={18} aria-hidden="true" />{count > 0 && <span className="request-inbox-count" aria-hidden="true">{count}</span>}
    </button>
    {open && <section id="request-inbox-panel" className="request-inbox-panel sigat-workspace" aria-label={label}>
      <h2>{admin ? "Bandeja de solicitudes" : "Notificaciones recientes"}</h2>
      {requestsLoading && <p role="status">Actualizando bandeja…</p>}
      {requestsError && <p role="alert">La bandeja puede estar desactualizada. {requestsError} <button type="button" onClick={() => refreshRequests()}>Reintentar</button></p>}
      {entries.length ? <ul>{entries.slice(0, 5).map((item) => <li key={item.id}>
        <Link to={`/gestion/solicitudes?detalle=${item.id}`} onClick={() => setOpenedAt(null)}>
          <strong>{item.original.nombre}</strong>
          <small>{requestTypes[item.tipo]} · {requestDate(item.resolucion?.fecha ?? item.fecha)}</small>
          {item.estado === "Pendiente" ? <RequestPriority value={item.prioridad} /> : <><RequestState value={item.estado} /><span>{item.leidaEn ? "Leída" : "Sin leer"}</span></>}
        </Link>
      </li>)}</ul> : !requestsLoading && !requestsError && <p>{admin ? "No hay solicitudes pendientes." : "Aún no hay resoluciones."}</p>}
      <Link className="ws-button ws-secondary" to="/gestion/solicitudes" onClick={() => setOpenedAt(null)}>Ver todas las solicitudes</Link>
    </section>}
  </div>;
}
