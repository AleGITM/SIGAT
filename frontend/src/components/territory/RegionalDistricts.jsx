import { GeoJSON, Tooltip } from "react-leaflet";

export default function RegionalDistricts({ districts, selectedId, visible, onSelect }) {
  return districts.map((district) => {
    const selected = district.codigo === selectedId;
    return <GeoJSON key={district.codigo} data={district.geometry} pmIgnore snapIgnore
      onEachFeature={(_feature, layer) => { layer.options.officialBoundary = true; }}
      style={{ className: "territorial-district", color: selected ? "#713c0e" : "#726283",
        weight: selected ? 3.5 : 1.5, fillColor: selected ? "#e9ab5e" : "#8c789d",
        fillOpacity: selected ? 0.25 : 0.065 }}
      eventHandlers={onSelect ? { click: () => onSelect(district) } : undefined}>
      {visible && <Tooltip permanent direction="center" className="territorial-district-label">{district.nombre}</Tooltip>}
    </GeoJSON>;
  });
}
