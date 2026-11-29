import { useEffect } from "react";
import { GeoJSON, MapContainer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function AjustarVista({ feature }) {
  const mapa = useMap();
  useEffect(() => {
    mapa.fitBounds(L.geoJSON(feature).getBounds(), { padding: [24, 24], maxZoom: 14, animate: false });
  }, [mapa, feature]);
  return null;
}

export default function ZonaMapa({ feature, nombre }) {
  return (
    <figure className="zt-map-figure">
      <div className="zt-map" role="region" aria-label={`Mapa del límite censal de ${nombre}`}>
        <MapContainer center={[-34.6, -70.9]} zoom={10} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
          <GeoJSON key={feature.properties.CODIGO_C17} data={feature} style={{ color: "#167d8d", weight: 2, fillColor: "#167d8d", fillOpacity: 0.18 }} />
          <AjustarVista feature={feature} />
        </MapContainer>
      </div>
      <figcaption>Polígono INE · Censo 2017 · Norte arriba. Sin mapa base; puedes ampliar o desplazar el contorno. Límites censales de referencia, sin validez de deslinde legal.</figcaption>
    </figure>
  );
}
