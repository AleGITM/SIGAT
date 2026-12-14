import { spatialSurface } from "../../services/officialSurfaces";
import { useEffect, useState } from "react";
import { geospatial } from "../../services/geospatial";
import SpatialComparison from "./SpatialComparison";
import SpatialInvestmentSummary from "./SpatialInvestmentSummary";

function SpatialQuery({ request, zones, comparing, areas, localZones, renderChart, onResult, renderActions, children }) {
  const [attempt, setAttempt] = useState(0);
  const [cancelled, setCancelled] = useState(false);
  const [query, setQuery] = useState(null);
  useEffect(() => {
    if (cancelled) return;
    const controller = new AbortController();
    // Agrupa cambios consecutivos de selección antes de consultar PostGIS.
    const start = setTimeout(() => {
      const execute = comparing ? geospatial.compare : geospatial.analyze;
      execute(JSON.parse(request), controller.signal).then(
        (data) => { if (!controller.signal.aborted) setQuery({ attempt, data }); },
        (error) => { if (!controller.signal.aborted) setQuery({ attempt, error: error.message }); },
      );
    }, 100);
    return () => { clearTimeout(start); controller.abort(); };
  }, [request, attempt, cancelled, comparing]);

  const current = query?.attempt === attempt ? query : null;
  useEffect(() => {
    if (!cancelled && current?.data) onResult?.(current.data);
    return () => onResult?.(null);
  }, [current, cancelled, onResult]);
  if (cancelled || current?.error) return <div>
    <p role={current?.error ? "alert" : "status"}>{current?.error || "Consulta cancelada."}</p>
    <button type="button" className="ws-button ws-secondary" onClick={() => {
      setAttempt((value) => value + 1);
      setCancelled(false);
    }}>Reintentar consulta</button>
  </div>;
  if (!current) return <div><p role="status">Analizando inversiones en PostGIS…</p>
    <button type="button" className="ws-button ws-secondary" onClick={() => setCancelled(true)}>Cancelar consulta</button></div>;
  return <>
    {renderActions?.(current.data, comparing)}
    {comparing ? <SpatialComparison data={current.data} zones={zones} areas={areas} />
      : <SpatialInvestmentSummary areas={areas} localZones={localZones} renderChart={renderChart} data={current.data}>
        {children?.(current.data)}
      </SpatialInvestmentSummary>}
  </>;
}

export default function SpatialAnalysis({ zones, filters = {}, comparison, onModeChange, areas, localZones, renderChart, onResult, renderActions, children }) {
  if (!zones.length) return <p className="ws-empty" role="status">La selección ya no está disponible en esta pestaña. Vuelve al mapa para seleccionar superficies temporales.</p>;
  const comparing = Boolean(comparison && zones.length > 1);
  const needsLayers = onResult && !comparing && zones.length > 1;
  const request = JSON.stringify({ geometries: zones.map(spatialSurface),
    filters: needsLayers ? { ...filters, capas: "areas" } : filters });
  return <>
    {zones.length > 1 && <div className="ws-actions spatial-analysis-modes" role="group" aria-label="Modo de análisis espacial">
      <button type="button" className="ws-button ws-secondary" aria-pressed={!comparing} onClick={() => onModeChange(false)}>Análisis conjunto</button>
      <button type="button" className="ws-button ws-secondary" aria-pressed={comparing} onClick={() => onModeChange(true)}>Comparar polígonos</button>
    </div>}
    <SpatialQuery key={JSON.stringify([request, comparing])} {...{ request, zones, comparing, areas, localZones, renderChart, onResult, renderActions }}>
      {children}
    </SpatialQuery>
  </>;
}
