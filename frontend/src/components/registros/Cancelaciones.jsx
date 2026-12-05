import { useState } from "react";
import { ROLES } from "../../config/permissions";
import FormDialog from "../workspace/FormDialog";
import { Badge, DataTable } from "../workspace/Workspace";

function CancellationForm({ resource, onClose, onSaved, onSubmit }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <FormDialog title="Solicitar cancelación" dirty={reason !== ""} onClose={onClose}>{(dismiss) => <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    try { onSubmit(resource.id, reason); onSaved("Solicitud enviada a revisión administrativa en esta sesión."); }
    catch (failure) { setError(failure.message); }
  }}>
    <p className="ws-note ws-full"><strong>{resource.nombre}</strong> seguirá activo hasta que un administrador apruebe la solicitud. El registro no se elimina.</p>
    <label className="ws-full">Justificación de la cancelación<textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    {error && <p role="alert" className="ws-error ws-full">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={dismiss}>Volver</button><button className="ws-button" type="submit">Enviar solicitud</button></div>
  </form>}</FormDialog>;
}

function ReviewForm({ request, resource, onClose, onSaved, onSubmit }) {
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <FormDialog title="Revisión administrativa" dirty={Boolean(decision || reason)} onClose={onClose}>{(dismiss) => <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    try {
      if (!decision) throw new Error("Selecciona una decisión.");
      onSubmit(request.id, decision === "aprobar", reason);
      onSaved("Solicitud resuelta en esta sesión local. El historial se conserva.");
    } catch (failure) { setError(failure.message); }
  }}>
    <dl className="ws-details ws-full"><dt>Recurso</dt><dd>{resource?.nombre}</dd><dt>Solicitante</dt><dd>{request.solicitante}</dd><dt>Justificación</dt><dd>{request.justificacion}</dd></dl>
    <label className="ws-full">Decisión<select required value={decision} onChange={(event) => setDecision(event.target.value)}><option value="">Selecciona una decisión</option><option value="aprobar">Aprobar cancelación</option><option value="rechazar">Rechazar solicitud</option></select></label>
    <label className="ws-full">Motivo de la resolución<textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    {error && <p className="ws-error ws-full" role="alert">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={dismiss}>Volver</button><button className="ws-button" type="submit">Resolver solicitud</button></div>
  </form>}</FormDialog>;
}

export default function Cancelaciones({ user, resources, requests, selected, onClose, onRequest, onReview, onSaved }) {
  const [review, setReview] = useState(null);
  const pendingCount = requests.filter((request) => request.estado === "Pendiente").length;
  const closeReview = () => setReview(null);

  return <>
    <details className="ws-section ws-cancellations" open={pendingCount > 0} aria-label="Seguimiento de solicitudes"><summary>Solicitudes de cancelación{pendingCount > 0 && ` · ${pendingCount} ${pendingCount === 1 ? "pendiente" : "pendientes"}`}</summary>
      <DataTable caption="Historial de solicitudes de cancelación" empty={<p className="ws-note">Aún no hay solicitudes.</p>} rows={requests} columns={[
        { label: "Recurso", render: (request) => resources.find((item) => item.id === request.recursoId)?.nombre },
        { label: "Justificación", render: (request) => request.justificacion },
        { label: "Solicitante", render: (request) => request.solicitante },
        { label: "Estado", render: (request) => <Badge value={request.estado} /> },
        { label: "Resolución", render: (request) => request.resolucion || "En revisión administrativa" },
        { label: "Acción", render: (request) => user?.role === ROLES.ADMIN && request.estado === "Pendiente" ? <button type="button" className="ws-button ws-secondary" onClick={() => setReview(request)} aria-haspopup="dialog">Revisar solicitud #{request.id}</button> : <span className="ws-note">{request.revisor || "Solo administración puede resolver"}</span> },
      ]} />
    </details>
    {selected && <CancellationForm resource={selected} onClose={onClose} onSubmit={onRequest} onSaved={(message) => { onClose(); onSaved(message); }} />}
    {review && <ReviewForm request={review} resource={resources.find((item) => item.id === review.recursoId)} onClose={closeReview} onSubmit={onReview} onSaved={(message) => { closeReview(); onSaved(message); }} />}
  </>;
}
