import { memo, useId, useLayoutEffect, useReducer } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import { AreaIcon } from "../areas/AreaIdentity";
import { areaIds, iconPositions } from "./polygonAreas";
import "./PolygonAreaLayers.css";

function PolygonAreaLayers({ geometries, areas, result }) {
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
    else surfaces.set(path, { rings, path, selected });
  });
  if (!surfaces.size) return null;

  const shapes = [...surfaces.values()];
  const palette = areas.filter((area) => shapes.some((shape) => shape.selected.includes(area)));
  const occupied = [];
  const labels = shapes.flatMap(({ rings, selected }) => {
    const slots = iconPositions(rings, selected.length, viewport, occupied);
    occupied.push(...slots);
    return slots.map((slot, i) => ({ ...slot, area: selected[i] }));
  });
  const period = palette.length * 9;
  return createPortal(<div className="polygon-area-overlay" aria-hidden="true"
    style={{ left: origin.x, top: origin.y }}>
    <svg width={viewport.x} height={viewport.y} className="polygon-area-fills">
      <defs>
        {shapes.map(({ path }, i) => <path key={i} id={prefix + "-surface-" + i} d={path} fillRule="evenodd" />)}
        {palette.map((area, i) => <pattern key={area.id} id={prefix + "-" + area.id}
          patternUnits="userSpaceOnUse" width={period} height={period} patternTransform="rotate(35)">
          <rect x={i * 9} width="2.5" height={period} fill={area.color} />
        </pattern>)}
      </defs>
      {shapes.map(({ selected }, i) => <g key={i}>
        {selected.map((area) => <g key={area.id} data-area={area.id}>
          <use href={"#" + prefix + "-surface-" + i} fill={area.color} fillOpacity={0.28 / selected.length} />
          {selected.length > 1 && <use href={"#" + prefix + "-surface-" + i} fill={"url(#" + prefix + "-" + area.id + ")"} fillOpacity="0.5" />}
        </g>)}
      </g>)}
    </svg>
    {labels.map(({ area, x, y, size }, i) => <span key={i} className="polygon-area-symbol"
      data-area={area.id} style={{ left: x, top: y, transform: "translate(-50%, -50%) scale(" + size / 30 + ")" }}>
      <AreaIcon area={area} />
    </span>)}
  </div>, map.getPane("mapPane"));
}

// La selección se reconstruye al cambiar el foco, aunque las geometrías sigan iguales.
export default memo(PolygonAreaLayers, (prev, next) => prev.result === next.result && prev.areas === next.areas
  && prev.geometries.length === next.geometries.length
  && prev.geometries.every((shape, i) => shape === next.geometries[i]));
