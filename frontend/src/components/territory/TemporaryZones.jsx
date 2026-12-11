import { useEffect, useEffectEvent, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { analysisStore } from "../../services/analysisStore";

L.PM.setOptIn(true);

const zoneStyle = { color: "#965d22", weight: 2, fillColor: "#e8a45a", fillOpacity: 0.15 };
const selectedStyle = { color: "#894214", weight: 4, fillColor: "#e8a45a", fillOpacity: 0.33 };
const polygonOptions = { ...zoneStyle, pmIgnore: false, bubblingMouseEvents: false };
const latLngs = (geometry) => L.GeoJSON.coordsToLatLngs(geometry.coordinates, 1);

export default function TemporaryZones({ zones, selectedId, onError, onSelect, onRemove }) {
  const map = useMap();
  const registry = useRef(null);
  const selectZone = useEffectEvent(onSelect);
  const removeZone = useEffectEvent(onRemove);
  const notifyError = useEffectEvent(onError);
  const hasZones = zones.length > 0;

  useEffect(() => {
    const group = L.featureGroup().addTo(map);
    const layers = new Map();
    let drawing = false;
    function setDrawing(active) {
      drawing = active;
      layers.forEach(({ layer }) => { layer.options.bubblingMouseEvents = active; });
    }
    const drawStart = () => setDrawing(true);
    const drawEnd = () => setDrawing(false);
    map.pm.setLang("es");
    map.pm.setGlobalOptions({ layerGroup: group, allowSelfIntersection: false, snappable: false, pathOptions: polygonOptions });

    function add(zone, layer = L.polygon(latLngs(zone.geometry), polygonOptions)) {
      L.Util.setOptions(layer, { ...polygonOptions, bubblingMouseEvents: drawing });
      L.PM.reInitLayer(layer);
      const entry = { layer, geometry: zone.geometry };
      const edited = () => {
        try {
          analysisStore.update(zone.id, layer.toGeoJSON().geometry);
          entry.geometry = analysisStore.getSnapshot().zones.find(({ id }) => id === zone.id)?.geometry;
          notifyError("");
        } catch (error) {
          layer.setLatLngs(latLngs(entry.geometry));
          notifyError(error.message);
        }
      };
      const select = () => {
        if (!map.pm.globalEditModeEnabled() && !map.pm.globalRemovalModeEnabled() && !map.pm.globalDrawModeEnabled()) selectZone(zone.id);
      };
      layer.on("pm:edit", edited);
      layer.on("click", select);
      entry.dispose = () => {
        layer.off("pm:edit", edited);
        layer.off("click", select);
        group.removeLayer(layer);
        layers.delete(zone.id);
      };
      layers.set(zone.id, entry);
      group.addLayer(layer);
      return entry;
    }

    const create = ({ layer, shape }) => {
      try {
        if (shape !== "Polygon") return;
        const zone = analysisStore.add(layer.toGeoJSON().geometry);
        add(zone, layer);
        selectZone(zone.id);
        notifyError("");
      } catch (error) {
        notifyError(error.message);
      } finally {
        if (![...layers.values()].some((entry) => entry.layer === layer)) {
          group.removeLayer(layer);
          map.removeLayer(layer);
        }
      }
    };
    const remove = ({ layer }) => {
      const entry = [...layers].find(([, item]) => item.layer === layer);
      if (!entry) return;
      const [id, item] = entry;
      if (removeZone(id)) item.dispose();
      else if (!map.hasLayer(layer)) { group.removeLayer(layer); group.addLayer(layer); }
    };

    registry.current = { layers, add };
    map.on("pm:drawstart", drawStart);
    map.on("pm:drawend", drawEnd);
    map.on("pm:create", create);
    map.on("pm:remove", remove);
    return () => {
      if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw();
      if (map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
      if (map.pm.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
      map.pm.removeControls();
      map.off("pm:drawstart", drawStart);
      map.off("pm:drawend", drawEnd);
      map.off("pm:create", create);
      map.off("pm:remove", remove);
      layers.forEach(({ dispose }) => dispose());
      map.removeLayer(group);
      registry.current = null;
    };
  }, [map]);

  useEffect(() => {
    const { layers, add } = registry.current;
    const remaining = new Set(zones.map(({ id }) => id));
    layers.forEach((entry, id) => { if (!remaining.has(id)) entry.dispose(); });
    for (const zone of zones) {
      const entry = layers.get(zone.id) ?? add(zone);
      if (entry.geometry !== zone.geometry) {
        entry.layer.setLatLngs(latLngs(zone.geometry));
        entry.geometry = zone.geometry;
      }
      entry.layer.setStyle(zone.id === selectedId ? selectedStyle : zoneStyle);
      if (zone.id === selectedId) entry.layer.bringToFront();
    }
  }, [zones, selectedId]);

  useEffect(() => {
    map.pm.addControls({
      position: "topright", drawPolygon: true, editMode: hasZones, removalMode: hasZones,
      drawMarker: false, drawCircle: false, drawCircleMarker: false, drawPolyline: false,
      drawRectangle: false, drawText: false, cutPolygon: false, rotateMode: false, dragMode: false,
    });
    const toolbar = map.getContainer().querySelectorAll(".leaflet-pm-toolbar [role='button']");
    for (const button of toolbar) {
      const title = button.parentElement?.getAttribute("title");
      if (title && !button.hasAttribute("aria-label")) button.setAttribute("aria-label", title);
    }
    if (!hasZones) {
      if (map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
      if (map.pm.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
    }
  }, [map, hasZones]);
  return null;
}
