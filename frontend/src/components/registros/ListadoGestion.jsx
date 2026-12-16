import { AreaLabel } from "../areas/AreaIdentity";
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { savedRoute } from "../../utils/routeFilters";
import { Plus, Eye, Pencil } from "lucide-react";
import { useInvestmentFilters } from "../../hooks/useRouteFilters";
import { communeName, municipalityName } from "../../data/territory";
import { canAccessRecord, hasPermission, PERMISSIONS as P, ROLES } from "../../config/permissions";
import { Badge, DataTable, Dialog, FilteredEmpty, ModuleHeader } from "../workspace/Workspace";
import { money, registeredDate } from "../../utils/format";
import RecordEditor from "./RecordEditor";
import RecordHistoryLink from "./RecordHistoryLink";
import { ManageProjectFunding } from "./ProjectFunding";
import RecordDetails from "./RecordDetails";
import LocationVerification from "./LocationVerification";
import { localZoneLabel } from "../../services/localZones";
import { RecordFilters, RecordPagination } from "./RecordQueryControls";
import { recordListing } from "./recordListing";

export default function ListadoGestion({ kind, records, areas, zonas, user, message, loading, readError, onCreate, onModify, onFundingChange, editBlockReason, renderStatus, renderActions, originReview, children }) {
  const { params, setFilter, setFilters, resetFilters } = useInvestmentFilters(`gestion-${kind}`);
  const { key: locationKey } = useLocation();
  const [explicitModal, setModal] = useState(null);
  const [closedAt, setClosedAt] = useState(null);
  const linkedRecord = records.find((item) => String(item.id) === params.get("registro"));
  const modal = explicitModal ?? (linkedRecord && closedAt !== locationKey ? { mode: "detail", item: linkedRecord } : null);
  const detail = modal?.mode === "detail" ? records.find((item) => item.id === modal.item.id) : null;
  const isResource = kind === "recursos";
  const hasLink = params.has("registro");
  useEffect(() => {
    if (hasLink && closedAt === locationKey) setFilters({ registro: null, revisionOrigen: null });
  }, [closedAt, hasLink, locationKey, setFilters]);
  const close = () => {
    setModal(null);
    if (hasLink) setClosedAt(locationKey);
  };
  const clearFilters = () => resetFilters(params.has("registro") ? Object.fromEntries([...params].filter(([key]) => ["registro", "revisionOrigen"].includes(key))) : {});
  const { matching, rows, page, pages } = recordListing(records, kind, params, "area");
  const formTitle = `${modal?.mode === "edit" ? "Solicitar modificación de" : "Registrar"} ${isResource ? "recurso" : "proyecto"}`;
  const permission = isResource ? P.EDIT_RESOURCE : P.EDIT_PROJECT;
  const columns = [
    { label: isResource ? "Recurso" : "Proyecto", render: (item) => <><strong>{item.nombre}</strong><small>#{item.id}</small></> },
    { label: isResource ? "Comuna" : "Comuna y municipalidad", render: (item) => isResource ? communeName(item.comunaId)
      : <>{communeName(item.comunaId)}<small>{municipalityName(item.comunaId)}</small></> },
    { label: "Área", render: (item) => <AreaLabel areas={areas} id={item.categoria_id} subareaId={item.subareaId} /> },
    ...(isResource ? [{ label: "Zona", render: (item) => localZoneLabel(item.zona_id, zonas) }] : []),
    { label: isResource ? "Monto" : "Presupuesto", numeric: true, render: (item) => <span className="ws-money">{money.format(isResource ? item.monto_asignado : item.presupuesto)}</span> },
    { label: "Año", render: (item) => item.anio },
    { label: "Fecha de registro", render: (item) => registeredDate(item.creadoEn) },
    { label: "Prioridad", render: (item) => <Badge value={item.prioridad} /> },
    { label: "Estado", render: (item) => <><Badge value={item.estado} />{renderStatus?.(item)}</> },
    { label: "Acciones", sticky: true, render: (item) => {
      const blockReason = editBlockReason?.(item);
      return <div className="ws-actions">
        <button type="button" className="ws-button ws-secondary" onClick={() => setModal({ mode: "detail", item })} aria-haspopup="dialog" aria-label={`Detalle de ${item.nombre}`}><Eye size={15} aria-hidden="true" />Detalle</button>
        {canAccessRecord(user, permission, item) && <button type="button" className="ws-button ws-secondary" disabled={Boolean(blockReason)} title={blockReason} onClick={() => setModal({ mode: "edit", item })} aria-haspopup="dialog" aria-label={`Solicitar modificación de ${item.nombre}`}><Pencil size={15} aria-hidden="true" />Solicitar modificación</button>}
        {renderActions?.(item)}
      </div>;
    } },
  ];
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Gestión municipal" title={isResource ? "Gestión de recursos" : "Gestión de proyectos"}>
      <button type="button" className="ws-button" disabled={loading || !areas.length} onClick={() => setModal({ mode: "create" })} aria-haspopup="dialog"><Plus size={16} aria-hidden="true" />{isResource ? "Registrar recurso" : "Registrar proyecto"}</button>
    </ModuleHeader>
    <nav className="ws-tabs" aria-label="Gestión de inversiones">
      {hasPermission(user, P.CREATE_PROJECT) && <NavLink to={kind === "proyectos" ? { search: `?${params}` } : savedRoute("/gestion/proyectos", "gestion-proyectos")}>Proyectos</NavLink>}
      {hasPermission(user, P.CREATE_RESOURCE) && <NavLink to={kind === "recursos" ? { search: `?${params}` } : savedRoute("/gestion/recursos", "gestion-recursos")}>Recursos</NavLink>}
    </nav>
    {message && <p className="ws-feedback" role="status">{message}</p>}
    {children}
    {records.length === 0 && !loading && !readError && <p className="ws-empty" role="status">{isResource ? "Todavía no hay recursos registrados." : "Todavía no hay proyectos registrados."}</p>}
    {records.length > 0 && <>
      <RecordFilters {...{ kind, records, areas, zonas, params, setFilters, clearFilters }} areaKey="area" showZone />
      <p className="ws-summary" role="status">{matching.length} de {records.length} registros{user?.role === ROLES.FUNCIONARIO ? ` · Edición limitada a ${communeName(user.comunaId)}` : ""}</p>
      <DataTable columns={columns} rows={rows} caption={isResource ? "Recursos registrados" : "Proyectos registrados"} empty={<FilteredEmpty onClear={clearFilters} />} />
      <RecordPagination {...{ page, pages }} onPage={(value) => setFilter("pagina", value === 1 ? null : value)} />
    </>}
    {detail && <Dialog onClose={close} title="Detalle del registro">
      <RecordDetails item={detail} kind={kind} areas={areas} zonas={zonas} />
      {user?.role === ROLES.ADMIN && detail.estado !== "Cancelado" && !detail.ubicacion &&
        <LocationVerification key={`${kind}-${detail.id}-${detail.version}`} kind={kind} item={detail} blocked={editBlockReason?.(detail)} />}
      {renderStatus?.(detail)}
      {!isResource && detail.estado !== "Cancelado" && canAccessRecord(user, P.EDIT_PROJECT, detail)
        && hasPermission(user, P.EDIT_RESOURCE) && <ManageProjectFunding key={detail.id} project={detail} onSave={(body) => onFundingChange(detail, body)} />}
      {originReview?.registroId === detail.id && <p className="ws-note">La modificación se vinculará con la revisión de origen.</p>}
      <div className="ws-actions">
        {canAccessRecord(user, permission, detail) && !editBlockReason?.(detail) && <button className="ws-button" type="button" onClick={() => setModal({ item: detail, mode: "edit" })}>Solicitar modificación</button>}
        {renderActions?.(detail, close)}
        <RecordHistoryLink user={user} kind={kind} item={detail} />
        <button type="button" className="ws-button ws-secondary" onClick={close}>Cerrar detalle</button>
      </div>
    </Dialog>}
    {modal && modal.mode !== "detail" && <RecordEditor title={formTitle} kind={kind} item={modal.item} areas={areas} zonas={zonas} user={user} onSave={(draft, reason) => modal.item ? onModify(modal.item, draft, reason) : onCreate(draft)} onSaved={close} onClose={close} />}
  </section>;
}
