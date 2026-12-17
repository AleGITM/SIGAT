import { AreaLabel } from "../areas/AreaIdentity";
import { memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Circle, CircleMarker, GeoJSON, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { getMunicipalBuildingPoint, regionBounds } from "../../data/territory";
import { geometryBounds, regionMinZoom } from "../../utils/geometry";
import { loadBoundaries } from "./territoryBoundaries";
import useOfficialDistrictShapes from "../../hooks/useOfficialDistrictShapes";
import RegionalDistricts from "./RegionalDistricts";
import MapAccessibility from "./MapAccessibility";
import MapViewport from "./MapViewport";
import { areaIds } from "./polygonAreas";
import PolygonAreaLayers from "./PolygonAreaLayers";
import { spatialColor } from "../../services/spatialColors";
import TemporaryZones from "./TemporaryZones";
import BasemapSwitch from "./BasemapSwitch";
import "leaflet/dist/leaflet.css";

const icons = new Map();
const noZones = [];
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

// Evita que Leaflet vuelva a posicionar y pintar cada punto al alternar otras capas.
const InvestmentMarkers = memo(function InvestmentMarkers({ records, areas }) {
  return records.map(({ record, point }) => {
    const area = areas.get(record.categoria_id);
    return <CircleMarker key={record.key} pmIgnore snapIgnore center={[point[1], point[0]]} radius={5}
      pathOptions={{ color: "#536774", fillColor: area?.color ?? "#176b69", fillOpacity: 0.45 }}>
      <Tooltip>{record.nombre}</Tooltip>
    </CircleMarker>;
  });
});

function Boundaries({ data, selectedId, onSelect, interactive }) {
  const ref = useRef(null);
  const selectCommune = useEffectEvent(onSelect);
  useEffect(() => {
    if (!interactive) return;
    const disposers = [];
    ref.current.eachLayer((layer) => {
      const select = () => selectCommune(layer.feature.properties.codigo);
      layer.on("click", select);
      disposers.push(() => layer.off("click", select));
    });
    return () => disposers.forEach((dispose) => dispose());
  }, [data, interactive]);
  return <GeoJSON ref={ref} data={data} pmIgnore snapIgnore
    style={(feature) => ({ className: "territorial-commune", color: feature.properties.codigo === selectedId ? "#176b69" : "#718da2", weight: feature.properties.codigo === selectedId ? 3.5 : 1, fillColor: "#176b69", fillOpacity: feature.properties.codigo === selectedId ? 0.18 : 0.035 })}
    onEachFeature={(feature, layer) => { layer.options.pmIgnore = true; layer.options.officialBoundary = true; layer.options.snapIgnore = true; layer.bindTooltip(feature.properties.nombre, { sticky: true }); }} />;
}

function OfficialBoundarySnapping({ enabled, boundaries, districts }) {
  const map = useMap();
  useEffect(() => {
    map.eachLayer((layer) => {
      if (layer.options?.officialBoundary) layer.options.snapIgnore = !enabled;
    });
  }, [map, enabled, boundaries, districts]);
  return null;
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

function MapPointPicker({ onPick }) {
  const map = useMap();
  const pick = useEffectEvent(onPick);
  const active = Boolean(onPick);
  useEffect(() => {
    if (!active) return;
    const container = map.getContainer();
    function handleClick(event) {
      if (event.target.closest(".leaflet-control") || map.dragging.moved()) return;
      event.stopPropagation();
      const { lat, lng } = map.mouseEventToLatLng(event);
      pick([lng, lat]);
    }
    container.classList.add("geo-picking");
    container.addEventListener("click", handleClick, true);
    return () => {
      container.classList.remove("geo-picking");
      container.removeEventListener("click", handleClick, true);
    };
  }, [active, map]);
  return null;
}

export default function RegionalMap({ municipalities, selectedId, scope, target, onSelect, districts, selectedDistrictId, onSelectDistrict, layers, basemap = "mapa", onBasemapChange, snapOfficial, onOfficialSnapChange, mode, locatedRecords, areas, zones, selectedZoneId, polygonToolsActive, comparisonColors, onSelectZone, polygonSession, onUpdateSaved, onSavedEditChange, onPick, toolOverlay, analysisZones, financialResult }) {
  const [boundaries, setBoundaries] = useState(null);
  const [polygonControls, setPolygonControls] = useState(null);
  const [error, setError] = useState(false);
  const [tileError, setTileError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    let active = true;
    loadBoundaries().then((data) => { if (active) setBoundaries(data); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  const officialShapes = useOfficialDistrictShapes(mode === "analizar" ? zones : noZones, districts);
  const geometryFor = (official) => official.distrito ? officialShapes.shapes.get(official.distrito)
    : boundaries?.features.find(({ properties }) => properties.codigo === official.comuna)?.geometry;
  const officialGeometry = target?.official && geometryFor(target.official);
  const mapTarget = useMemo(() => target?.official
    ? (officialGeometry ? { ...target, type: "polygon", geometry: officialGeometry } : null)
    : target, [officialGeometry, target]);
  const [focusedRecord] = locatedRecords;
  const areaById = useMemo(() => new Map(areas.map((area) => [area.id, area])), [areas]);
  const showAreas = layers.investments && layers.surfaces && financialResult;
  const coloredZones = new Set(showAreas ? analysisZones
    .filter((_, i) => areaIds(financialResult, i).some((id) => areaById.has(id)))
    .map((zone) => zone.id) : []);
  return <>
    {mode === "analizar" && <div ref={setPolygonControls} />}
    {/* Leaflet puede finalizar un zoom animado después de eliminar el mapa. */}
    <MapContainer zoomControl={false} className="regional-leaflet-map" bounds={regionBounds} boundsOptions={{ padding: [24, 24] }} maxBounds={regionBounds} maxBoundsViscosity={1} maxZoom={19} zoomSnap={0.25} scrollWheelZoom dragging touchZoom doubleClickZoom pmIgnore={false} zoomAnimation={false} fadeAnimation={!reducedMotion} markerZoomAnimation={!reducedMotion} inertia={!reducedMotion}>
      {layers.base && basemap !== "satelite" && <TileLayer key="mapa" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
        attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · SUBDERE / SMA'}
        eventHandlers={{ tileerror: () => setTileError("mapa") }} />}
      {layers.base && basemap === "satelite" && <>
        <TileLayer key="satelite" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19} maxNativeZoom={18}
          attribution={'Imágenes &copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics · SUBDERE / SMA'}
          eventHandlers={{ tileerror: () => setTileError("satelite") }} />
        <TileLayer key="etiquetas" url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19} maxNativeZoom={18} />
      </>}
      {layers.base && onBasemapChange && <BasemapSwitch value={basemap} onChange={onBasemapChange} />}
      <MapAccessibility label="Mapa territorial" />
      <RegionConstraints boundaries={boundaries} />
      {boundaries && <Boundaries data={boundaries} selectedId={selectedId} onSelect={onSelect} interactive={layers.communes && mode === "explorar"} />}
      <RegionalDistricts districts={districts} selectedId={selectedDistrictId} visible={layers.districts}
        onSelect={layers.districts && mode === "explorar" ? onSelectDistrict : undefined} />
      <OfficialBoundarySnapping enabled={snapOfficial} boundaries={boundaries} districts={districts} />
      {layers.buildings && mode === "explorar" && municipalities.map((municipality) => {
        const point = getMunicipalBuildingPoint(municipality);
        return point && <Marker key={municipality.id} position={[point[1], point[0]]} icon={municipalityIcon(municipality)} title={municipality.municipalidad} alt={municipality.municipalidad} keyboard riseOnHover pmIgnore snapIgnore eventHandlers={{ click: () => { onSelect(municipality.id); } }}><Tooltip>{municipality.municipalidad}</Tooltip></Marker>;
      })}
      {layers.investments && mode === "explorar" && focusedRecord && <CircleMarker pmIgnore snapIgnore center={[focusedRecord.point[1], focusedRecord.point[0]]} radius={9} pathOptions={{ color: "#17324d", fillColor: areaById.get(focusedRecord.record.categoria_id)?.color ?? "#176b69", fillOpacity: 1 }}><Tooltip permanent>Ubicación del registro: {focusedRecord.record.nombre} · <AreaLabel area={areaById.get(focusedRecord.record.categoria_id)} /></Tooltip></CircleMarker>}
      {layers.investments && mode === "analizar" && <InvestmentMarkers records={locatedRecords} areas={areaById} />}
      {mode === "analizar" && zones.filter(({ official }) => official).map((zone) => {
        const geometry = geometryFor(zone.official);
        if (!geometry) return null;
        const color = zone.id === selectedZoneId ? "#614278" : "#8c78a2";
        return <GeoJSON key={zone.id} data={geometry} pmIgnore snapIgnore
          style={{ className: "territorial-official-surface", color, fillColor: color, fillOpacity: coloredZones.has(zone.id) ? 0 : 0.2, weight: 3, dashArray: "5 4" }}
          interactive={false} />;
      })}
      {mode === "analizar" && polygonSession && <TemporaryZones coloredZones={coloredZones} key={polygonSession} zones={zones.filter(({ official }) => !official)} snapOfficial={snapOfficial} onOfficialSnapChange={onOfficialSnapChange} onUpdateSaved={onUpdateSaved} onSavedEditChange={onSavedEditChange} selectedId={selectedZoneId} onSelect={onSelectZone} controls={polygonControls} active={polygonToolsActive} comparisonColors={comparisonColors} />}
      {showAreas && <PolygonAreaLayers
        geometries={analysisZones.map((zone) => zone.official ? geometryFor(zone.official) : zone.geometry)}
        colors={analysisZones.map((zone) => zone.official ? (zone.id === selectedZoneId ? "#614278" : "#8c78a2") : zone.color ?? spatialColor(zone.id))}
        result={financialResult} areas={areas} />}
      {layers.investments && financialResult?.registros?.map((record) => <CircleMarker key={`espacial:${record.tipo}:${record.id}`}
        center={[record.coordenadas[1], record.coordenadas[0]]} radius={8} pmIgnore snapIgnore
        pathOptions={{ color: "#125d53", weight: 3, fillColor: "#f2fcf8", fillOpacity: 1 }}>
        <Tooltip>Coincidencia del análisis · {record.nombre}</Tooltip>
      </CircleMarker>)}
      {toolOverlay?.proximity && <>
        <Circle center={[toolOverlay.proximity.centro[1], toolOverlay.proximity.centro[0]]}
          radius={toolOverlay.proximity.radioMetros} pmIgnore snapIgnore interactive={false}
          pathOptions={{ color: "#714418", dashArray: "6 4", fillOpacity: 0.08 }} />
        {toolOverlay.proximity.registros.map((record) => <CircleMarker key={`${record.tipo}:${record.id}`}
          center={[record.coordenadas[1], record.coordenadas[0]]} radius={7} pmIgnore snapIgnore
          pathOptions={{ color: "#714418", fillColor: areaById.get(record.areaId)?.color ?? "#176b69", fillOpacity: 1 }}>
          <Tooltip>{record.nombre} · <AreaLabel area={areaById.get(record.areaId)} /></Tooltip>
        </CircleMarker>)}
      </>}
      {toolOverlay?.points.map(([longitude, latitude], index) =>
        <CircleMarker key={index} center={[latitude, longitude]} radius={9} pmIgnore snapIgnore
          pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#714418", fillOpacity: 1 }}>
          <Tooltip>{toolOverlay.points.length === 1 ? "Punto consultado" : index === 0 ? "Punto inicial" : "Punto final"}</Tooltip>
        </CircleMarker>)}
      <MapPointPicker onPick={onPick} />
      <MapViewport scope={scope} selectedId={selectedId} boundaries={boundaries} target={mapTarget} temporaryTarget={toolOverlay?.target} />
    </MapContainer>
    {officialShapes.failed && <p className="map-status" role="status">No se pudo mostrar un límite oficial. <button type="button" onClick={officialShapes.retry}>Reintentar</button></p>}
    {error && <p className="map-status" role="status">Límites comunales no disponibles. <button type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Reintentar límites</button></p>}
    {layers.base && tileError === basemap && <p className="map-status" role="status">No se pudo cargar parte del mapa base.</p>}
  </>;
}
