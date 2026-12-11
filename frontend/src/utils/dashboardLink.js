export function dashboardLink({ comuna, area, anio, zona, tipo, zoneId, comparison } = {}) {
  const params = new URLSearchParams();
  if (comuna) params.set("comuna", comuna);
  if (area) params.set("area", area);
  if (anio) params.set("anio", anio);
  if (zona) params.set("zona", zona);
  if (tipo) params.set("tipo", tipo);
  if (zoneId) params.set("analisis", zoneId);
  if (comparison) params.set("compararSuperficies", "1");
  params.set("origen", "mapa");
  return `/?${params}`;
}
