import RecordHistoryLink from "../components/registros/RecordHistoryLink";
import { useAuth } from "../context/useAuth";
import RecordDetails from "../components/registros/RecordDetails";
import { useState } from "react";
import { Link } from "react-router-dom";
import { usePortfolio } from "../context/portfolioState";
import useRouteFilters from "../hooks/useRouteFilters";
import { communes, communeName } from "../data/territory";
import { normalizeText } from "../utils/normalizeText";
import { money } from "../utils/format";
import { AreaLabel, Badge, DataTable, Dialog, FilteredEmpty, Filters, ModuleHeader } from "../components/workspace/Workspace";

export default function Recursos() {
  const data = usePortfolio();
  const { user } = useAuth();
  const { params, setFilter, resetFilters } = useRouteFilters("consulta-recursos");
  const [selected, setSelected] = useState(null);
  const availableKinds = ["recursos", "proyectos"].filter((type) => data[type].length > 0);
  const requestedKind = params.get("vista") === "proyectos" ? "proyectos" : "recursos";
  const kind = data[requestedKind].length ? requestedKind : availableKinds[0] ?? requestedKind;
  const isResource = kind === "recursos";
  const clearFilters = () => resetFilters({ vista: kind });
  const rows = data[kind].filter((item) => normalizeText(item.nombre).includes(normalizeText(params.get("buscar")))
    && (!params.get("comuna") || item.comunaId === params.get("comuna"))
    && (!params.get("categoria") || String(item.categoria_id) === params.get("categoria"))
    && (!isResource || !params.get("zona") || String(item.zona_id) === params.get("zona")));
  const amount = isResource ? "monto_asignado" : "presupuesto";
  const total = rows.reduce((sum, item) => sum + item[amount], 0);
  const currentTotal = rows.reduce((sum, item) => item.estado === "Cancelado" ? sum : sum + item[amount], 0);
  const tabUrl = (value) => { const next = new URLSearchParams(params); next.set("vista", value); return `?${next}`; };
  const fields = [
    { name: "comuna", label: "Comuna", options: communes.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "categoria", label: "Área", options: data.areas.map((item) => ({ value: item.id, label: item.nombre })) },
    ...(isResource ? [{ name: "zona", label: "Zona", options: data.zonas.map((item) => ({ value: item.id, label: item.nombre })) }] : []),
  ];
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Consulta territorial" title="Recursos y proyectos" />
    {availableKinds.length > 1 && <nav className="ws-tabs" aria-label="Tipo de consulta">
      <Link to={tabUrl("recursos")} aria-current={isResource ? "page" : undefined}>Recursos</Link>
      <Link to={tabUrl("proyectos")} aria-current={!isResource ? "page" : undefined}>Proyectos</Link>
    </nav>}
    {availableKinds.length > 0 && <Filters {...{ params, setFilter, clearFilters, fields }} searchLabel={isResource ? "Buscar recurso" : "Buscar proyecto"} />}
    {rows.length > 0 && <p className="ws-summary" role="status">{rows.length} {kind}
      {currentTotal > 0 && <> · {isResource ? "Monto vigente" : "Presupuesto vigente"} <strong>{money.format(currentTotal)}</strong></>}
      {currentTotal !== total && <> · Total histórico de la selección <strong>{money.format(total)}</strong></>}
    </p>}
    <DataTable caption={isResource ? "Recursos territoriales" : "Proyectos municipales"} rows={rows} empty={availableKinds.length > 0 && <FilteredEmpty onClear={clearFilters} />} columns={[
      { label: isResource ? "Recurso" : "Proyecto", render: (item) => <strong>{item.nombre}</strong> },
      { label: "Comuna", render: (item) => communeName(item.comunaId) },
      { label: "Área", render: (item) => <AreaLabel areas={data.areas} id={item.categoria_id} /> },
      ...(isResource ? [{ label: "Zona", render: (item) => data.zonas.find((zone) => zone.id === item.zona_id)?.nombre ?? "Sin zona" }] : []),
      { label: "Año", render: (item) => item.anio },
      { label: isResource ? "Monto asignado" : "Presupuesto", render: (item) => <span className="ws-money">{money.format(isResource ? item.monto_asignado : item.presupuesto)}</span> },
      { label: "Estado", render: (item) => <Badge value={item.estado} /> },
      { label: "Detalle", render: (item) => <button type="button" className="ws-button ws-secondary" aria-haspopup="dialog" aria-label={`Ver detalle de ${item.nombre}`} onClick={() => setSelected({ item, kind })}>Ver detalle</button> },
    ]} />
    {selected && <Dialog title={selected.kind === "recursos" ? "Detalle del recurso" : "Detalle del proyecto"} onClose={() => setSelected(null)}>
      <RecordDetails item={selected.item} kind={selected.kind} areas={data.areas} zonas={data.zonas} />
      <div className="ws-actions"><RecordHistoryLink user={user} kind={selected.kind} item={selected.item} /><button type="button" className="ws-button ws-secondary" onClick={() => setSelected(null)}>Cerrar detalle</button></div>
    </Dialog>}
  </section>;
}
