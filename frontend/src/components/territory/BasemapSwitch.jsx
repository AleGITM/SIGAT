import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { Map, Satellite } from "lucide-react";

const options = [["mapa", "Mapa", Map], ["satelite", "Satélite", Satellite]];

export default function BasemapSwitch({ value, onChange }) {
  const map = useMap();
  const ref = useRef(null);
  useLayoutEffect(() => {
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);
  return createPortal(<div ref={ref} className="basemap-switch" role="group" aria-label="Tipo de mapa base">
    {options.map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={value === key}
      onClick={() => onChange(key)}><Icon size={16} aria-hidden="true" />{label}</button>)}
  </div>, map.getContainer());
}
