import { communes } from "../../data/territory";

let boundaryRequest;
export function loadBoundaries() {
  boundaryRequest ??= fetch(`${import.meta.env.BASE_URL}territory/ohiggins-comunas.geojson`).then((response) => {
    if (!response.ok) throw new Error("No se pudieron cargar los límites comunales.");
    return response.json();
  }).then((data) => {
    const expected = communes.map((item) => item.id).sort().join();
    if (data.type !== "FeatureCollection" || data.features?.length !== 33 || data.features.map((feature) => feature.properties.codigo).sort().join() !== expected) throw new Error("La cobertura comunal no coincide con el catálogo.");
    return data;
  }).catch((error) => { boundaryRequest = null; throw error; });
  return boundaryRequest;
}
