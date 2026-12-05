import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { regionBounds } from "../../data/territory";

const views = new Map();

export default function MapViewport({ scope, selectedId, boundaries, target }) {
  const map = useMap();
  const applied = useRef(null);
  const lastCommand = useRef(null);

  useEffect(() => {
    if (applied.current?.scope === scope && applied.current?.target === target) return;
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
    } else if (previous && !command) {
      map.setView(previous.center, previous.zoom, { animate: false });
    } else {
      const bounds = fitMunicipality && feature ? L.geoJSON(feature).getBounds() : regionBounds;
      map.fitBounds(bounds, { padding: [24, 24], animate: false });
    }
    views.set(scope, { center: map.getCenter(), zoom: map.getZoom() });
  }, [map, scope, selectedId, boundaries, target]);

  useEffect(() => {
    const remember = () => {
      if (applied.current?.scope === scope) {
        views.set(scope, { center: map.getCenter(), zoom: map.getZoom() });
      }
    };
    remember();
    map.on("moveend", remember);
    return () => { map.off("moveend", remember); };
  }, [map, scope]);

  return null;
}
