import { api } from "./api";
import { communes } from "../data/territory";
import { normalizeText } from "../utils/normalizeText";

export const districtTypes = { URBANO: "Urbano", RURAL: "Rural", MIXTO: "Mixto" };
export const districtCommunes = communes.map(({ id, nombre }) => ({ value: id, label: nombre }));
export const districtTypeOptions = Object.entries(districtTypes).map(([value, label]) => ({ value, label }));
export const districtSource = "https://censo2024.ine.gob.cl/resultados/";
export const districtManual = "https://storage.googleapis.com/bktdescargascenso2024/Datos_agregados/Manual_uso_cartografia_CPV2024.pdf";

export const canonicalDistrictCode = (code) => code?.replace(/^0(?=\d{6}$)/, "");
export function filterDistricts(records, params) {
  const search = normalizeText(params.get("buscar"));
  const type = params.get("tipo");
  return records.filter(({ nombre, codigo, numero, tipo }) =>
    (!type || tipo === type) && normalizeText(`${nombre} ${numero} ${codigo} ${codigo.padStart(7, "0")}`).includes(search)
  );
}

export function readDistricts({ commune, edition, geometry }, signal) {
  const query = new URLSearchParams({ anio: edition });
  if (commune) query.set("comuna", commune);
  if (geometry) query.set("geometria", "true");
  return api(`/zonas/distritos?${query}`, { signal });
}

export const readDistrict = (code, signal) => api(`/zonas/distritos/${code}?anio=2024`, { signal });
