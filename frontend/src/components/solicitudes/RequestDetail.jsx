import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import useSubmission from "../../hooks/useSubmission";
import { canAccessRecord, hasPermission, PERMISSIONS as P, ROLE_LABELS } from "../../config/permissions";
import { changePermission, recordChanges, recordKind, requestPriorities, requestTypes } from "../../services/requestRules";
import FormDialog from "../workspace/FormDialog";
import { DataTable } from "../workspace/Workspace";
import { RequestPriority, RequestState } from "./RequestLabels";
import { requestDate, requestValue } from "./requestPresentation";

function ResolveDialog({ request, resolveRequest, decision, onClose, onSaved }) {
  const [reason, setReason] = useState("");
  const { busy, error, submit } = useSubmission();
  const approved = decision === "Aprobar";
  const review = request.tipo === "revision";

  return <FormDialog title={`${decision} solicitud #${request.id}`} dirty={reason !== ""} onClose={onClose}>{(dismiss) => (
    <form className="ws-form" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      submit(async () => {
        await resolveRequest(request.id, approved, reason);
        onSaved(approved ? review ? "Revisión aceptada." : "Solicitud aprobada y cambio aplicado." : "Solicitud rechazada.");
      });
    }}>
      <p className="ws-note ws-full">{approved ? review ? "La aceptación registra la resolución de la revisión. El registro oficial se conserva." : "La aprobación aplicará los cambios al registro y quedará en el historial." : "El registro conservará sus valores actuales."}</p>
      <label className="ws-full">Motivo de la resolución<textarea required maxLength={4000} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      {error && <p className="ws-error ws-full" role="alert">{error}</p>}
      <div className="ws-form-footer ws-full">
        <button type="button" className="ws-button ws-secondary" onClick={dismiss} disabled={busy}>Volver</button>
        <button className="ws-button" type="submit" disabled={busy}>{busy ? "Guardando…" : approved ? "Confirmar aprobación" : "Confirmar rechazo"}</button>
      </div>
    </form>
  )}</FormDialog>;
}

export default function RequestDetail({ request, user, data, history, onClose }) {
  const [decision, setDecision] = useState(null);
  const titleRef = useRef(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const [message, setMessage] = useState("");
  const { busy, error, submit } = useSubmission();
  const { original, propuesto, kind, registroId, solicitante, resolucion } = request;
  const current = data[kind].find((item) => item.id === registroId);
  const review = request.tipo === "revision";
  const canReview = !history && hasPermission(user, P.REVIEW_REQUESTS) && request.estado === "Pendiente";
  const canManage = canAccessRecord(user, changePermission(kind, "modificacion"), current ?? original);
  const canFollowUp = review && request.estado === "Aprobada" && canManage && current && current.estado !== "Cancelado";
  const changes = recordChanges(original, history ? request.aplicado ?? propuesto : propuesto).map((row) => ({ ...row, id: row.name }));
  const conflict = !review && canReview && !data.portfolioLoading && (!current || current.version !== original.version);
  const value = (name, input) => requestValue(name, input, data);

  return <section className="ws-section request-detail" aria-labelledby="request-detail-title">
    <header className="request-detail-header">
      <div><h2 id="request-detail-title" ref={titleRef} tabIndex={-1}>{history ? "Cambio aplicado" : "Solicitud"} #{request.id}</h2>
        <p>{requestTypes[request.tipo]} · {recordKind[kind]} #{registroId} · {original.nombre}</p></div>
      <button type="button" className="ws-button ws-secondary" onClick={onClose}>Cerrar detalle</button>
    </header>
    <div className="ws-actions"><RequestState value={request.estado} />{request.prioridad && <RequestPriority value={request.prioridad} />}</div>
    <dl className="ws-details request-details">
      <dt>Comuna de origen</dt><dd>{value("comunaId", original.comunaId)}</dd>
      <dt>Área y subárea de origen</dt><dd>{value("categoria_id", original.categoria_id)} · {value("subareaId", original.subareaId)}</dd>
      <dt>Fecha de envío</dt><dd>{requestDate(request.fecha)}</dd>
      {solicitante && <><dt>Solicitante</dt><dd>{solicitante.nombre}{solicitante.role && ` · ${ROLE_LABELS[solicitante.role]}`}</dd></>}
      {request.justificacion && <><dt>{review ? "Inconsistencia" : "Justificación"}</dt><dd>{request.justificacion}</dd></>}
      {request.correccionSugerida && <><dt>Propuesta de corrección</dt><dd>{request.correccionSugerida}</dd></>}
      {resolucion && <>
        <dt>Fecha de resolución</dt><dd>{requestDate(resolucion.fecha)}</dd>
        {resolucion.administrador && <><dt>Administrador</dt><dd>{resolucion.administrador.nombre}</dd></>}
        {resolucion.motivo && <><dt>Motivo de la resolución</dt><dd>{resolucion.motivo}</dd></>}
      </>}

    </dl>
    {conflict && <p className="ws-error" role="alert">El registro actual difiere de la versión original de la solicitud. Puedes rechazarla y pedir una nueva propuesta.</p>}
    {request.restringida && <p className="ws-note">Vista comunal. Los antecedentes administrativos de solicitudes ajenas están restringidos.</p>}
    {!review && (!request.restringida || history) && <DataTable caption="Campos modificados" rows={changes} columns={[
      { label: "Campo", render: (row) => row.label },
      { label: history ? "Valor anterior" : canReview && !conflict ? "Valor actual" : "Valor original", render: (row) => value(row.name, row.previous) },
      ...(conflict ? [{ label: "Valor actual", render: (row) => current ? value(row.name, current[row.name]) : "Registro no disponible" }] : []),
      { label: history ? "Valor aplicado" : "Valor propuesto", render: (row) => value(row.name, row.next) },
    ]} />}
    <div className="ws-actions request-detail-actions">
      <Link className="ws-button ws-secondary" to={canManage ? `/gestion/${kind}?registro=${registroId}` : `/recursos?vista=${kind}&comuna=${original.comunaId}&registro=${registroId}`}>Ver {recordKind[kind].toLowerCase()}</Link>
      {canFollowUp && <Link className="ws-button ws-secondary" to={`/gestion/${kind}?registro=${registroId}&revisionOrigen=${request.id}`}>Preparar modificación vinculada</Link>}
      {request.revisionOrigenId && <Link className="ws-button ws-secondary" to={`/gestion/solicitudes?detalle=${request.revisionOrigenId}`}>Ver revisión de origen</Link>}
      {history ? <Link className="ws-button ws-secondary" to={`/gestion/solicitudes?detalle=${request.id}`}>Ver solicitud de origen</Link>
        : !review && request.estado === "Aprobada" && hasPermission(user, P.VIEW_HISTORY) && <Link className="ws-button ws-secondary" to={`/gestion/historial?detalle=${request.id}`}>Ver cambio aplicado</Link>}
    </div>
    {canReview && <div className="request-review">
      <label>Prioridad de revisión<select value={request.prioridad} disabled={busy} onChange={(event) => {
        const priority = event.target.value;
        submit(async () => {
          await data.reclassifyRequest(request.id, priority);
          setMessage("Prioridad actualizada.");
        });
      }}>{requestPriorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
      {request.prioridadSugerida && <p className="ws-note">Sugerencia inicial: {request.prioridadSugerida.toLowerCase()}.</p>}
      <div className="ws-actions">
        <button className="ws-button" type="button" disabled={conflict || busy || (!review && (data.portfolioLoading || Boolean(data.portfolioError))) || data.requestsAwaitingSync} onClick={() => setDecision("Aprobar")}>Aprobar</button>
        <button className="ws-button ws-danger" type="button" disabled={busy} onClick={() => setDecision("Rechazar")}>Rechazar</button>
      </div>
    </div>}
    {message && <p className="ws-feedback" role="status">{message}</p>}
    {error && <p className="ws-error" role="alert">{error}</p>}
    {decision && <ResolveDialog {...{ request, decision, resolveRequest: data.resolveRequest }} onClose={() => setDecision(null)} onSaved={(notice) => {
      setDecision(null);
      setMessage(notice);
    }} />}
  </section>;
}
