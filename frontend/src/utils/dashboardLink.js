export function dashboardLink({ comuna, area, anio, zona, tipo, zoneId } = {}) {
  const params = new URLSearchParams();
  if (comuna) params.set("comuna", comuna);
  if (area) params.set("area", area);
  if (anio) params.set("anio", anio);
  if (zona) params.set("zona", zona);
  if (tipo) params.set("tipo", tipo);
  if (zoneId) params.set("analisis", zoneId);
  params.set("origen", "mapa");
  return `/?${params}`;
}
