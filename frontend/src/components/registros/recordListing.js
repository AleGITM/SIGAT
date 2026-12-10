import { localZoneKey } from "../../services/localZones.js";
import { prioridades } from "../../data/recordCatalog.js";
import { communeName, municipalityName } from "../../data/territory.js";
import { normalizeText } from "../../utils/normalizeText.js";

const communeOrder = new Intl.Collator("es-CL", { sensitivity: "base", numeric: true });
const priorityOrder = new Map(prioridades.map((priority, index) => [priority, index]));
const pageSize = 20;

export const defaultRecordOrder = "fecha";
export const recordOrderOptions = [
  { value: defaultRecordOrder, label: "Fecha de registro, más reciente primero" },
  { value: "fecha-asc", label: "Fecha de registro, más antigua primero" },
  { value: "comuna", label: "Comuna, orden alfabético" },
  { value: "prioridad", label: "Prioridad, de alta a baja" },
  { value: "monto", label: "Monto, de mayor a menor" },
  { value: "monto-asc", label: "Monto, de menor a mayor" },
];

export function selectedRecordOrder(params) {
  const value = params.get("orden");
  return recordOrderOptions.some((option) => option.value === value) ? value : defaultRecordOrder;
}

function compareDates(a, b, oldestFirst = false) {
  const left = Date.parse(a.creadoEn);
  const right = Date.parse(b.creadoEn);
  if (Number.isNaN(left)) return Number(!Number.isNaN(right));
  if (Number.isNaN(right)) return -1;
  return oldestFirst ? left - right : right - left;
}

const priorityRank = (priority) => priorityOrder.get(priority) ?? prioridades.length;

export function recordListing(records, kind, params, areaKey) {
  const query = normalizeText(params.get("buscar"));
  const filters = [
    ["comuna", "comunaId"], [areaKey, "categoria_id"], ["subarea", "subareaId"],
    ["prioridad", "prioridad"], ["estado", "estado"], ["anio", "anio"],
  ];
  const amount = kind === "recursos" ? "monto_asignado" : "presupuesto";
  const orders = {
    "fecha-asc": (a, b) => compareDates(a, b, true),
    comuna: (a, b) => communeOrder.compare(communeName(a.comunaId), communeName(b.comunaId)),
    prioridad: (a, b) => priorityRank(a.prioridad) - priorityRank(b.prioridad),
    monto: (a, b) => b[amount] - a[amount],
    "monto-asc": (a, b) => a[amount] - b[amount],
  };
  const compare = orders[selectedRecordOrder(params)];
  const matching = records.filter((item) =>
    (!query || normalizeText(`${item.nombre} ${item.descripcion ?? ""} ${municipalityName(item.comunaId)}`).includes(query))
    && (kind !== "recursos" || !params.get("zona") || params.get("zona") === localZoneKey(item.zona_id))
    && filters.every(([key, column]) => !params.get(key) || params.get(key) === String(item[column])));
  matching.sort((a, b) => compare?.(a, b) || compareDates(a, b) || a.id - b.id);
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const requested = Number(params.get("pagina"));
  const page = Number.isSafeInteger(requested) ? Math.min(pages, Math.max(1, requested)) : 1;
  return { matching, page, pages, rows: matching.slice((page - 1) * pageSize, page * pageSize) };
}
