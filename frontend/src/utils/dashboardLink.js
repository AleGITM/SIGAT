export function dashboardLink({ comuna, area, anio, zoneId } = {}) {
  const params = new URLSearchParams();
  if (comuna) params.set("comuna", comuna);
  if (area) params.set("area", area);
  if (anio) params.set("anio", anio);
  if (zoneId) params.set("analisis", zoneId);
  params.set("origen", "mapa");
  return `/?${params}`;
}
