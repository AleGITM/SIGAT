import { useState } from "react";
import Cancelaciones from "../../components/registros/Cancelaciones";
import ListadoGestion from "../../components/registros/ListadoGestion";
import { canAccessRecord, PERMISSIONS as P } from "../../config/permissions";
import { useAuth } from "../../context/useAuth";
import useDemoData from "../../hooks/useDemoData";
import { demoStore } from "../../services/demoStore";

export default function GestionRecursos() {
  const { user } = useAuth();
  const { recursos, areas, zonas, solicitudes } = useDemoData();
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState(null);
  const latest = new Map(solicitudes.map((request) => [request.recursoId, request]));
  const isBlocked = (item) => item.estado === "Cancelado" || latest.get(item.id)?.estado === "Pendiente";

  return <ListadoGestion
    kind="recursos"
    records={recursos}
    areas={areas}
    zonas={zonas}
    user={user}
    message={message}
    onSave={(draft, id) => demoStore.saveRecord("recursos", user, draft, id)}
    onSaved={setMessage}
    editBlockReason={(item) => isBlocked(item) ? "Recurso cancelado o en revisión" : undefined}
    renderStatus={(item) => latest.has(item.id) && <small>Solicitud: {latest.get(item.id).estado}</small>}
    renderActions={(item) => canAccessRecord(user, P.DELETE_RESOURCE, item) && (
      <button type="button" className="ws-button ws-danger" disabled={isBlocked(item)}
        onClick={() => setSelected(item)} aria-haspopup="dialog" aria-label={`Solicitar cancelación de ${item.nombre}`}>
        Solicitar cancelación
      </button>
    )}
  >
    <Cancelaciones
      user={user}
      resources={recursos}
      requests={solicitudes}
      selected={selected}
      onClose={() => setSelected(null)}
      onRequest={(id, reason) => demoStore.requestCancellation(user, id, reason)}
      onReview={(id, approved, reason) => demoStore.reviewCancellation(user, id, approved, reason)}
      onSaved={setMessage}
    />
  </ListadoGestion>;
}
