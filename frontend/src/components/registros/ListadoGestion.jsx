import { useState } from "react";
import { Plus } from "lucide-react";
import useRouteFilters from "../../hooks/useRouteFilters";
import { communes, communeName, municipalityName } from "../../data/territory";
import { canAccessRecord, PERMISSIONS as P, ROLES } from "../../config/permissions";
import { prioridades, estadosProyecto } from "../../data/recordCatalog";
import { normalizeText } from "../../utils/normalizeText";
import { AreaLabel, Badge, DataTable, Dialog, FilteredEmpty, Filters, ModuleHeader } from "../workspace/Workspace";
import { money } from "../../utils/format";
import RecordEditor from "./RecordEditor";
import RecordHistoryLink from "./RecordHistoryLink";
import RecordDetails from "./RecordDetails";

export default function ListadoGestion({ kind, records, areas, zonas, user, message, loading, onCreate, onModify, editBlockReason, renderStatus, renderActions, children }) {
  const { params, setFilter, clearFilters } = useRouteFilters(`gestion-${kind}`);
  const [explicitModal, setModal] = useState(null);
  const linkedRecord = records.find((item) => String(item.id) === params.get("registro"));
  const modal = explicitModal ?? (linkedRecord ? { mode: "detail", item: linkedRecord } : null);
  const isResource = kind === "recursos";
  const close = () => {
    setModal(null);
    if (params.has("registro")) setFilter("registro", null);
  };
  const query = normalizeText(params.get("buscar"));
  const rows = records.filter((item) => normalizeText(`${item.nombre} ${municipalityName(item.comunaId)}`).includes(query)
    && (!params.get("comuna") || item.comunaId === params.get("comuna"))
    && (!params.get("area") || String(item.categoria_id) === params.get("area"))
    && (!params.get("prioridad") || item.prioridad === params.get("prioridad"))
    && (!params.get("estado") || item.estado === params.get("estado")));
  const formTitle = `${modal?.mode === "edit" ? "Solicitar modificación de" : "Registrar"} ${isResource ? "recurso" : "proyecto"}`;
  const permission = isResource ? P.EDIT_RESOURCE : P.EDIT_PROJECT;
  const fields = [
    { name: "comuna", label: "Comuna", options: communes.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "area", label: "Área", options: areas.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "prioridad", label: "Prioridad", options: prioridades.map((value) => ({ value, label: value })) },
    { name: "estado", label: "Estado", options: (isResource ? ["Activo", "Cancelado"] : [...estadosProyecto, "Cancelado"]).map((value) => ({ value, label: value })) },
  ];
  const columns = [
    { label: isResource ? "Recurso" : "Proyecto", render: (item) => <><strong>{item.nombre}</strong><small>#{item.id}</small></> },
    ...(!isResource ? [{ label: "Municipalidad", render: (item) => municipalityName(item.comunaId) }] : []),
    { label: "Comuna", render: (item) => communeName(item.comunaId) },
    { label: "Área", render: (item) => <AreaLabel areas={areas} id={item.categoria_id} /> },
    { label: isResource ? "Monto" : "Presupuesto", render: (item) => <span className="ws-money">{money.format(isResource ? item.monto_asignado : item.presupuesto)}</span> },
    { label: "Año", render: (item) => item.anio },
    { label: "Prioridad", render: (item) => <Badge value={item.prioridad} /> },
    { label: "Estado", render: (item) => <><Badge value={item.estado} />{renderStatus?.(item)}</> },
    { label: "Acciones", render: (item) => {
      const blockReason = editBlockReason?.(item);
      return <div className="ws-actions">
        <button type="button" className="ws-button ws-secondary" onClick={() => setModal({ mode: "detail", item })} aria-haspopup="dialog" aria-label={`Detalle de ${item.nombre}`}>Detalle</button>
        {canAccessRecord(user, permission, item) && <button type="button" className="ws-button ws-secondary" disabled={Boolean(blockReason)} title={blockReason} onClick={() => setModal({ mode: "edit", item })} aria-haspopup="dialog" aria-label={`Solicitar modificación de ${item.nombre}`}>Solicitar modificación</button>}
        {renderActions?.(item)}
      </div>;
    } },
  ];
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Gestión municipal" title={isResource ? "Gestión de recursos" : "Gestión de proyectos"}>
      <button type="button" className="ws-button" disabled={loading || !areas.length || (isResource && !zonas.length)} onClick={() => setModal({ mode: "create" })} aria-haspopup="dialog"><Plus size={16} aria-hidden="true" />{isResource ? "Registrar recurso" : "Registrar proyecto"}</button>
    </ModuleHeader>
    {message && <p className="ws-feedback" role="status">{message}</p>}
    {children}
    {records.length > 0 && <>
      <Filters {...{ params, setFilter, clearFilters, fields }} searchLabel={isResource ? "Buscar recurso o municipalidad" : "Buscar proyecto o municipalidad"} />
      {rows.length > 0 && <p className="ws-summary" role="status">{rows.length} de {records.length} registros{user?.role === ROLES.FUNCIONARIO ? ` · Edición limitada a ${communeName(user.comunaId)}` : ""}</p>}
      <DataTable columns={columns} rows={rows} caption={isResource ? "Recursos registrados" : "Proyectos registrados"} empty={<FilteredEmpty onClear={clearFilters} />} />
    </>}
    {modal?.mode === "detail" && <Dialog onClose={close} title="Detalle del registro">
      <RecordDetails item={modal.item} kind={kind} areas={areas} zonas={zonas} />
      <div className="ws-actions">
        {canAccessRecord(user, permission, modal.item) && !editBlockReason?.(modal.item) && <button className="ws-button" type="button" onClick={() => setModal({ ...modal, mode: "edit" })}>Solicitar modificación</button>}
        <RecordHistoryLink user={user} kind={kind} item={modal.item} />
        <button type="button" className="ws-button ws-secondary" onClick={close}>Cerrar detalle</button>
      </div>
    </Dialog>}
    {modal && modal.mode !== "detail" && <RecordEditor title={formTitle} kind={kind} item={modal.item} areas={areas} zonas={zonas} user={user} onSave={(draft, reason) => modal.item ? onModify(modal.item, draft, reason) : onCreate(draft)} onSaved={close} onClose={close} />}
  </section>;
}
