import { memo, useId, useLayoutEffect, useReducer } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import { AreaIcon } from "../areas/AreaIdentity";
import { areaIds, iconPositions } from "./polygonAreas";
import "./PolygonAreaLayers.css";

const maxIcons = 3;

function PolygonAreaLayers({ geometries, colors, areas, result }) {
  const map = useMap();
  const prefix = useId();
  const [, refresh] = useReducer((n) => n + 1, 0);
  useLayoutEffect(() => {
    // El panel de Leaflet ya acompaña el arrastre. Solo hay que redistribuir
    // los iconos cuando se estabiliza la vista o cambia el tamaño del mapa.
    map.on("moveend resize", refresh);
    return () => map.off("moveend resize", refresh);
  }, [map, refresh]);

  const viewport = map.getSize();
  const origin = map.containerPointToLayerPoint([0, 0]);
  const surfaces = new Map();
  geometries.forEach((geometry, index) => {
    if (!geometry) return;
    const ids = areaIds(result, index);
    const selected = areas.filter((area) => ids.includes(area.id));
    if (!selected.length) return;
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    const rings = polygons.flat().map((ring) => ring.map(([lng, lat]) => map.latLngToContainerPoint([lat, lng])));
    const path = rings.map((ring) => "M" + ring.map(({ x, y }) => x + "," + y).join("L") + "Z").join("");
    // Dos polígonos coincidentes comparten los mismos píxeles. Pintar una
    // vez cada identidad evita apilar iconos y acumular opacidad.
    const existing = surfaces.get(path);
    if (existing) existing.selected = [...new Set([...existing.selected, ...selected])];
    else surfaces.set(path, { rings, path, selected, color: colors[index] });
  });
  if (!surfaces.size) return null;

  const shapes = [...surfaces.values()];
  const occupied = [];
  const labels = shapes.flatMap(({ rings, selected }) => {
    const shown = selected.length > maxIcons ? selected.slice(0, maxIcons - 1) : selected;
    const items = selected.length > shown.length ? [...shown, { more: selected.slice(shown.length) }] : shown;
    const slots = iconPositions(rings, items.length, viewport, occupied);
    occupied.push(...slots);
    return slots.map((slot, i) => ({ ...slot, item: items[i] }));
  });
  return createPortal(<div className="polygon-area-overlay" aria-hidden="true"
    style={{ left: origin.x, top: origin.y }}>
    <svg width={viewport.x} height={viewport.y} className="polygon-area-fills">
      <defs>
        {shapes.map(({ path }, i) => <path key={i} id={prefix + "-surface-" + i} d={path} fillRule="evenodd" />)}
      </defs>
      {shapes.map(({ color, selected }, i) => <use key={i} href={"#" + prefix + "-surface-" + i}
        data-areas={selected.map((area) => area.id).join(",")} fill={color ?? "#176b69"} fillOpacity="0.16" />)}
    </svg>
    {labels.map(({ item, x, y, size }, i) => {
      const style = { left: x, top: y, transform: "translate(-50%, -50%) scale(" + size / 30 + ")" };
      return item.more
        ? <span key={i} className="polygon-area-symbol polygon-area-more" data-more={item.more.length} style={style}>+{item.more.length}</span>
        : <span key={i} className="polygon-area-symbol" data-area={item.id} style={style}><AreaIcon area={item} /></span>;
    })}
  </div>, map.getPane("mapPane"));
}

// La selección se reconstruye al cambiar el foco, aunque las geometrías sigan iguales.
export default memo(PolygonAreaLayers, (prev, next) => prev.result === next.result && prev.areas === next.areas && prev.colors.join() === next.colors.join()
  && prev.geometries.length === next.geometries.length
  && prev.geometries.every((shape, i) => shape === next.geometries[i]));
