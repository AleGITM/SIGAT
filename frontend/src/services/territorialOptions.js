import { communes } from "../data/territory.js";
import { normalizeText } from "../utils/normalizeText.js";

export function municipalityOptions(records) {
  return records.map(({ id, nombre, municipalidad, aliases }) => ({
    value: id, label: nombre, code: id, search: [municipalidad, ...(aliases ?? [])].filter(Boolean).join(" "),
  }));
}

export const provinces = [...new Map(communes.map((c) => [c.id.slice(0, 3), c.provincia]))];
export const communeOptions = municipalityOptions(communes);

export function districtOptions(records) {
  return records.map(({ codigo, nombre, numero }) => ({
    value: codigo, label: nombre, code: codigo, search: `${codigo.padStart(7, "0")} ${numero ?? ""}`,
  }));
}

export function matchingTerritories(options, search) {
  const terms = normalizeText(search).split(/\s+/).filter(Boolean);
  if (!terms.length) return options;
  return options.filter(({ label, value, code, search: aliases }) => {
    const words = normalizeText([label, value, code, aliases].filter(Boolean).join(" "));
    return terms.every((term) => words.includes(term));
  });
}
