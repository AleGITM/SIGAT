import { useEffect } from "react";
import { GeoJSON, MapContainer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import MapAccessibility from "../territory/MapAccessibility";
import "leaflet/dist/leaflet.css";

function AjustarVista({ distritos }) {
  const mapa = useMap();
  useEffect(() => {
    const limites = L.latLngBounds([]);
    for (const { geometry } of distritos) limites.extend(L.geoJSON(geometry).getBounds());
    if (limites.isValid()) mapa.fitBounds(limites, { padding: [24, 24], maxZoom: 14, animate: false });
  }, [mapa, distritos]);
  return null;
}

const estilos = { URBANO: "#356893", RURAL: "#38825b", MIXTO: "#7c558f" };

export default function ZonaMapa({ distritos, nombre, anio, onSelect }) {
  return <figure className="zt-map-figure">
    <div className="zt-map" role="region" aria-label={`Mapa censal de ${nombre}`}>
      <MapContainer zoomControl={false} center={[-34.6, -70.9]} zoom={10} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
        <MapAccessibility label={`Mapa censal de ${nombre}`} />
        {distritos.map((district) => <GeoJSON key={`${anio}-${district.codigo}`} data={district.geometry}
          style={{ color: estilos[district.tipo], weight: 2, fillOpacity: 0.18 }}
          eventHandlers={onSelect ? { click: () => onSelect(district) } : undefined}>
          <Tooltip>{district.nombre}</Tooltip>
        </GeoJSON>)}
        <AjustarVista distritos={distritos} />
      </MapContainer>
    </div>
    <figcaption>INE · Censo {anio}. Límites censales de referencia. Sin mapa base.</figcaption>
  </figure>;
}
