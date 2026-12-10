import { localZoneOptions } from "../../services/localZones";
import { communes } from "../../data/territory";
import { prioridades, estadosProyecto } from "../../data/recordCatalog";
import { Filters } from "../workspace/Workspace";

const options = (values) => values.map((value) => ({ value, label: value }));
const catalog = (items) => items.map((item) => ({ value: item.id, label: item.nombre }));

export function RecordFilters({ kind, records, areas, zonas = [], params, setFilters, clearFilters, areaKey, showZone }) {
  const area = areas.find((entry) => String(entry.id) === params.get(areaKey));
  const resource = kind === "recursos";
  const years = [...new Set(records.map((item) => item.anio))].sort((a, b) => b - a);
  const fields = [
    { name: "comuna", label: "Comuna", options: catalog(communes) },
    { name: areaKey, label: "Área", areas },
    ...(area ? [{ name: "subarea", label: "Subárea", options: catalog(area.subareas) }] : []),
    { name: "prioridad", label: "Prioridad del registro", options: options(prioridades) },
    { name: "estado", label: "Estado", options: options(resource ? ["Activo", "Cancelado"] : [...estadosProyecto, "Cancelado"]) },
    { name: "anio", label: "Año presupuestario", options: options(years) },
    ...(resource && showZone ? [{ name: "zona", label: "Zona", options: localZoneOptions(zonas) }] : []),
  ];
  const orders = [{ value: "fecha", label: "Fecha de registro, más reciente primero" }, { value: "monto", label: "Monto, mayor a menor" }];
  const labels = new Map([["buscar", "Búsqueda"], ["orden", "Orden"], ["subarea", "Subárea"], ...fields.map((field) => [field.name, field.label])]);
  const active = [...labels].filter(([key]) => params.get(key));
  const setFilter = (key, value) => setFilters({ [key]: value, pagina: null, ...(key === areaKey && { subarea: null }) });
  return <>
    <Filters {...{ params, setFilter, clearFilters, fields }} searchLabel="Buscar por nombre o descripción">
      <label>Ordenar por<select value={params.get("orden") ?? ""} onChange={(event) => setFilter("orden", event.target.value)}>
        <option value="">Nombre, de A a Z</option>{orders.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </Filters>
    {active.length > 0 && <div className="ws-actions" aria-label="Quitar filtros individuales">
      {active.map(([key, label]) => <button type="button" className="ws-button ws-secondary" key={key} onClick={() => setFilter(key, null)}>Quitar {label.toLowerCase()}</button>)}
    </div>}
  </>;
}

export function RecordPagination({ page, pages, onPage }) {
  if (pages < 2) return null;
  return <nav className="ws-actions ws-pagination" aria-label="Paginación de registros">
    <button type="button" className="ws-button ws-secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>Anterior</button>
    <span role="status">Página {page} de {pages}</span>
    <button type="button" className="ws-button ws-secondary" disabled={page === pages} onClick={() => onPage(page + 1)}>Siguiente</button>
  </nav>;
}
