import { Construction, GraduationCap, HandHeart, HeartPulse, Layers, Leaf, ShieldCheck, Trees, Trophy } from "lucide-react";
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

export function AreaLabel({ area, areas, id }) {
  const entry = area ?? areas?.find((item) => String(item.id) === String(id));
  return <span className="area-label"><AreaIcon area={entry} />{entry?.nombre ?? "Sin área"}</span>;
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

export function AreaLegend({ areas }) {
  if (areas.length === 0) return null;
  return <ul className="area-legend" aria-label="Áreas de inversión representadas">
    {areas.map((area) => <li key={area.id}><AreaLabel area={area} /></li>)}
  </ul>;
}
