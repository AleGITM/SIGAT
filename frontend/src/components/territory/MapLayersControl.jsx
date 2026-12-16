const labels = {
  base: "Mapa base",
  communes: "Límites comunales",
  districts: "Distritos 2024",
  buildings: "Edificios municipales",
  investments: "Inversiones",
  surfaces: "Superficies de análisis",
};

import { useState } from "react";
import { Link } from "react-router-dom";

const extras = new Set(["communes", "buildings", "surfaces"]);

export default function MapLayersControl({ layers, onChange, districtsLink }) {
  const [more, setMore] = useState(false);
  function closeWithEscape(event) {
    if (event.key !== "Escape" || !event.currentTarget.open) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary").focus();
  }
  return <details className="map-layer-control" onKeyDown={closeWithEscape}>
    <summary className="ws-button ws-secondary">Capas</summary>
    <fieldset className="map-layer-options">
      <legend className="sr-only">Capas visibles del mapa</legend>
      {Object.entries(labels).map(([layer, label]) => <label key={layer} hidden={extras.has(layer) && !more}>
        <input type="checkbox" checked={layers[layer]} onChange={(event) => onChange(layer, event.target.checked)} />
        {label}
      </label>)}
      <button type="button" className="map-layer-more" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? "Menos capas" : "Más capas"}
      </button>
      {districtsLink && <Link className="map-layer-more" to={districtsLink}>Abrir Zonas Territoriales</Link>}
    </fieldset>
  </details>;
}
