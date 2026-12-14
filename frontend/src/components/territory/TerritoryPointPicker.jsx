import { useEffect, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, TileLayer, useMapEvents } from "react-leaflet";
import MapAccessibility from "./MapAccessibility";
import { regionBounds } from "../../data/territory";
import { loadBoundaries } from "./territoryBoundaries";
import "leaflet/dist/leaflet.css";

function Selection({ onPick }) {
  const map = useMapEvents({ click: ({ latlng }) => onPick([latlng.lng, latlng.lat]) });
  useEffect(() => { map.getContainer().focus(); }, [map]);
  return <button type="button" className="ws-button ws-secondary ws-point-center"
    onClick={() => { const { lng, lat } = map.getCenter(); onPick([lng, lat]); }}>Usar el centro del mapa</button>;
}

export default function TerritoryPointPicker({ coordinates, onPick }) {
  const [boundaries, setBoundaries] = useState(null);
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    let enabled = true;
    loadBoundaries().then((data) => { if (enabled) setBoundaries(data); }).catch(() => {});
    return () => { enabled = false; };
  }, []);
  return <div className="ws-point-picker ws-full" role="region" aria-label="Mapa para seleccionar una ubicación">
    <p className="ws-note">Haz clic en el mapa para seleccionar el punto. Con el teclado puedes mover el mapa con las flechas y usar su centro.</p>
    <MapContainer zoomControl={false} bounds={regionBounds} boundsOptions={{ padding: [12, 12] }} maxBounds={regionBounds}
      maxZoom={19} scrollWheelZoom={false} zoomAnimation={false} className="ws-point-map">
      <MapAccessibility label="Selección de ubicación" />
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        eventHandlers={{ tileerror: () => setTileError(true) }} />
      {boundaries && <GeoJSON data={boundaries} interactive={false}
        style={{ color: "#176b69", weight: 1, fillOpacity: 0.05 }} />}
      {coordinates && <CircleMarker center={[coordinates[1], coordinates[0]]} radius={6} interactive={false}
        pathOptions={{ color: "#176b69", fillOpacity: 1 }} />}
      <Selection onPick={onPick} />
    </MapContainer>
    {tileError && <p role="status" className="ws-note">No se pudo cargar parte del mapa base. Puedes ingresar las coordenadas manualmente.</p>}
  </div>;
}
