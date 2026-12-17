import { useEffect, useState } from "react";
import { ROLE_LABELS, ROLES } from "../../config/permissions";
import { communeOptions } from "../../services/territorialOptions";
import TerritorialSelect from "../territory/TerritorialSelect";
import useSubmission from "../../hooks/useSubmission";
import { accountRequests } from "../../services/accountRequests";
import { DataTable, Dialog } from "../workspace/Workspace";

const date = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short", timeZone: "America/Santiago" });

function TemporaryPassword({ request, password, onClose }) {
  const [copied, setCopied] = useState(false);
  return <Dialog title="Contraseña temporal" onClose={onClose}>
    <p className="ws-note"><strong>{request.nombre}</strong> · {request.email}</p>
    <p>Entrega esta contraseña temporal a la persona por un canal seguro. Al ingresar, SIGAT le pedirá cambiarla.</p>
    <p className="account-temporary-password"><code>{password}</code></p>
    <p className="ws-note">No se volverá a mostrar después de cerrar este aviso.</p>
    <div className="ws-form-footer">
      <button className="ws-button ws-secondary" type="button"
        onClick={() => navigator.clipboard?.writeText(password).then(() => setCopied(true), () => {})}>{copied ? "Copiada" : "Copiar"}</button>
      <button className="ws-button" type="button" onClick={onClose}>Listo</button>
    </div>
  </Dialog>;
}

function ResolveAccountDialog({ request, approved, onClose, onResolved }) {
  const [role, setRole] = useState("");
  const [commune, setCommune] = useState("");
  const [temporary, setTemporary] = useState("");
  const { busy, error, submit } = useSubmission();
  const close = () => { if (!busy) onClose(); };
  if (temporary) return <TemporaryPassword request={request} password={temporary} onClose={() => onResolved("Cuenta aprobada.")} />;
  return <Dialog title={approved ? "Aprobar solicitud de cuenta" : "Rechazar solicitud de cuenta"} onClose={close}>
    <p className="ws-note"><strong>{request.nombre}</strong> · {request.email}</p>
    <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void submit(async () => {
        try {
          const result = await accountRequests.resolve(request.id, {
            aprobada: approved,
            ...(approved && { rol: role, ...(role === ROLES.FUNCIONARIO && { comunaId: form.get("comuna") }) }),
          });
          if (result?.claveTemporal) setTemporary(result.claveTemporal);
          else onResolved(approved ? "Cuenta aprobada." : "Solicitud rechazada.");
        } catch (failure) {
          if (failure.code === "ACCOUNT_REQUEST_RESOLVED") onResolved(failure.message);
          else throw failure;
        }
      });
    }}>
      {approved && <>
        <p className="ws-note ws-full">Confirma la identidad y el correo por un canal institucional antes de aprobar.</p>
        <label>Rol<select value={role} onChange={(event) => { setRole(event.target.value); setCommune(""); }} required disabled={busy}>
          <option value="">Selecciona un rol</option>
          {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {role === ROLES.FUNCIONARIO && <TerritorialSelect label="Comuna asignada" name="comuna" required disabled={busy}
          options={communeOptions} value={commune} emptyLabel="Selecciona una comuna" onChange={setCommune} />}
      </>}
      {error && <p className="ws-error ws-full" role="alert">{error}</p>}
      <div className="ws-form-footer ws-full">
        <button className="ws-button ws-secondary" type="button" onClick={close} disabled={busy}>Volver</button>
        <button className={approved ? "ws-button" : "ws-button ws-danger"} type="submit" disabled={busy}>
          {busy ? "Guardando…" : approved ? "Confirmar aprobación" : "Confirmar rechazo"}
        </button>
      </div>
    </form>
  </Dialog>;
}

export default function AccountRequests({ onResolved }) {
  const [result, setResult] = useState({ rows: [], loading: true, error: "" });
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    accountRequests.pending(controller.signal).then((rows) => {
      if (!controller.signal.aborted) setResult({ rows, loading: false, error: "" });
    }).catch((failure) => {
      if (!controller.signal.aborted) setResult({ rows: [], loading: false, error: failure.message });
    });
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setResult({ rows: [], loading: true, error: "" });
    setAttempt((value) => value + 1);
  }

  return <section className="ws-section" aria-labelledby="pending-accounts">
    <h2 id="pending-accounts">Solicitudes de cuentas pendientes</h2>
    {message && <p className="ws-feedback" role="status">{message}</p>}
    {result.loading && <p role="status">Cargando solicitudes…</p>}
    {result.error && <p role="alert">{result.error} <button className="ws-text-button" type="button" onClick={reload}>Reintentar</button></p>}
    {!result.loading && !result.error && <DataTable rows={result.rows} caption="Solicitudes de cuentas pendientes"
      empty={<p className="ws-note">No hay solicitudes pendientes.</p>} columns={[
        { label: "Solicitante", render: (request) => <><strong>{request.nombre}</strong><small>{request.email}</small></> },
        { label: "Recibida", render: (request) => date.format(new Date(request.creadaEn)) },
        { label: "Acciones", sticky: true, render: (request) => <div className="ws-actions">
          <button className="ws-button ws-secondary" type="button" onClick={() => setSelection({ request, approved: true })}
            aria-label={`Aprobar cuenta de ${request.nombre}`}>Aprobar</button>
          <button className="ws-button ws-danger" type="button" onClick={() => setSelection({ request, approved: false })}
            aria-label={`Rechazar cuenta de ${request.nombre}`}>Rechazar</button>
        </div> },
      ]} />}
    {selection && <ResolveAccountDialog {...selection} onClose={() => setSelection(null)} onResolved={(notice) => {
      setSelection(null);
      setMessage(notice);
      onResolved();
      reload();
    }} />}
  </section>;
}
