import { useState } from "react";
import { communeName } from "../../data/territory";
import useSubmission from "../../hooks/useSubmission";
import FormDialog from "../workspace/FormDialog";

export default function ReviewReportForm({ record, onClose, onSend }) {
  const [description, setDescription] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const { busy, error, submit, unconfirmed } = useSubmission();

  return <FormDialog title="Reportar inconsistencia" dirty={Boolean(description || suggestion)} onClose={onClose}>
    {(dismiss) => <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      if (unconfirmed) return submit();
      const form = event.currentTarget;
      if (!description.trim()) {
        form.elements.inconsistencia.setCustomValidity("Describe la inconsistencia.");
        form.reportValidity();
        return;
      }
      submit(() => onSend(description.trim(), suggestion.trim()));
    }}>
      <p className="ws-note ws-full"><strong>{record.nombre}</strong> · {communeName(record.comunaId)}</p>
      <label className="ws-full">Descripción de la inconsistencia *
        <textarea name="inconsistencia" required maxLength={4000} disabled={busy || unconfirmed} value={description} onChange={(event) => {
          event.target.setCustomValidity("");
          setDescription(event.target.value);
        }} />
      </label>
      <label className="ws-full">Propuesta de corrección (opcional)
        <textarea maxLength={4000} disabled={busy || unconfirmed} value={suggestion} onChange={(event) => setSuggestion(event.target.value)} />
      </label>
      <p className="ws-note ws-full">La revisión administrativa conserva el registro oficial. Una corrección se tramita como solicitud de modificación.</p>
      {error && <p role="alert" className="ws-error ws-full">{error}</p>}
      <div className="ws-form-footer ws-full">
        <button className="ws-button ws-secondary" type="button" disabled={busy} onClick={dismiss}>Volver</button>
        <button className="ws-button" type="submit" disabled={busy}>{busy ? "Enviando…" : unconfirmed ? "Recuperar confirmación" : "Enviar revisión"}</button>
      </div>
    </form>}
  </FormDialog>;
}
