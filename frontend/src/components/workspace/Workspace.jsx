import TerritorialSelect from "../territory/TerritorialSelect";
import { useId, useState } from "react";
import { X, RotateCcw } from "lucide-react";
import { AreaFilter } from "../areas/AreaIdentity";
import DialogBase from "./DialogBase";
import "./Workspace.css";

export function ModuleHeader({ eyebrow, title, description, children }) {
  return <header className="ws-heading"><div>{eyebrow && <p className="ws-eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="ws-heading-actions">{children}</div>}</header>;
}

const badgeTones = {
  Alta: "critical", Media: "warning", Baja: "neutral",
  Pendiente: "warning", Suspendido: "warning", "En formulación": "neutral",
  Cancelado: "critical", Rechazada: "critical", Inactiva: "muted",
};

export function Badge({ value }) {
  const tone = badgeTones[value] ?? "positive";
  return <span className={`ws-badge ws-badge-${tone}`}>{value}</span>;
}

function FilterFields({ fields, params, setFilter }) {
  return fields.map(({ name, label, options, areas, territorial, disabled }) => areas
      ? <AreaFilter key={name} {...{ name, label, areas }} value={params.get(name) ?? ""} onChange={(value) => setFilter(name, value)} />
      : territorial ? <TerritorialSelect key={name} {...{ label, options, name }} value={params.get(name) ?? ""}
          emptyLabel="Todas" onChange={(value) => setFilter(name, value)} />
      : <label key={name}>{label}<select name={name} disabled={disabled} value={params.get(name) ?? ""} onChange={(event) => setFilter(name, event.target.value)}><option value="">Todas</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>);
}

export function Filters({ params, setFilter, clearFilters, fields, searchLabel = "Buscar por nombre", children, advanced }) {
  return <form className={advanced ? "ws-filters ws-filters-expandable" : "ws-filters"} onSubmit={(event) => event.preventDefault()} aria-label="Filtros del listado">
    <label className="ws-search">{searchLabel}<input type="search" value={params.get("buscar") ?? ""} onChange={(event) => setFilter("buscar", event.target.value)} /></label>
    <FilterFields {...{ fields, params, setFilter }} />
    {children}
    <button type="button" className="ws-button ws-secondary" onClick={clearFilters}><RotateCcw size={15} aria-hidden="true" />Limpiar filtros</button>
    {advanced && <details className="ws-advanced-filters">
      <summary>{advanced.label}</summary>
      <div className="ws-advanced-fields">
        <FilterFields fields={advanced.fields} {...{ params, setFilter }} />
        {advanced.children}
      </div>
    </details>}
  </form>;
}

export function FilteredEmpty({ onClear, period }) {
  return <p className="ws-empty" role="status">
    {period ? `No hay inversiones para ${period}.` : "No hay coincidencias."}{" "}
    <button className="ws-text-button" type="button" onClick={onClear}>Limpiar filtros</button>
  </p>;
}

export function DataTable({ columns, rows, caption, empty = null, pageSize }) {
  const [visible, setVisible] = useState(pageSize);
  if (!rows.length) return empty;
  const shown = pageSize ? rows.slice(0, visible) : rows;
  const remaining = rows.length - shown.length;
  const cellClass = (column) => [column.numeric && "ws-num", column.sticky && "ws-sticky-end"].filter(Boolean).join(" ") || undefined;
  return <>
    <div className="ws-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="ws-table" role="table"><caption className="sr-only">{caption}</caption><thead role="rowgroup"><tr role="row">{columns.map((column) => <th role="columnheader" scope="col" key={column.label} className={cellClass(column)}>{column.label}</th>)}</tr></thead><tbody role="rowgroup">
        {shown.map((row) => <tr role="row" key={row.key ?? row.id}>{columns.map((column) => <td role="cell" key={column.label} data-label={column.label} className={cellClass(column)}><div>{column.render(row)}</div></td>)}</tr>)}
      </tbody></table>
    </div>
    {remaining > 0 && <div className="ws-show-more">
      <span role="status">Mostrando {shown.length} de {rows.length}</span>
      <button type="button" className="ws-button ws-secondary" onClick={() => setVisible((count) => count + pageSize)}>
        Mostrar {Math.min(pageSize, remaining)} más
      </button>
    </div>}
  </>;
}

export function Dialog({ title, onClose, size, children }) {
  const titleId = useId();
  return <DialogBase onClose={onClose} titleId={titleId} size={size}>
    <div className="sigat-workspace ws-dialog-content">
      <div className="recurso-modal-header"><h2 id={titleId}>{title}</h2><button type="button" onClick={onClose} aria-label="Cerrar ventana"><X size={20} aria-hidden="true" /></button></div>
      {children}
    </div>
  </DialogBase>;
}
