import geojsonTexto from "./sanFernandoDistritos.geojson?raw";
import territorio from "./sanFernandoTerritorio.json";
import demostracion from "./recursosZonasDemo.json";

export const territorialZones = JSON.parse(geojsonTexto).features.map((feature) => {
  const p = feature.properties;
  const recursos = demostracion.recursos.filter((r) => r.distrito === p.CODIGO_C17);
  return { feature, codigo: p.CODIGO_C17, numero: String(p.COD_DISTRI).padStart(2, "0"), nombre: territorio.nombresDistritos[p.COD_DISTRI], tipo: p.TIPO_DISTR, poblacion: p.T_POB, viviendas: p.T_VIV, area: p.SUPERFICIE__KM2_, recursos, monto: recursos.reduce((suma, r) => suma + r.monto, 0) };
}).sort((a, b) => a.numero.localeCompare(b.numero));
