import { useLayoutEffect } from "react";
import { useMap, ZoomControl } from "react-leaflet";

export default function MapAccessibility({ label }) {
  const map = useMap();
  useLayoutEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", "group");
    container.setAttribute("aria-label", label + ". Usa las flechas para desplazarte y las teclas más y menos para cambiar el zoom.");
  }, [map, label]);
  return <ZoomControl position="topleft" zoomInTitle="Acercar mapa" zoomOutTitle="Alejar mapa" />;
}
