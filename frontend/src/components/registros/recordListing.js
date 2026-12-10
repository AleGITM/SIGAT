import { localZoneKey } from "../../services/localZones.js";
import { municipalityName } from "../../data/territory.js";
import { normalizeText } from "../../utils/normalizeText.js";

const nameOrder = new Intl.Collator("es-CL", { sensitivity: "base", numeric: true });
const pageSize = 20;

export function recordListing(records, kind, params, areaKey) {
  const query = normalizeText(params.get("buscar"));
  const filters = [
    ["comuna", "comunaId"], [areaKey, "categoria_id"], ["subarea", "subareaId"],
    ["prioridad", "prioridad"], ["estado", "estado"], ["anio", "anio"],
  ];
  const amount = kind === "recursos" ? "monto_asignado" : "presupuesto";
  const order = params.get("orden");
  const matching = records.filter((item) =>
    (!query || normalizeText(`${item.nombre} ${item.descripcion ?? ""} ${municipalityName(item.comunaId)}`).includes(query))
    && (kind !== "recursos" || !params.get("zona") || params.get("zona") === localZoneKey(item.zona_id))
    && filters.every(([key, column]) => !params.get(key) || params.get(key) === String(item[column])));
  matching.sort((a, b) => {
    if (order === "fecha") {
      const byDate = (Date.parse(b.creadoEn) || 0) - (Date.parse(a.creadoEn) || 0);
      if (byDate) return byDate;
    }
    if (order === "monto") {
      const byAmount = b[amount] - a[amount];
      if (byAmount) return byAmount;
    }
    return nameOrder.compare(a.nombre, b.nombre) || a.id - b.id;
  });
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const requested = Number(params.get("pagina"));
  const page = Number.isSafeInteger(requested) ? Math.min(pages, Math.max(1, requested)) : 1;
  return { matching, page, pages, rows: matching.slice((page - 1) * pageSize, page * pageSize) };
}
