export function officialSurfaceId(reference) {
  if (!reference || typeof reference !== "object" || Object.keys(reference).length !== 1) return null;
  if (typeof reference?.comuna === "string" && /^06\d{3}$/.test(reference.comuna)) return `oficial-comuna-${reference.comuna}`;
  if (typeof reference?.distrito === "string" && /^6\d{5}$/.test(reference.distrito)) return `oficial-distrito-${reference.distrito}`;
  return null;
}

export const spatialSurface = ({ official, geometry }) => official ?? geometry;
