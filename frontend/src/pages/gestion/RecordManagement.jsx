import { useState } from "react";
import { Plus } from "lucide-react";
import { useAuth } from "../../context/useAuth";
import useDemoData from "../../hooks/useDemoData";
import useRouteFilters from "../../hooks/useRouteFilters";
import { comunasDemo } from "../../data/demoData";
import { canAccessRecord, PERMISSIONS as P, ROLES } from "../../config/permissions";
import { demoStore, normalizeText, prioridades, estadosProyecto } from "../../services/demoStore";
import { AreaLabel, Badge, DataTable, Dialog, Filters, ModuleHeader, RecordDetails } from "../../components/workspace/Workspace";
import { communeName, money, municipalityName } from "../../services/display";
import RecordEditor from "../../components/workspace/RecordEditor";

function CancellationForm({ resource, onClose, onSaved }) {
  const { user } = useAuth();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    try { demoStore.requestCancellation(user, resource.id, reason); onSaved("Solicitud enviada a revisión administrativa en esta sesión."); }
    catch (failure) { setError(failure.message); }
  }}>
    <p className="ws-note ws-full"><strong>{resource.nombre}</strong> seguirá activo hasta que un administrador apruebe la solicitud. El registro no se elimina.</p>
    <label className="ws-full">Justificación de la cancelación<textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    {error && <p role="alert" className="ws-error ws-full">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={onClose}>Volver</button><button className="ws-button" type="submit">Solicitar cancelación local</button></div>
  </form>;
}

function ReviewForm({ request, resource, onClose, onSaved }) {
  const { user } = useAuth();
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    try {
      if (!decision) throw new Error("Selecciona una decisión.");
      demoStore.reviewCancellation(user, request.id, decision === "aprobar", reason);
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

export default function RecordManagement({ kind }) {
  const { user } = useAuth();
  const data = useDemoData();
  const { params, setFilter, clearFilters } = useRouteFilters(`gestion-${kind}`);
  const [modal, setModal] = useState(null);
  const [message, setMessage] = useState("");
  const isResource = kind === "recursos";
  const close = () => setModal(null);
  const saved = (text = "Cambios guardados únicamente en esta sesión local.") => { setMessage(text); close(); };
  const query = normalizeText(params.get("buscar"));
  const rows = data[kind].filter((item) => normalizeText(`${item.nombre} ${municipalityName(item.comunaId)}`).includes(query)
    && (!params.get("comuna") || item.comunaId === params.get("comuna"))
    && (!params.get("area") || String(item.categoria_id) === params.get("area"))
    && (!params.get("prioridad") || item.prioridad === params.get("prioridad"))
    && (!params.get("estado") || item.estado === params.get("estado")));
  const permission = isResource ? P.EDIT_RESOURCE : P.EDIT_PROJECT;
  const requestFor = (id) => data.solicitudes.filter((request) => request.recursoId === id).at(-1);
  const blocked = (item) => isResource && (item.estado === "Cancelado" || requestFor(item.id)?.estado === "Pendiente");
  const fields = [
    { name: "comuna", label: "Comuna", options: comunasDemo.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "area", label: "Área", options: data.areas.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "prioridad", label: "Prioridad", options: prioridades.map((value) => ({ value, label: value })) },
    { name: "estado", label: "Estado", options: (isResource ? ["Activo", "Cancelado"] : estadosProyecto).map((value) => ({ value, label: value })) },
  ];
  const columns = [
    { label: isResource ? "Recurso" : "Proyecto", render: (item) => <><strong>{item.nombre}</strong><small>#{item.id}</small></> },
    ...(!isResource ? [{ label: "Municipalidad", render: (item) => municipalityName(item.comunaId) }] : []),
    { label: "Comuna", render: (item) => communeName(item.comunaId) },
    { label: "Área", render: (item) => <AreaLabel areas={data.areas} id={item.categoria_id} /> },
    { label: isResource ? "Monto" : "Presupuesto", render: (item) => <span className="ws-money">{money.format(isResource ? item.monto_asignado : item.presupuesto)}</span> },
    { label: "Año", render: (item) => item.anio },
    { label: "Prioridad", render: (item) => <Badge value={item.prioridad} /> },
    { label: "Estado", render: (item) => <><Badge value={item.estado} />{isResource && requestFor(item.id) && <small>Solicitud: {requestFor(item.id).estado}</small>}</> },
    { label: "Acciones", render: (item) => <div className="ws-actions">
      <button type="button" className="ws-button ws-secondary" onClick={() => setModal({ mode: "detail", item })} aria-haspopup="dialog" aria-label={`Detalle de ${item.nombre}`}>Detalle</button>
      {canAccessRecord(user, permission, item) && <button type="button" className="ws-button ws-secondary" disabled={blocked(item)} title={blocked(item) ? "Recurso cancelado o en revisión" : undefined} onClick={() => setModal({ mode: "edit", item })} aria-haspopup="dialog" aria-label={`Editar ${item.nombre}`}>Editar</button>}
      {isResource && canAccessRecord(user, P.DELETE_RESOURCE, item) && <button type="button" className="ws-button ws-danger" disabled={blocked(item)} onClick={() => setModal({ mode: "cancel", item })} aria-haspopup="dialog" aria-label={`Solicitar cancelación de ${item.nombre}`}>Solicitar cancelación</button>}
    </div> },
  ];
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Gestión municipal" title={isResource ? "Gestión de recursos" : "Gestión de proyectos"} description={isResource ? "Consulta asignaciones, actualiza prioridades y da seguimiento a las solicitudes de cancelación." : "Organiza la cartera municipal y actualiza el estado de cada proyecto."}>
      <button type="button" className="ws-button" onClick={() => setModal({ mode: "create" })} aria-haspopup="dialog"><Plus size={16} aria-hidden="true" />{isResource ? "Registrar recurso" : "Registrar proyecto"}</button>
    </ModuleHeader>
    {message && <p className="ws-feedback" role="status">{message}</p>}
    <Filters {...{ params, setFilter, clearFilters, fields }} />
    <p className="ws-summary" role="status">{rows.length} de {data[kind].length} registros · Consulta regional{user?.role === ROLES.FUNCIONARIO ? ` · Edición limitada a ${communeName(user.comunaId)}` : ""}</p>
    <DataTable columns={columns} rows={rows} caption={isResource ? "Recursos registrados" : "Proyectos registrados"} />
    {isResource && <section className="ws-section" aria-label="Seguimiento de solicitudes"><h2>Solicitudes de cancelación</h2>
      <DataTable caption="Historial de solicitudes de cancelación" empty="No hay solicitudes de cancelación en esta sesión." rows={data.solicitudes} columns={[
        { label: "Recurso", render: (request) => data.recursos.find((item) => item.id === request.recursoId)?.nombre },
        { label: "Justificación", render: (request) => request.justificacion },
        { label: "Solicitante", render: (request) => request.solicitante },
        { label: "Estado", render: (request) => <Badge value={request.estado} /> },
        { label: "Resolución", render: (request) => request.resolucion || "En revisión administrativa" },
        { label: "Acción", render: (request) => user?.role === ROLES.ADMIN && request.estado === "Pendiente" ? <button type="button" className="ws-button ws-secondary" onClick={() => setModal({ mode: "review", request })} aria-haspopup="dialog">Revisar solicitud #{request.id}</button> : <span className="ws-note">{request.revisor || "Solo administración puede resolver"}</span> },
      ]} />
    </section>}
    {modal && <Dialog onClose={close} title={modal.mode === "detail" ? "Detalle del registro" : modal.mode === "cancel" ? "Solicitar cancelación" : modal.mode === "review" ? "Revisión administrativa" : `${modal.mode === "edit" ? "Editar" : "Registrar"} ${isResource ? "recurso" : "proyecto"}`}>
      {modal.mode === "detail" ? <><RecordDetails item={modal.item} kind={kind} areas={data.areas} zonas={data.zonas} /><button type="button" className="ws-button ws-secondary" onClick={close}>Cerrar detalle</button></>
        : modal.mode === "cancel" ? <CancellationForm resource={modal.item} onClose={close} onSaved={saved} />
          : modal.mode === "review" ? <ReviewForm request={modal.request} resource={data.recursos.find((item) => item.id === modal.request.recursoId)} onClose={close} onSaved={saved} />
            : <RecordEditor kind={kind} item={modal.item} areas={data.areas} zonas={data.zonas} onSaved={() => saved()} onClose={close} />}
    </Dialog>}
  </section>;
}
