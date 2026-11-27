import RecordDetails from "../components/registros/RecordDetails";
import { useState } from "react";
import { Link } from "react-router-dom";
import useDemoData from "../hooks/useDemoData";
import useRouteFilters from "../hooks/useRouteFilters";
import { comunasDemo } from "../data/demoData";
import { normalizeText } from "../services/demoStore";
import { communeName, money } from "../services/display";
import { AreaLabel, Badge, DataTable, Dialog, Filters, ModuleHeader } from "../components/workspace/Workspace";

export default function Recursos() {
  const data = useDemoData();
  const { params, setFilter, resetFilters } = useRouteFilters("consulta-recursos");
  const [selected, setSelected] = useState(null);
  const kind = params.get("vista") === "proyectos" ? "proyectos" : "recursos";
  const isResource = kind === "recursos";
  const clearFilters = () => resetFilters({ vista: kind });
  const rows = data[kind].filter((item) => normalizeText(item.nombre).includes(normalizeText(params.get("buscar")))
    && (!params.get("comuna") || item.comunaId === params.get("comuna"))
    && (!params.get("categoria") || String(item.categoria_id) === params.get("categoria"))
    && (!isResource || !params.get("zona") || String(item.zona_id) === params.get("zona")));
  const total = rows.reduce((sum, item) => sum + (isResource ? item.monto_asignado : item.presupuesto), 0);
  const tabUrl = (value) => { const next = new URLSearchParams(params); next.set("vista", value); return `?${next}`; };
  const fields = [
    { name: "comuna", label: "Comuna", options: comunasDemo.map((item) => ({ value: item.id, label: item.nombre })) },
    { name: "categoria", label: "Área", options: data.areas.map((item) => ({ value: item.id, label: item.nombre })) },
    ...(isResource ? [{ name: "zona", label: "Zona", options: data.zonas.map((item) => ({ value: item.id, label: item.nombre })) }] : []),
  ];
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Consulta territorial" title="Recursos y proyectos" description="Explora asignaciones y proyectos por comuna, área y zona. Consulta el detalle sin perder los filtros del listado." />
    <nav className="ws-tabs" aria-label="Tipo de consulta">
      <Link to={tabUrl("recursos")} aria-current={isResource ? "page" : undefined}>Recursos</Link>
      <Link to={tabUrl("proyectos")} aria-current={!isResource ? "page" : undefined}>Proyectos</Link>
    </nav>
    <Filters {...{ params, setFilter, clearFilters, fields }} searchLabel={isResource ? "Buscar recurso" : "Buscar proyecto"} />
    <p className="ws-summary" role="status">{rows.length} {kind} encontrados · {isResource ? "Monto asignado" : "Presupuesto"}: <strong>{money.format(total)}</strong></p>
    <DataTable caption={isResource ? "Recursos territoriales" : "Proyectos municipales"} rows={rows} columns={[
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
      <button type="button" className="ws-button ws-secondary" onClick={() => setSelected(null)}>Cerrar detalle</button>
    </Dialog>}
  </section>;
}
