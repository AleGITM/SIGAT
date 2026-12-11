const labels = {
  base: "Mapa base",
  communes: "Límites comunales",
  districts: "Distritos 2024",
  buildings: "Edificios municipales",
  investments: "Inversiones",
  surfaces: "Superficies de análisis",
};

export default function MapLayersControl({ layers, onChange }) {
  return <details className="map-layer-control">
    <summary className="ws-button ws-secondary">Capas</summary>
    <fieldset className="map-layer-options">
      <legend className="sr-only">Capas visibles del mapa</legend>
      {Object.entries(labels).map(([layer, label]) => <label key={layer}>
        <input type="checkbox" checked={layers[layer]} onChange={(event) => onChange(layer, event.target.checked)} />
        {label}
      </label>)}
    </fieldset>
  </details>;
}
