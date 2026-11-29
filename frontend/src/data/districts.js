import geojsonTexto from "./sanFernandoDistritos.geojson?raw";
import territorio from "./sanFernandoTerritorio.json";

export const districtTypes = { URBANO: "Urbano", RURAL: "Rural", MIXTO: "Mixto" };

export const districts = JSON.parse(geojsonTexto).features.map((feature) => {
  const p = feature.properties;
  return { feature, codigo: p.CODIGO_C17, numero: String(p.COD_DISTRI).padStart(2, "0"), nombre: territorio.nombresDistritos[p.COD_DISTRI], tipo: p.TIPO_DISTR, poblacion: p.T_POB, viviendas: p.T_VIV, area: p.SUPERFICIE__KM2_ };
}).sort((a, b) => a.numero.localeCompare(b.numero));
