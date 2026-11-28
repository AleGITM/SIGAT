import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { analysisStore } from "../../services/analysisStore";
import useAnalysisZones from "../../hooks/useAnalysisZones";

// Solo las capas temporales con pmIgnore:false participan en Geoman.
L.PM.setOptIn(true);

export default function TemporaryZones({ enabled, onError, onSelect }) {
  const map = useMap();
  const group = useRef(null);
  const layers = useRef(new Map());
  const { zones } = useAnalysisZones();
  const errorRef = useRef(onError);
  const selectRef = useRef(onSelect);
  useEffect(() => { errorRef.current = onError; }, [onError]);
  useEffect(() => { selectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    const temporaryGroup = L.featureGroup().addTo(map);
    group.current = temporaryGroup;
    map.pm.setLang("es");
    map.pm.setGlobalOptions({ layerGroup: temporaryGroup, allowSelfIntersection: false, snappable: false, pathOptions: { color: "#b46b24", fillColor: "#e8a45a", fillOpacity: 0.12, pmIgnore: false } });
    const attach = (id, layer) => {
      layer.options.pmIgnore = false;
      L.PM.reInitLayer(layer);
      const edited = () => {
        try { analysisStore.update(id, layer.toGeoJSON().geometry); errorRef.current(""); }
        catch (error) {
          const original = analysisStore.getSnapshot().zones.find((zone) => zone.id === id);
          if (original) layer.setLatLngs(L.GeoJSON.coordsToLatLngs(original.geometry.coordinates, 1));
          errorRef.current(error.message);
        }
      };
      const select = () => {
        if (!map.pm.globalEditModeEnabled() && !map.pm.globalRemovalModeEnabled()) selectRef.current?.(id);
      };
      layer.on("pm:edit", edited);
      layer.on("click", select);
      temporaryGroup.addLayer(layer);
      layers.current.set(id, { layer, edited, select });
    };
    temporaryGroup.attachZone = attach;
    const create = ({ layer, shape }) => {
      if (shape !== "Polygon") { map.removeLayer(layer); return; }
      try { const zone = analysisStore.add(layer.toGeoJSON().geometry); attach(zone.id, layer); selectRef.current?.(zone.id); errorRef.current?.(""); }
      catch (error) { temporaryGroup.removeLayer(layer); map.removeLayer(layer); errorRef.current(error.message); }
    };
    const remove = ({ layer }) => {
      const entry = [...layers.current.entries()].find(([, item]) => item.layer === layer);
      if (entry) { layer.off("pm:edit", entry[1].edited); layer.off("click", entry[1].select); temporaryGroup.removeLayer(layer); layers.current.delete(entry[0]); analysisStore.remove(entry[0]); }
    };
    map.on("pm:create", create);
    map.on("pm:remove", remove);
    const tracked = layers.current;
    return () => {
      map.pm.disableDraw(); map.pm.disableGlobalEditMode(); map.pm.disableGlobalRemovalMode(); map.pm.removeControls();
      map.off("pm:create", create); map.off("pm:remove", remove);
      tracked.forEach(({ layer, edited, select }) => { layer.off("pm:edit", edited); layer.off("click", select); }); tracked.clear();
      map.removeLayer(temporaryGroup); group.current = null;
    };
  }, [map]);

  useEffect(() => {
    const temporaryGroup = group.current;
    for (const [id, item] of layers.current) if (!zones.some((zone) => zone.id === id)) {
      item.layer.off("pm:edit", item.edited); item.layer.off("click", item.select); temporaryGroup.removeLayer(item.layer); layers.current.delete(id);
    }
    for (const zone of zones) if (!layers.current.has(zone.id)) {
      const layer = L.polygon(L.GeoJSON.coordsToLatLngs(zone.geometry.coordinates, 1), { color: "#b46b24", fillColor: "#e8a45a", fillOpacity: 0.12, pmIgnore: false });
      temporaryGroup.attachZone(zone.id, layer);
    }
    for (const { layer } of layers.current.values()) {
      if (enabled && !map.hasLayer(layer)) map.addLayer(layer);
      if (!enabled && map.hasLayer(layer)) map.removeLayer(layer);
    }
  }, [zones, enabled, map]);

  useEffect(() => {
    if (enabled) map.pm.addControls({ position: "topleft", drawPolygon: true, editMode: true, removalMode: true, drawMarker: false, drawCircle: false, drawCircleMarker: false, drawPolyline: false, drawRectangle: false, drawText: false, cutPolygon: false, rotateMode: false, dragMode: false });
    else { map.pm.disableDraw(); map.pm.disableGlobalEditMode(); map.pm.disableGlobalRemovalMode(); map.pm.removeControls(); }
  }, [map, enabled]);
  return null;
}
