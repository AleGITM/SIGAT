export function validCoordinates(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && value[0] >= -180 && value[0] <= 180 && value[1] >= -90 && value[1] <= 90;
}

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

export const maxPolygonCoordinates = 5000;

export function polygonCoordinateCount(geometry) {
  return geometry.coordinates.reduce((total, ring) => total + ring.length, 0);
}

const crossProduct = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const overlaps = (a, b, c, d) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d));

function intersects(a, b, c, d) {
  if (!overlaps(a[0], b[0], c[0], d[0]) || !overlaps(a[1], b[1], c[1], d[1])) return false;
  return Math.sign(crossProduct(a, b, c)) * Math.sign(crossProduct(a, b, d)) <= 0
    && Math.sign(crossProduct(c, d, a)) * Math.sign(crossProduct(c, d, b)) <= 0;
}

function simpleRing(ring) {
  const size = ring.length - 1;
  const seen = new Set();
  let area = 0;
  for (let index = 0; index < size; index++) {
    const a = ring[index], b = ring[index + 1], c = ring[(index + 2) % size];
    const key = a.join(",");
    if (seen.has(key)) return false;
    seen.add(key);
    area += crossProduct(ring[0], a, b);
    // Los lados consecutivos pueden continuar en línea recta, pero no retroceder sobre sí mismos.
    if (crossProduct(a, b, c) === 0 && (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0) return false;
    for (let other = index + 2; other < size; other++) {
      if (index === 0 && other === size - 1) continue;
      if (intersects(a, b, ring[other], ring[other + 1])) return false;
    }
  }
  return area !== 0;
}

export function validateTemporaryPolygon(geometry, bounds) {
  if (geometry?.type !== "Polygon" || Object.hasOwn(geometry, "crs") || !Array.isArray(geometry.coordinates)
      || !geometry.coordinates.length) return false;
  let vertices = 0;
  return geometry.coordinates.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4) return false;
    vertices += ring.length;
    if (vertices > maxPolygonCoordinates || JSON.stringify(ring[0]) !== JSON.stringify(ring.at(-1))) return false;
    return ring.every((point) => validCoordinates(point) && point[0] >= bounds[0][1] && point[0] <= bounds[1][1]
      && point[1] >= bounds[0][0] && point[1] <= bounds[1][0]) && simpleRing(ring);
    // Los anillos múltiples se comprueban definitivamente en PostGIS al confirmar.
  });
}

// Mismo radio terrestre que Leaflet. El servidor mide el polígono resultante.
export function circlePolygon([longitude, latitude], radius) {
  const radians = Math.PI / 180;
  const lat = latitude * radians;
  const delta = radius / 6371000;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinDelta = Math.sin(delta);
  const cosDelta = Math.cos(delta);
  const ring = Array.from({ length: 128 }, (_, index) => {
    const bearing = index * Math.PI / 64;
    const pointLat = Math.asin(sinLat * cosDelta + cosLat * sinDelta * Math.cos(bearing));
    const pointLon = longitude + Math.atan2(Math.sin(bearing) * sinDelta * cosLat,
      cosDelta - sinLat * Math.sin(pointLat)) / radians;
    return [pointLon, pointLat / radians];
  });
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}
