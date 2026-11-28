import { useState } from "react";
import { ROLES } from "../../config/permissions";
import { Badge, DataTable, Dialog } from "../workspace/Workspace";

function CancellationForm({ resource, onClose, onSaved, onSubmit }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    try { onSubmit(resource.id, reason); onSaved("Solicitud enviada a revisión administrativa en esta sesión."); }
    catch (failure) { setError(failure.message); }
  }}>
    <p className="ws-note ws-full"><strong>{resource.nombre}</strong> seguirá activo hasta que un administrador apruebe la solicitud. El registro no se elimina.</p>
    <label className="ws-full">Justificación de la cancelación<textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    {error && <p role="alert" className="ws-error ws-full">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={onClose}>Volver</button><button className="ws-button" type="submit">Solicitar cancelación local</button></div>
  </form>;
}

function ReviewForm({ request, resource, onClose, onSaved, onSubmit }) {
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <form className="ws-form" onSubmit={(event) => {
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
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={onClose}>Volver</button><button className="ws-button" type="submit">Resolver en esta sesión</button></div>
  </form>;
}

export default function Cancelaciones({ user, resources, requests, selected, onClose, onRequest, onReview, onSaved }) {
  const [review, setReview] = useState(null);
  const closeReview = () => setReview(null);

  return <>
    <section className="ws-section" aria-label="Seguimiento de solicitudes"><h2>Solicitudes de cancelación</h2>
      <DataTable caption="Historial de solicitudes de cancelación" empty="No hay solicitudes de cancelación en esta sesión." rows={requests} columns={[
        { label: "Recurso", render: (request) => resources.find((item) => item.id === request.recursoId)?.nombre },
        { label: "Justificación", render: (request) => request.justificacion },
        { label: "Solicitante", render: (request) => request.solicitante },
        { label: "Estado", render: (request) => <Badge value={request.estado} /> },
        { label: "Resolución", render: (request) => request.resolucion || "En revisión administrativa" },
        { label: "Acción", render: (request) => user?.role === ROLES.ADMIN && request.estado === "Pendiente" ? <button type="button" className="ws-button ws-secondary" onClick={() => setReview(request)} aria-haspopup="dialog">Revisar solicitud #{request.id}</button> : <span className="ws-note">{request.revisor || "Solo administración puede resolver"}</span> },
      ]} />
    </section>
    {selected && <Dialog title="Solicitar cancelación" onClose={onClose}>
      <CancellationForm resource={selected} onClose={onClose} onSubmit={onRequest} onSaved={(message) => { onClose(); onSaved(message); }} />
    </Dialog>}
    {review && <Dialog title="Revisión administrativa" onClose={closeReview}>
      <ReviewForm request={review} resource={resources.find((item) => item.id === review.recursoId)} onClose={closeReview} onSubmit={onReview} onSaved={(message) => { closeReview(); onSaved(message); }} />
    </Dialog>}
  </>;
}
