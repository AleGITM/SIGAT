import { useState } from "react";
import useSubmission from "../../hooks/useSubmission";
import FormDialog from "../workspace/FormDialog";

export default function CancellationDialog({ record, onClose, onSubmit }) {
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const { busy, error, submit, unconfirmed } = useSubmission();

  return <FormDialog title="Solicitar cancelación" dirty={reason !== ""} onClose={onClose}>{(dismiss) => (
    <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      if (unconfirmed) return submit();
      if (!reason.trim()) {
        setInvalid(true);
        event.currentTarget.elements.justificacion.focus();
        return;
      }
      submit(() => onSubmit(reason.trim()));
    }}>
      <p className="ws-note ws-full"><strong>{record.nombre}</strong> conservará sus datos y su estado hasta que administración apruebe la solicitud.</p>
      <label className="ws-full">Justificación de la cancelación *<textarea name="justificacion" required maxLength={4000}
        disabled={busy || unconfirmed} value={reason} aria-invalid={invalid} aria-describedby={invalid ? "cancel-reason-error" : undefined}
        onChange={(event) => { setReason(event.target.value); setInvalid(false); }} />
        {invalid && <small id="cancel-reason-error" className="ws-error">Justifica la cancelación.</small>}</label>
      {error && <p role="alert" className="ws-error ws-full">{error}</p>}
      <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={dismiss} disabled={busy}>Volver</button><button className="ws-button" type="submit" disabled={busy}>{busy ? "Enviando…" : unconfirmed ? "Recuperar confirmación" : "Enviar solicitud"}</button></div>
    </form>
  )}</FormDialog>;
}
