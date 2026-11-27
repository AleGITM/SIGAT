import { money } from "../../utils/format";
import { communeName, municipalityName } from "../../data/territory";
import { AreaLabel, Badge } from "../workspace/Workspace";

export default function RecordDetails({ item, kind, areas, zonas }) {
  return <dl className="ws-details">
    <dt>Nombre</dt><dd>{item.nombre}</dd><dt>Descripción</dt><dd>{item.descripcion || "Sin descripción"}</dd>
    <dt>Municipalidad</dt><dd>{municipalityName(item.comunaId)}</dd><dt>Comuna</dt><dd>{communeName(item.comunaId)}</dd>
    <dt>Área</dt><dd><AreaLabel areas={areas} id={item.categoria_id} /></dd>
    <dt>Subárea</dt><dd>{areas.find((area) => area.id === item.categoria_id)?.subareas.find((subarea) => subarea.id === item.subareaId)?.nombre ?? "Sin subárea"}</dd>
    {kind === "recursos" && <><dt>Zona</dt><dd>{zonas.find((zona) => zona.id === item.zona_id)?.nombre ?? "Sin zona"}</dd></>}
    <dt>Año</dt><dd>{item.anio}</dd><dt>{kind === "recursos" ? "Monto asignado" : "Presupuesto"}</dt><dd>{money.format(kind === "recursos" ? item.monto_asignado : item.presupuesto)}</dd>
    <dt>Prioridad</dt><dd><Badge value={item.prioridad} /></dd><dt>Estado</dt><dd><Badge value={item.estado} /></dd>
  </dl>;
}
