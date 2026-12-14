import { useEffect, useState } from "react";
import { usePortfolio } from "../../context/portfolioState";
import { communeName } from "../../data/territory";
import useSubmission from "../../hooks/useSubmission";
import { investments } from "../../services/investments";

export default function LocationVerification({ kind, item, blocked }) {
  const { verifyLocation, refreshPortfolio } = usePortfolio();
  const { busy, error, submit } = useSubmission();
  const [proposal, setProposal] = useState(null);
  const [readError, setReadError] = useState("");
  const [verified, setVerified] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { id, version, comunaId } = item;

  useEffect(() => {
    const controller = new AbortController();
    investments.proposedLocation(kind, id, controller.signal).then((data) => {
      if (!controller.signal.aborted) setProposal(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setReadError(failure.message);
    });
    return () => controller.abort();
  }, [kind, id, attempt]);

  if (readError) return <p className="ws-error" role="alert">{readError} <button type="button"
    className="ws-button ws-secondary" onClick={() => { setReadError(""); setAttempt(attempt + 1); }}>Reintentar</button></p>;
  if (!proposal) return <p role="status">Consultando ubicación propuesta…</p>;
  if (proposal.version !== version || proposal.comunaId !== comunaId) return <p role="alert">
    La inversión cambió. <button className="ws-button ws-secondary" type="button" onClick={() => refreshPortfolio()}>Actualizar registro</button>
  </p>;
  if (!proposal.ubicacion) return <p className="ws-note">Sin coordenadas propuestas.</p>;
  if (verified) return <p role="status">Ubicación verificada. Actualizando la cartera…</p>;
  const { latitud, longitud, fuente } = proposal.ubicacion;

  return <section>
    <h3>Verificación de ubicación</h3>
    <p className="ws-note">Coordenadas propuestas en {communeName(comunaId)} (WGS 84).
      Latitud {latitud}, longitud {longitud}.</p>
    {blocked ? <p className="ws-note">{blocked}. La verificación quedará disponible al resolver la solicitud.</p> :
      <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
        event.preventDefault();
        const url = event.currentTarget.elements.fuente.value.trim();
        submit(async () => {
          await verifyLocation(kind, id, version, url);
          setVerified(true);
        });
      }}>
        <p className="ws-note ws-full">Comprueba que la fuente pública respalde este punto. Al verificarlo se mostrará en el mapa y se incluirá en los análisis territoriales.</p>
        <label className="ws-full">Fuente pública de la ubicación *
          <input type="url" name="fuente" required maxLength={2048} defaultValue={fuente ?? ""}
            placeholder="https://" pattern="https?://.+" disabled={busy} />
        </label>
        {error && <p role="alert" className="ws-error ws-full">{error}</p>}
        <div className="ws-form-footer ws-full">
          <button type="submit" className="ws-button" disabled={busy}>{busy ? "Verificando…" : "Verificar ubicación"}</button>
        </div>
      </form>}
  </section>;
}
