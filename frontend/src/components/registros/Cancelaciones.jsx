import { useState } from "react";
import useSubmission from "../../hooks/useSubmission";
import FormDialog from "../workspace/FormDialog";

export default function CancellationDialog({ record, onClose, onSubmit }) {
  const [reason, setReason] = useState("");
  const { busy, error, submit } = useSubmission();

  return <FormDialog title="Solicitar cancelación" dirty={reason !== ""} onClose={onClose}>{(dismiss) => (
    <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      submit(() => onSubmit(reason));
    }}>
      <p className="ws-note ws-full"><strong>{record.nombre}</strong> conservará sus datos y su estado hasta que administración apruebe la solicitud.</p>
      <label className="ws-full">Justificación de la cancelación<textarea required maxLength={4000} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      {error && <p role="alert" className="ws-error ws-full">{error}</p>}
      <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={dismiss} disabled={busy}>Volver</button><button className="ws-button" type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar solicitud"}</button></div>
    </form>
  )}</FormDialog>;
}
