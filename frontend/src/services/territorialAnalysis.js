import { getRecordPoint, municipalities, regionBounds, validCoordinates } from "../data/territory.js";

export function geometryBounds(collection) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const scan = (coordinates) => {
    if (typeof coordinates[0] === "number") {
      box[0] = Math.min(box[0], coordinates[0]); box[1] = Math.min(box[1], coordinates[1]);
      box[2] = Math.max(box[2], coordinates[0]); box[3] = Math.max(box[3], coordinates[1]);
    } else coordinates.forEach(scan);
  };
  collection.features.forEach((feature) => scan(feature.geometry.coordinates));
  return [[box[1], box[0]], [box[3], box[2]]];
}

// Mismo encuadre Web Mercator que las teselas de Leaflet. Se redondea hacia
// abajo para conservar la región completa y se recalcula con el tamaño real.
export function regionMinZoom(bounds, width, height, padding = 24, snap = 0.25) {
  const [[south, west], [north, east]] = bounds;
  const mercator = (latitude) => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
  const x = (east - west) / 360;
  const y = (mercator(north) - mercator(south)) / (2 * Math.PI);
  const scale = Math.min(Math.max(1, width - padding * 2) / (256 * x), Math.max(1, height - padding * 2) / (256 * y));
  return Math.max(0, Math.min(19, Math.floor(Math.log2(scale) / snap) * snap));
}

function onSegment([x, y], [ax, ay], [bx, by]) {
  const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
  return Math.abs(cross) < 1e-10 && x >= Math.min(ax, bx) - 1e-10 && x <= Math.max(ax, bx) + 1e-10 && y >= Math.min(ay, by) - 1e-10 && y <= Math.max(ay, by) + 1e-10;
}

export function pointInRing(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (onSegment(point, ring[j], ring[i])) return true;
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInGeometry(point, geometry) {
  if (!validCoordinates(point) || !geometry) return false;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.some((polygon) => pointInRing(point, polygon[0]) && !polygon.slice(1).some((hole) => pointInRing(point, hole)));
}

export function validateTemporaryPolygon(geometry) {
  if (geometry?.type !== "Polygon" || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) return false;
  let vertices = 0;
  return geometry.coordinates.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4) return false;
    vertices += ring.length;
    if (vertices > 5000 || JSON.stringify(ring[0]) !== JSON.stringify(ring.at(-1))) return false;
    const area = ring.slice(1).reduce((sum, point, index) => sum + ring[index][0] * point[1] - point[0] * ring[index][1], 0);
    if (!Number.isFinite(area) || Math.abs(area) < 1e-12) return false;
    return ring.every((point) => validCoordinates(point) && point[0] >= regionBounds[0][1] && point[0] <= regionBounds[1][1] && point[1] >= regionBounds[0][0] && point[1] <= regionBounds[1][0]);
  });
}

export function territorialRecords(data, { includeCancelled = false } = {}) {
  const codes = new Set(municipalities.map((item) => item.id));
  return [
    ...data.recursos.map((record) => ({ ...record, kind: "recursos", key: `r-${record.id}`, monto: record.monto_asignado })),
    ...data.proyectos.map((record) => ({ ...record, kind: "proyectos", key: `p-${record.id}`, monto: record.presupuesto })),
  ].filter((record) => codes.has(record.comunaId) && (includeCancelled || record.estado !== "Cancelado"));
}

export function recordsInGeometry(records, geometry) {
  return records.filter((record) => {
    const point = getRecordPoint(record);
    return point && pointInGeometry(point, geometry);
  });
}

export function summarizeRecords(records) {
  return ["recursos", "proyectos"].flatMap((kind) => {
    const entries = records.filter((record) => record.kind === kind);
    return entries.length ? [{ kind, count: entries.length, amount: entries.reduce((sum, record) => sum + record.monto, 0) }] : [];
  });
}

export function dashboardLink({ comuna, area, anio, zoneId } = {}) {
  const params = new URLSearchParams();
  if (comuna) params.set("comuna", comuna);
  if (area) params.set("area", area);
  if (anio) params.set("anio", anio);
  if (zoneId) params.set("analisis", zoneId);
  params.set("origen", "mapa");
  return `/?${params}`;
}
