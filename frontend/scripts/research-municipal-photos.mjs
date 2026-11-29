import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "src/data/territory/municipalities.json"), "utf8"));
const output = path.join(root, "src/data/territory/sources/photo-research.json");
const clean = (value = "") => value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const findings = [];

async function commons(query) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrsearch: query, gsrlimit: "10", prop: "imageinfo|categories", cllimit: "20", iiprop: "url|extmetadata", iiurlwidth: "330" });
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Commons ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error.info);
  return Object.values(data.query?.pages ?? {}).map((page) => {
    const info = page.imageinfo?.[0], meta = info?.extmetadata;
    return { title: page.title, source: info?.descriptionurl, original: info?.url?.split("?")[0], thumb: info?.thumburl, author: clean(meta?.Artist?.value), license: meta?.LicenseShortName?.value, licenseUrl: meta?.LicenseUrl?.value, description: clean(meta?.ImageDescription?.value), date: clean(meta?.DateTimeOriginal?.value), categories: page.categories?.map((item) => item.title) ?? [] };
  });
}

async function investigate(municipality) {
  const queries = [`intitle:municipalidad "${municipality.nombre}"`, `"${municipality.nombre}" (intitle:consistorial OR intitle:fachada OR intitle:alcaldía OR intitle:ayuntamiento)`];
  const result = { code: municipality.id, name: municipality.nombre, checkedAt: "2026-11-16", queries, candidates: [], officialSite: null, decision: "pending-review" };
  for (const query of queries) {
    try { result.candidates.push(...await commons(query)); }
    catch (error) { result.errors ??= []; result.errors.push(error.message); }
  }
  result.candidates = [...new Map(result.candidates.map((item) => [item.title, item])).values()];
  const official = municipality.sitioWeb.valor;
  try {
    const response = await fetch(official.replace(/^http:/i, "https:"), { signal: AbortSignal.timeout(9000) });
    const html = (await response.text()).slice(0, 600000);
    const matches = [...html.matchAll(/(?:src|href)=["']([^"']*(?:consistorial|fachada|municipalidad|edificio)[^"']*\.(?:jpg|jpeg|png|webp)[^"']*)["']/gi)].map((match) => new URL(match[1], response.url).href);
    result.officialSite = { url: official, resolvedUrl: response.url, status: response.status, candidateImages: [...new Set(matches)].slice(0, 12), licenseNotice: clean(html.match(/.{0,60}(?:creative commons|CC BY|derechos reservados|copyright|licencia de uso).{0,120}/i)?.[0] ?? "Sin autorización explícita de reutilización identificada en la portada"), reusableWithoutFurtherPermission: false };
  } catch (error) { result.officialSite = { url: official, error: error.message, reusableWithoutFurtherPermission: false }; }
  return result;
}

for (let offset = 0; offset < catalog.length; offset += 2) {
  const batch = await Promise.all(catalog.slice(offset, offset + 2).map(investigate));
  findings.push(...batch);
  fs.writeFileSync(output, JSON.stringify(findings, null, 2) + "\n");
  console.log(`Revisadas ${findings.length}/${catalog.length}: ${batch.map((item) => `${item.name} (${item.candidates.length})`).join(", ")}`);
}
