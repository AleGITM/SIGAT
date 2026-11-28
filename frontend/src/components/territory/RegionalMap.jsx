import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { getMunicipalBuildingPoint, getRecordPoint, communes, regionBounds } from "../../data/territory";
import { territorialRecords } from "../../services/territorialAnalysis";
import { geometryBounds, regionMinZoom } from "../../utils/geometry";
import TemporaryZones from "./TemporaryZones";
import "leaflet/dist/leaflet.css";

let boundaryRequest;
function loadBoundaries() {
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

const icons = new Map();
function municipalityIcon(municipality) {
  const key = JSON.stringify([municipality.id, municipality.fotografia?.src]);
  if (icons.has(key)) return icons.get(key);
  const content = document.createElement("span");
  content.className = "municipal-marker-content";
  const fallback = () => {
    content.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9 12 4l9 5M5 10v8m5-8v8m4-8v8m5-8v8M3 20h18M3 9h18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  };
  fallback();
  if (municipality.fotografia) {
    const img = document.createElement("img");
    img.src = municipality.fotografia.src;
    img.alt = "";
    img.draggable = false;
    img.addEventListener("error", fallback, { once: true });
    content.replaceChildren(img);
  }
  const icon = L.divIcon({ className: "municipal-marker", html: content, iconSize: [38, 38], iconAnchor: [19, 19] });
  icons.set(key, icon);
  return icon;
}

function Boundaries({ data, selectedId, onSelect }) {
  const ref = useRef(null);
  useEffect(() => {
    const disposers = [];
    ref.current.eachLayer((layer) => {
      const select = () => onSelect(layer.feature.properties.codigo);
      layer.on("click", select);
      disposers.push(() => layer.off("click", select));
    });
    return () => disposers.forEach((dispose) => dispose());
  }, [data, onSelect]);
  return <GeoJSON ref={ref} data={data} pmIgnore snapIgnore
    style={(feature) => ({ color: feature.properties.codigo === selectedId ? "#176b69" : "#718da2", weight: feature.properties.codigo === selectedId ? 2.5 : 1, fillColor: "#176b69", fillOpacity: feature.properties.codigo === selectedId ? 0.15 : 0.035 })}
    onEachFeature={(feature, layer) => { layer.options.pmIgnore = true; layer.options.snapIgnore = true; layer.bindTooltip(feature.properties.nombre, { sticky: true }); }} />;
}

function RegionConstraints({ boundaries }) {
  const map = useMap();
  const limits = useMemo(() => boundaries ? geometryBounds(boundaries) : regionBounds, [boundaries]);
  useLayoutEffect(() => {
    let frame;
    const constrain = () => {
      const size = map.getSize();
      if (!size.x || !size.y) return;
      map.setMaxBounds(limits);
      map.setMinZoom(regionMinZoom(limits, size.x, size.y));
      map.panInsideBounds(limits, { animate: false });
    };
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { map.invalidateSize({ pan: false }); constrain(); });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(map.getContainer());
    map.on("resize", constrain);
    constrain();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); map.off("resize", constrain); };
  }, [map, limits]);
  return null;
}

function Viewport({ selectedId, selectedMunicipality, recordTarget, boundaries, revision }) {
  const map = useMap();
  const lastView = useRef("");
  useEffect(() => {
    const point = recordTarget ? getRecordPoint(recordTarget) : getMunicipalBuildingPoint(selectedMunicipality);
    const feature = boundaries?.features.find((item) => item.properties.codigo === selectedId);
    const key = JSON.stringify([revision, selectedId, recordTarget?.kind, recordTarget?.id, point, !point && Boolean(feature)]);
    if (lastView.current === key) return;
    lastView.current = key;
    if (point) { map.setView([point[1], point[0]], 15, { animate: false }); return; }
    if (feature) { map.fitBounds(L.geoJSON(feature).getBounds(), { padding: [24, 24], animate: false }); return; }
    map.fitBounds(regionBounds, { padding: [20, 20], animate: false });
  }, [map, selectedId, selectedMunicipality, recordTarget, boundaries, revision]);
  return null;
}

export default function RegionalMap({ municipalities, selectedId, selectedMunicipality, recordTarget, revision, onSelect, mode = "explorar", data, onAnalysisError, onSelectZone }) {
  const [boundaries, setBoundaries] = useState(null);
  const [error, setError] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    let active = true;
    loadBoundaries().then((data) => { if (active) setBoundaries(data); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  const recordPoint = getRecordPoint(recordTarget);
  return <>
    <MapContainer className="regional-leaflet-map" bounds={regionBounds} boundsOptions={{ padding: [24, 24] }} maxBounds={regionBounds} maxBoundsViscosity={1} maxZoom={19} zoomSnap={0.25} scrollWheelZoom dragging touchZoom doubleClickZoom preferCanvas pmIgnore={false} zoomAnimation={!reducedMotion} fadeAnimation={!reducedMotion} markerZoomAnimation={!reducedMotion} inertia={!reducedMotion}>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
        attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · SUBDERE / SMA'}
        eventHandlers={{ tileerror: () => setTileError(true) }} />
      <RegionConstraints boundaries={boundaries} />
      {boundaries && <Boundaries data={boundaries} selectedId={selectedId} onSelect={(id) => { if (mode === "explorar") onSelect(id); }} />}
      {municipalities.map((municipality) => {
        const point = getMunicipalBuildingPoint(municipality);
        return point && <Marker key={municipality.id} position={[point[1], point[0]]} icon={municipalityIcon(municipality)} title={municipality.municipalidad} alt={municipality.municipalidad} keyboard riseOnHover pmIgnore snapIgnore eventHandlers={{ click: () => { if (mode === "explorar") onSelect(municipality.id); } }}><Tooltip>{municipality.municipalidad}</Tooltip></Marker>;
      })}
      {mode === "explorar" && recordPoint && <CircleMarker pmIgnore snapIgnore center={[recordPoint[1], recordPoint[0]]} radius={9} pathOptions={{ color: "#17324d", fillColor: "#E68B35", fillOpacity: 1 }}><Tooltip permanent>Ubicación del registro: {recordTarget.nombre}</Tooltip></CircleMarker>}
      {mode === "analizar" && territorialRecords(data).map((record) => {
        const point = getRecordPoint(record);
        return point && <CircleMarker key={record.key} pmIgnore snapIgnore center={[point[1], point[0]]} radius={6} pathOptions={{ color: "#17324d", fillColor: "#176b69", fillOpacity: 1 }}><Tooltip>{record.nombre}</Tooltip></CircleMarker>;
      })}
      <TemporaryZones enabled={mode === "analizar"} onError={onAnalysisError} onSelect={onSelectZone} />
      <Viewport selectedId={selectedId} selectedMunicipality={selectedMunicipality} recordTarget={recordTarget} boundaries={boundaries} revision={revision} />
    </MapContainer>
    {error && <p className="map-status" role="status">Límites comunales no disponibles. <button type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Reintentar límites</button></p>}
    {tileError && <p className="map-status" role="status">No se pudo cargar parte del mapa base de OpenStreetMap.</p>}
  </>;
}
