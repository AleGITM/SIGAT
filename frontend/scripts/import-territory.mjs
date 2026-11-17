import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

// Conversión reproducible sin red ni dependencias extra. Se conservan los
// vértices y puntos originales; no hay geocodificación ni centroides calculados.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, "src/data/territory");
const read = (name) => JSON.parse(fs.readFileSync(path.join(folder, "sources", name), "utf8"));
const sha256 = (name) => crypto.createHash("sha256").update(fs.readFileSync(path.join(folder, "sources", name))).digest("hex");
const sources = {
  buildings: { label: "SUBDERE · Municipios (edificios consistoriales)", url: "https://geoportal.cl/index.php/geoportal/catalog/35603/municipios", download: "https://geoportal.cl/geoportal/catalog/download/6355033d-109f-3776-9178-bf608ea04a89", publishedAt: "2020-04-28", sha256: sha256("municipios-subdere.zip") },
  boundaries: { label: "SMA · Límites comunales DPA 2023", url: "https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/Limites/MapServer/2", referenceYear: 2023, sha256: sha256("comunas-sma.json") },
  contacts: { label: "Consejo para la Transparencia · Directorio institucional", url: "https://consejotransparencia.cl/transparencia_activa/paginacontingenciaportal/listaorganismos.html" },
};
const raw = read("comunas-sma.json");
function readBuildingPoints() {
  const dir = path.join(folder, "sources/municipios-subdere");
  const filename = fs.readdirSync(dir).find((name) => name.endsWith(".dbf")).slice(0, -4);
  if (!fs.readFileSync(path.join(dir, `${filename}.prj`), "utf8").includes('AUTHORITY["EPSG","4326"]')) throw new Error("CRS municipal no verificado como WGS84");
  const dbf = fs.readFileSync(path.join(dir, `${filename}.dbf`));
  const shp = fs.readFileSync(path.join(dir, `${filename}.shp`));
  const count = dbf.readUInt32LE(4), header = dbf.readUInt16LE(8), length = dbf.readUInt16LE(10);
  const fields = [];
  let offset = 1;
  for (let i = 32; dbf[i] !== 13; i += 32) {
    const size = dbf[i + 16];
    fields.push({ name: dbf.subarray(i, i + 11).toString().replace(/\0.*/, ""), size, offset });
    offset += size;
  }
  const rows = [];
  let pos = 100;
  for (let i = 0; i < count; i++) {
    const row = {};
    for (const field of fields) row[field.name] = dbf.subarray(header + i * length + field.offset, header + i * length + field.offset + field.size).toString("utf8").trim();
    const bytes = shp.readInt32BE(pos + 4) * 2;
    if (row.COD_REG === "06") {
      if (shp.readInt32LE(pos + 8) !== 1) throw new Error("La geometría municipal debe ser un punto fuente");
      row.coordinates = [shp.readDoubleLE(pos + 12), shp.readDoubleLE(pos + 20)];
      rows.push(row);
    }
    pos += bytes + 8;
  }
  return rows;
}
const buildings = readBuildingPoints();
fs.writeFileSync(path.join(folder, "sources/municipios-ohiggins.json"), JSON.stringify(buildings, null, 2));
const contacts = read("contactos-cplt.json");
const sinim = read("fichas-sinim.json");
const photos = read("photos.json");
if (raw.features.length !== 33 || buildings.length !== 33) throw new Error("Cobertura territorial incompleta");

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const signedArea = (ring) => ring.reduce((sum, point, i) => {
  const next = ring[(i + 1) % ring.length];
  return sum + point[0] * next[1] - next[0] * point[1];
}, 0) / 2;

const features = raw.features.map(({ attributes: p, geometry }) => {
  // Esri: exterior horario, huecos antihorarios. RFC 7946: sentido inverso.
  const shells = geometry.rings.filter((ring) => signedArea(ring) < 0).map((ring) => [ring.toReversed()]);
  for (const hole of geometry.rings.filter((ring) => signedArea(ring) >= 0)) {
    const shell = shells.find((polygon) => inRing(hole[0], polygon[0]));
    if (!shell) throw new Error(`Hueco sin exterior: ${p.CUT_COM}`);
    shell.push(hole.toReversed());
  }
  if (!shells.length) throw new Error(`Geometría inválida: ${p.CUT_COM}`);
  return { type: "Feature", properties: { codigo: p.CUT_COM, nombre: p.COMUNA, provincia: p.PROVINCIA }, geometry: shells.length === 1 ? { type: "Polygon", coordinates: shells[0] } : { type: "MultiPolygon", coordinates: shells } };
}).sort((a, b) => a.properties.codigo.localeCompare(b.properties.codigo));
const bbox = [Infinity, Infinity, -Infinity, -Infinity];
for (const item of raw.features) for (const ring of item.geometry.rings) for (const [x, y] of ring) {
  bbox[0] = Math.min(bbox[0], x); bbox[1] = Math.min(bbox[1], y); bbox[2] = Math.max(bbox[2], x); bbox[3] = Math.max(bbox[3], y);
}
const conflicts = {
  "06106": "La dirección de Graneros en el directorio institucional difiere de la capa municipal. No se reutilizó el mapa de una feria presente en su sitio web.",
  "06115": "La dirección de Rengo en CPLT y en su sitio municipal (José Bisquert 262) difiere de Urriola 26 en la capa de SUBDERE.",
  "06305": "La dirección de Nancagua en CPLT (José Domingo Jaramillo 99) difiere de Armando Jaramillo 21 en la capa de SUBDERE.",
};
const catalog = features.map((feature) => {
  const id = feature.properties.codigo;
  const building = buildings.find((item) => item.CUT_2018 === id);
  if (!building) throw new Error(`Municipio sin punto fuente: ${id}`);
  const rings = raw.features.find((item) => item.attributes.CUT_COM === id).geometry.rings;
  if (!rings.reduce((inside, ring) => inside !== inRing(building.coordinates, ring), false)) throw new Error(`Punto fuera de comuna: ${id}`);
  const contactEntry = contacts.data.find((item) => item.code === id);
  const contact = contactEntry?.row;
  const contactSource = contactEntry?.source ?? sources.contacts.url;
  const ficha = sinim.find((item) => item.code === id);
  const value = (label) => ficha?.fields.find((item) => item.label === label);
  const web = value("Web:")?.href?.trim();
  const photo = photos.find((item) => item.code === id) ?? null;
  return {
    id, nombre: feature.properties.nombre, provincia: feature.properties.provincia, regionId: "06",
    aliases: id === "06204" ? ["Marchigüe", "Marchigue"] : [],
    municipalidad: id === "06204" ? `Municipalidad de ${feature.properties.nombre}` : contact?.[0] ?? `Municipalidad de ${feature.properties.nombre}`,
    direccion: { valor: contact?.[1] || building.DIRECCION, fuente: contact?.[1] ? contactSource : sources.buildings.url },
    telefono: { valor: contact?.[2] || value("Teléfono:")?.value || null, fuente: contact?.[2] ? contactSource : ficha.source, ambito: contact?.[2] ? "Directorio de Transparencia" : "Directorio SINIM" },
    correo: { valor: contact?.[3] || value("Email:")?.value || null, fuente: contact?.[3] ? contactSource : ficha.source, ambito: contact?.[3] ? "Transparencia" : "Contacto publicado por SINIM" },
    sitioWeb: { valor: web && /^https?:\/\//i.test(web) ? web : null, fuente: ficha.source },
    edificio: {
      tipo: "edificio-municipal", estado: conflicts[id] ? "pendiente" : "verificado-en-fuente",
      coordinates: conflicts[id] ? null : building.coordinates,
      fuente: sources.buildings.url, sourceRecordId: building.OBJECTID,
      fechaFuente: sources.buildings.publishedAt, revisadoEl: "2026-11-16",
      observacion: conflicts[id] ?? "Punto de edificio consistorial publicado por SUBDERE. La consulta de la fuente no acredita una inspección en terreno ni la vigencia actual de la sede.",
      ...(conflicts[id] ? { referenciaHistorica: { coordinates: building.coordinates, direccion: building.DIRECCION } } : {}),
    },
    fotografia: photo ? { ...photo, original: photo.original.split("?")[0], changes: "Miniatura de Wikimedia; presentación circular mediante CSS en el marcador." } : null,
  };
});
fs.mkdirSync(path.join(root, "public/territory"), { recursive: true });
fs.writeFileSync(path.join(root, "public/territory/ohiggins-comunas.geojson"), JSON.stringify({ type: "FeatureCollection", bbox, features }));
fs.writeFileSync(path.join(folder, "municipalities.json"), JSON.stringify(catalog, null, 2) + "\n");
fs.writeFileSync(path.join(folder, "metadata.json"), JSON.stringify({ regionId: "06", region: "Región del Libertador General Bernardo O'Higgins", checkedAt: "2026-11-16", bbox, sources, counts: { comunas: catalog.length, marcadores: catalog.filter((item) => item.edificio.coordinates).length, fotografias: catalog.filter((item) => item.fotografia).length, telefonos: catalog.filter((item) => item.telefono.valor).length, correos: catalog.filter((item) => item.correo.valor).length, sitiosWeb: catalog.filter((item) => item.sitioWeb.valor).length } }, null, 2) + "\n");
console.log({ records: catalog.length, bbox, pending: Object.keys(conflicts), counts: { photos: photos.length, phone: catalog.filter((item) => item.telefono.valor).length, email: catalog.filter((item) => item.correo.valor).length, sites: catalog.filter((item) => item.sitioWeb.valor).length } });
