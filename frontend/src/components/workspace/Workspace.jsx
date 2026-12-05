import { useId } from "react";
import { X } from "lucide-react";
import DialogBase from "./DialogBase";
import "./Workspace.css";

export function ModuleHeader({ eyebrow, title, description, children }) {
  return <header className="ws-heading"><div>{eyebrow && <p className="ws-eyebrow">{eyebrow}</p>}<h1>{title}</h1><p>{description}</p></div><div className="ws-heading-actions">{children}</div></header>;
}

export function Badge({ value }) {
  const tone = ["Alta", "Pendiente", "Suspendido"].includes(value) ? "warning" : ["Cancelado", "Rechazada", "Inactiva"].includes(value) ? "muted" : "positive";
  return <span className={`ws-badge ws-badge-${tone}`}>{value}</span>;
}

export function AreaLabel({ areas, id }) {
  const area = areas.find((item) => item.id === Number(id));
  return <span className="ws-area"><i aria-hidden="true" style={{ backgroundColor: area?.color ?? "#64748b" }} />{area?.nombre ?? "Sin área"}</span>;
}

export function Filters({ params, setFilter, clearFilters, fields, searchLabel = "Buscar por nombre", children }) {
  return <form className="ws-filters" onSubmit={(event) => event.preventDefault()} aria-label="Filtros del listado">
    <label className="ws-search">{searchLabel}<input type="search" placeholder="Escribe para buscar…" value={params.get("buscar") ?? ""} onChange={(event) => setFilter("buscar", event.target.value)} /></label>
    {fields.map(({ name, label, options }) => <label key={name}>{label}<select value={params.get(name) ?? ""} onChange={(event) => setFilter(name, event.target.value)}><option value="">Todas las opciones</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>)}
    {children}
    <button type="button" className="ws-button ws-secondary" onClick={clearFilters}>Limpiar</button>
  </form>;
}

export function FilteredEmpty({ onClear }) {
  return <p className="ws-empty" role="status">No hay coincidencias. <button className="ws-text-button" type="button" onClick={onClear}>Limpiar filtros</button></p>;
}

export function DataTable({ columns, rows, caption, empty = null }) {
  if (!rows.length) return empty;

  return <div className="ws-table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table className="ws-table"><caption className="sr-only">{caption}</caption><thead><tr>{columns.map((column) => <th scope="col" key={column.label}>{column.label}</th>)}</tr></thead><tbody>
      {rows.map((row) => <tr key={row.key ?? row.id}>{columns.map((column) => <td key={column.label} data-label={column.label}>{column.render(row)}</td>)}</tr>)}
    </tbody></table>
  </div>;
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
