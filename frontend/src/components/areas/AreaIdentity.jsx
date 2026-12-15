import { Construction, GraduationCap, HandHeart, HeartPulse, Layers, Leaf, ShieldCheck, Trees, Trophy } from "lucide-react";
import { areaSubareas, subareaName } from "../../services/subareas";
import "./AreaIdentity.css";

const iconProps = { size: 17, focusable: false };
const icons = new Map([
  ["Construction", <Construction {...iconProps} />],
  ["GraduationCap", <GraduationCap {...iconProps} />],
  ["HandHeart", <HandHeart {...iconProps} />],
  ["HeartPulse", <HeartPulse {...iconProps} />],
  ["Leaf", <Leaf {...iconProps} />],
  ["ShieldCheck", <ShieldCheck {...iconProps} />],
  ["Trees", <Trees {...iconProps} />],
  ["Trophy", <Trophy {...iconProps} />],
]);

export function AreaIcon({ area }) {
  return <span className="area-icon" style={{ "--area-color": area?.color ?? "#64748b" }} aria-hidden="true">
    {icons.get(area?.icono) ?? <Layers {...iconProps} />}
  </span>;
}

export function AreaLabel({ area, areas, id, subareaId }) {
  const entry = area ?? areas?.find((item) => String(item.id) === String(id));
  return <span className="area-label"><AreaIcon area={entry} /><span className="area-label-text">{entry?.nombre ?? "Sin área"}
    {entry && subareaId && <small><span className="area-label-separator"> · </span>{subareaName([entry], entry.id, subareaId)}</small>}
  </span></span>;
}

// El resumen espacial anual anterior a los filtros de subárea solo devuelve tipo e ID.
export function SpatialAreaLabel({ data, row }) {
  const subareaId = row.subareaId ?? data[row.tipo]?.find((item) => item.id === row.id)?.subareaId;
  return <AreaLabel areas={data.areas} id={row.areaId} subareaId={subareaId} />;
}

export function AreaFilter({ areas, value, onChange, name, label = "Área" }) {
  const selected = areas.find((area) => String(area.id) === String(value));
  return <label>{label}<span className="area-filter">
    {selected && <AreaIcon area={selected} />}
    <select name={name} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Todas las áreas</option>
      {areas.map((area) => <option key={area.id} value={area.id}>{area.nombre}</option>)}
    </select>
  </span></label>;
}

export function InvestmentAreaFilters({ areas, filters, setFilters }) {
  const options = areaSubareas(areas, filters.area);
  return <>
    <AreaFilter areas={areas} value={filters.area ?? ""} name="area"
      onChange={(area) => setFilters({ area, categoria: null, subarea: null })} />
    {options.length > 0 && <label>Subárea
      <select name="subarea" value={filters.subarea ?? ""} onChange={(event) => setFilters({ subarea: event.target.value })}>
        <option value="">Todas las subáreas</option>
        {options.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
    </label>}
  </>;
}

export function AreaLegend({ areas }) {
  if (areas.length === 0) return null;
  return <ul className="area-legend" aria-label="Áreas de inversión representadas">
    {areas.map((area) => <li key={area.id}><AreaLabel area={area} /></li>)}
  </ul>;
}
