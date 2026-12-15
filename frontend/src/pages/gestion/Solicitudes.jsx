import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/useAuth";
import { usePortfolio } from "../../context/portfolioState";
import { useInvestmentFilters } from "../../hooks/useRouteFilters";
import { filterRequests, isAppliedChange, isOwnRequest, recordKind, requestTypes } from "../../services/requestRules";
import { DataTable, FilteredEmpty, ModuleHeader } from "../../components/workspace/Workspace";
import RequestFilters from "../../components/solicitudes/RequestFilters";
import ReviewReportForm from "../../components/solicitudes/ReviewReportForm";
import { canAccessRecord, hasPermission, PERMISSIONS as P, ROLE_LABELS, ROLES } from "../../config/permissions";
import RequestDetail from "../../components/solicitudes/RequestDetail";
import { RequestPriority, RequestState } from "../../components/solicitudes/RequestLabels";
import { requestDate, requestValue } from "../../components/solicitudes/requestPresentation";

export default function Solicitudes({ history = false }) {
  const { user } = useAuth();
  const { pathname, key: locationKey } = useLocation();
  const data = usePortfolio();
  const { requestsLoading, requestsError, refreshRequests, markRequestRead } = data;
  const { params, setFilter, setFilters, resetFilters } = useInvestmentFilters(history ? "historial" : "solicitudes");
  const kind = params.get("kind");
  const record = params.get("registro");
  const revision = !history && params.get("revision");
  const target = revision && ["recursos", "proyectos"].includes(kind) && data[kind].find((item) => String(item.id) === revision);
  const reportable = target && canAccessRecord(user, P.REPORT_INCONSISTENCY, target);
  const requests = data.solicitudes.filter((item) => (!history || isAppliedChange(item))
    && (!kind || item.kind === kind) && (!record || String(item.registroId) === record));
  const filters = Object.fromEntries(params);
  const admin = user.role === ROLES.ADMIN;
  if (!admin) {
    delete filters.solicitante;
    delete filters.rol;
  }
  const rows = filterRequests(requests, filters, { history });
  const detailId = params.get("detalle");
  const selected = requests.find((request) => String(request.id) === detailId);

  const unreadId = !history && selected?.resolucion && !selected.leidaEn && isOwnRequest(selected, user)
    ? selected.id : null;
  const [readFailure, setReadFailure] = useState(null);
  const [closedReport, setClosedReport] = useState(null);
  const reportClosed = closedReport?.locationKey === locationKey;
  // Desmonta el formulario antes de navegar para retirar su protección de borrador.
  useEffect(() => {
    if (reportClosed && revision) setFilters({ revision: null, kind: null, detalle: closedReport.id });
  }, [closedReport, reportClosed, revision, setFilters]);
  const [readAttempt, setReadAttempt] = useState(0);
  useEffect(() => {
    if (unreadId === null) return;
    let active = true;
    markRequestRead(unreadId).then(() => {
      if (active) refreshRequests({ afterWrite: true });
    }).catch((error) => {
      if (active) setReadFailure({ id: unreadId, attempt: readAttempt, message: error.message });
    });
    return () => { active = false; };
  }, [unreadId, readAttempt, markRequestRead, refreshRequests]);

  const title = history ? "Historial de modificaciones" : "Solicitudes";
  const clearFilters = () => resetFilters(new URLSearchParams([...params].filter(([key]) => ["kind", "registro", "detalle"].includes(key))));
  const columns = [
    { label: "Registro", render: (item) => <><strong>{item.original.nombre}</strong><small>{recordKind[item.kind]} #{item.registroId} · {requestTypes[item.tipo]}</small></> },
    { label: "Comuna", render: (item) => requestValue("comunaId", item.original.comunaId, data) },
    { label: "Solicitante", render: (item) => item.solicitante
      ? <>{item.solicitante.nombre}{admin && <small>{ROLE_LABELS[item.solicitante.role]}</small>}</>
      : "Información restringida" },
    { label: history ? "Fecha de aplicación" : "Fecha de solicitud", render: (item) => requestDate(history ? item.resolucion.fecha : item.fecha) },
    ...(history ? [] : [
      { label: "Prioridad", render: (item) => item.prioridad ? <RequestPriority value={item.prioridad} /> : "Restringida" },
      { label: "Estado", render: (item) => <RequestState value={item.estado} /> },
    ]),
    { label: "Acción", sticky: true, render: (item) => <button className="ws-button ws-secondary" type="button" id={`open-request-${item.id}`} onClick={() => setFilter("detalle", String(item.id))} aria-label={`Ver detalle #${item.id}`}>Ver detalle</button> },
  ];

  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Gestión municipal" title={title}>
      {hasPermission(user, P.VIEW_HISTORY) && <Link className="ws-button ws-secondary" to={history ? "/gestion/solicitudes" : "/gestion/historial"}>{history ? "Solicitudes" : "Historial de cambios"}</Link>}
      {!history && <Link className="ws-button ws-secondary" to="/recursos">Seleccionar registro para reportar</Link>}
    </ModuleHeader>
    <p className="ws-note">{history ? "Cambios aprobados y aplicados a los registros." : "Consulta y seguimiento de solicitudes según tu perfil."}</p>
    {closedReport?.id && <p className="ws-feedback" role="status">Revisión enviada a administración.</p>}
    {reportable && !reportClosed && <ReviewReportForm key={`${kind}/${revision}`} record={target}
      onClose={() => setClosedReport({ locationKey })}
      onSend={async (justificacion, correccionSugerida) => {
        const result = await data.createRequest(kind, target, "revision", justificacion, null,
          correccionSugerida ? { correccionSugerida } : {});
        setClosedReport({ locationKey, id: String(result.id) });
      }} />}
    {revision && !reportable && !data.portfolioLoading && <p role="status">El registro no está disponible para reportar.</p>}
    {record && <p className="ws-note">{recordKind[kind]} #{record} · <Link to={pathname}>Ver historial general</Link></p>}
    {requestsLoading && <p role="status">Actualizando solicitudes…</p>}
    {requestsError && <p role="alert">La bandeja puede estar desactualizada. {requestsError} <button type="button" onClick={() => refreshRequests()}>Reintentar</button></p>}
    {unreadId && readFailure?.id === unreadId && readFailure.attempt === readAttempt && <p role="alert">No se pudo marcar la notificación como leída. {readFailure.message} <button type="button" onClick={() => setReadAttempt(readAttempt + 1)}>Reintentar</button></p>}
    {requests.length > 0 ? <>
      <RequestFilters {...{ params, setFilter, setFilters, clearFilters, requests, areas: data.areas, history, admin }} />
      <DataTable caption={title} rows={rows} columns={columns} empty={<FilteredEmpty onClear={clearFilters} />} />
    </> : !requestsLoading && !requestsError && <p className="ws-empty" role="status">{history ? "No hay cambios aplicados." : "No hay solicitudes disponibles."}</p>}
    {selected ? <RequestDetail key={selected.id} request={selected} {...{ user, data, history }} onClose={() => {
      setFilter("detalle", null);
      const trigger = document.getElementById(`open-request-${selected.id}`);
      (trigger ?? document.querySelector(".sigat-workspace h1"))?.focus({ preventScroll: true });
    }} />
      : detailId && !requestsLoading && !requestsError && <p className="ws-note" role="status">El detalle solicitado no está disponible.</p>}
  </section>;
}
