import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { regionBounds } from "../../data/territory";

const views = new Map();

export default function MapViewport({ scope, selectedId, boundaries, target, temporaryTarget }) {
  const map = useMap();
  const applied = useRef(null);
  const lastCommand = useRef(null);
  const temporary = useRef(null);

  useEffect(() => {
    if (temporaryTarget) {
      if (temporary.current?.target === temporaryTarget) return;
      temporary.current = { scope, target: temporaryTarget };
      const [longitude, latitude] = temporaryTarget.point;
      if (temporaryTarget.radius) {
        const bounds = L.latLng(latitude, longitude).toBounds(temporaryTarget.radius * 2);
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15, animate: false });
      } else {
        map.setView([latitude, longitude], 15, { animate: false });
      }
      return;
    }

    const restore = temporary.current?.scope === scope;
    temporary.current = null;
    if (applied.current?.scope === scope && applied.current?.target === target) {
      const previous = views.get(scope);
      if (restore && previous) map.setView(previous.center, previous.zoom, { animate: false });
      return;
    }
    const command = target === lastCommand.current ? null : target;
    const previous = views.get(scope);
    const feature = boundaries?.features.find((item) => item.properties.codigo === selectedId);
    const fitMunicipality = command?.type === "municipality" || (!command && !previous && Boolean(selectedId));
    if (fitMunicipality && !boundaries) return;
    applied.current = { scope, target };
    if (command) lastCommand.current = command;

    if (command?.point) {
      const [longitude, latitude] = command.point;
      map.setView([latitude, longitude], 15, { animate: false });
    } else if (command?.type === "polygon") {
      map.fitBounds(L.geoJSON(command.geometry).getBounds(), { padding: [30, 30], maxZoom: 17, animate: false });
    } else if (previous && !command) {
      map.setView(previous.center, previous.zoom, { animate: false });
    } else {
      const bounds = fitMunicipality && feature ? L.geoJSON(feature).getBounds() : regionBounds;
      map.fitBounds(bounds, { padding: [24, 24], animate: false });
    }
    views.set(scope, { center: map.getCenter(), zoom: map.getZoom() });
  }, [map, scope, selectedId, boundaries, target, temporaryTarget]);

  useEffect(() => {
    const remember = () => {
      if (applied.current?.scope === scope && !temporary.current) {
        views.set(scope, { center: map.getCenter(), zoom: map.getZoom() });
      }
    };
    remember();
    map.on("moveend", remember);
    return () => { map.off("moveend", remember); };
  }, [map, scope]);

  return null;
}
