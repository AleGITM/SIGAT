import { AreaLabel } from "../components/areas/AreaIdentity";
import { Eye } from "lucide-react";
import RecordHistoryLink from "../components/registros/RecordHistoryLink";
import { useAuth } from "../context/useAuth";
import RecordDetails from "../components/registros/RecordDetails";
import { useState } from "react";
import { Link } from "react-router-dom";
import { localZoneLabel } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import { useInvestmentFilters } from "../hooks/useRouteFilters";
import { communeName } from "../data/territory";
import { sumClp } from "../utils/clp";
import { money, registeredDate } from "../utils/format";
import { Badge, DataTable, Dialog, FilteredEmpty, ModuleHeader } from "../components/workspace/Workspace";

import { RecordFilters, RecordPagination } from "../components/registros/RecordQueryControls";
import { recordListing } from "../components/registros/recordListing";

export default function Recursos() {
  const data = usePortfolio();
  const { user } = useAuth();
  const { params, setFilters, resetFilters } = useInvestmentFilters("consulta-recursos");
  const [selection, setSelected] = useState(null);

  const availableKinds = ["recursos", "proyectos"].filter((type) => data[type].length > 0);
  const requestedKind = params.get("vista");
  const kind = ["recursos", "proyectos"].includes(requestedKind) ? requestedKind : availableKinds[0] ?? "recursos";
  const isResource = kind === "recursos";
  const selectedKind = selection?.kind ?? kind;
  const selected = data[selectedKind].find((item) => selection ? item.id === selection.id : String(item.id) === params.get("registro"));
  const closeDetail = () => {
    setSelected(null);
    if (params.has("registro")) setFilters({ registro: null });
  };
  const clearFilters = () => resetFilters({ vista: kind });
  const records = data[kind];
  const { matching, rows, page, pages } = recordListing(records, kind, params, "categoria");
  const amount = isResource ? "monto_asignado" : "presupuesto";
  const total = sumClp(matching, amount);
  const currentTotal = sumClp(matching.filter((item) => item.estado !== "Cancelado"), amount);
  const tabUrl = (value) => {
    const next = new URLSearchParams(params);
    next.set("vista", value);
    for (const key of ["pagina", "estado", "zona", "registro"]) next.delete(key);
    return `?${next}`;
  };
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Consulta territorial" title="Recursos y proyectos" />
    <nav className="ws-tabs" aria-label="Tipo de consulta">
      <Link to={tabUrl("recursos")} aria-current={isResource ? "page" : undefined}>Recursos</Link>
      <Link to={tabUrl("proyectos")} aria-current={!isResource ? "page" : undefined}>Proyectos</Link>
    </nav>
    {records.length > 0 && <RecordFilters {...{ kind, records, params, setFilters, clearFilters }} areas={data.areas} zonas={data.zonas} areaKey="categoria" showZone />}
    {matching.length > 0 && <p className="ws-summary" role="status">{matching.length} de {records.length} registros
      {currentTotal > 0 && <> · {isResource ? "Monto vigente" : "Presupuesto vigente"} <strong>{money.format(currentTotal)}</strong></>}
      {currentTotal !== total && <> · Total histórico de la selección <strong>{money.format(total)}</strong></>}
    </p>}
    <DataTable caption={isResource ? "Recursos territoriales" : "Proyectos municipales"} rows={rows} empty={!data.portfolioLoading && !data.portfolioError && (
      records.length ? <FilteredEmpty onClear={clearFilters} />
        : <p className="ws-empty" role="status">{isResource ? "Todavía no hay recursos registrados." : "Todavía no hay proyectos registrados."}</p>
    )} columns={[
      { label: isResource ? "Recurso" : "Proyecto", render: (item) => <strong>{item.nombre}</strong> },
      { label: "Comuna", render: (item) => communeName(item.comunaId) },
      { label: "Área", render: (item) => <AreaLabel areas={data.areas} id={item.categoria_id} subareaId={item.subareaId} /> },
      ...(isResource ? [{ label: "Zona", render: (item) => localZoneLabel(item.zona_id, data.zonas) }] : []),
      { label: "Año", render: (item) => item.anio },
      { label: "Fecha de registro", render: (item) => registeredDate(item.creadoEn) },
      { label: "Prioridad", render: (item) => <Badge value={item.prioridad} /> },
      { label: isResource ? "Monto asignado" : "Presupuesto", numeric: true, render: (item) => <span className="ws-money">{money.format(isResource ? item.monto_asignado : item.presupuesto)}</span> },
      { label: "Estado", render: (item) => <Badge value={item.estado} /> },
      { label: "Detalle", sticky: true, render: (item) => <button type="button" className="ws-button ws-secondary" aria-haspopup="dialog" aria-label={`Ver detalle de ${item.nombre}`} onClick={() => setSelected({ id: item.id, kind })}><Eye size={15} aria-hidden="true" />Detalle</button> },
    ]} />
    <RecordPagination {...{ page, pages }} onPage={(value) => setFilters({ pagina: value === 1 ? null : value })} />
    {selected && <Dialog title={selectedKind === "recursos" ? "Detalle del recurso" : "Detalle del proyecto"} onClose={closeDetail}>
      <RecordDetails item={selected} kind={selectedKind} areas={data.areas} zonas={data.zonas} />
      <div className="ws-actions"><RecordHistoryLink user={user} kind={selectedKind} item={selected} /><button type="button" className="ws-button ws-secondary" onClick={closeDetail}>Cerrar detalle</button></div>
    </Dialog>}
  </section>;
}
