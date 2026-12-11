const polygonsOf = (geometry) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
const point = (value) => Array.isArray(value) && value.length === 2
  && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 && Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;

function polygonShape(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates) || Object.hasOwn(geometry, "crs")) return false;
  const polygons = polygonsOf(geometry);
  return ["Polygon", "MultiPolygon"].includes(geometry.type) && polygons.length > 0
    && polygons.every((polygon) => Array.isArray(polygon) && polygon.length > 0
      && polygon.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(point)));
}

module.exports = { point, polygonsOf, polygonShape };
