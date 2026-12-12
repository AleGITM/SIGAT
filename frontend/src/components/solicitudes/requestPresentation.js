import { localZoneLabel } from "../../services/localZones";
import { communeName } from "../../data/territory";
import { calendarDate, money } from "../../utils/format";

const date = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Santiago",
});

export const requestDate = (value) => date.format(new Date(value));

export function requestValue(name, value, { areas, zonas }) {
  if (name === "zona_id") return localZoneLabel(value, zonas);
  if (name === "fechaAsignacion" || name === "fechaPresupuestaria") return value ? calendarDate(value) : "Sin fecha registrada";
  if (value == null || value === "") return "Sin valor";
  if (name === "fechaInicio" || name === "fechaTermino") return calendarDate(value);
  if (name === "comunaId") return communeName(value);
  if (name === "categoria_id") return areas.find((item) => item.id === value)?.nombre ?? value;
  if (name === "subareaId") return areas.flatMap((item) => item.subareas).find((item) => item.id === value)?.nombre ?? value;
  if (name === "monto_asignado" || name === "presupuesto") return money.format(value);
  if (name === "ubicacion") return [value.coordinates?.join(", "), value.verificada ? "Verificada" : "Por verificar", value.fuente].filter(Boolean).join(" · ");
  return String(value);
}
