import { useEffect, useState } from "react";
import { geospatial } from "../../services/geospatial";
import SpatialInvestmentSummary from "./SpatialInvestmentSummary";

function SpatialQuery({ request, areas, localZones, renderChart, onResult, children }) {
  const [attempt, setAttempt] = useState(0);
  const [cancelled, setCancelled] = useState(false);
  const [query, setQuery] = useState(null);
  useEffect(() => {
    if (cancelled) return;
    const controller = new AbortController();
    // Agrupa cambios consecutivos de selección antes de consultar PostGIS.
    const start = setTimeout(() => {
      geospatial.analyze(JSON.parse(request), controller.signal).then(
        (data) => { if (!controller.signal.aborted) setQuery({ attempt, data }); },
        (error) => { if (!controller.signal.aborted) setQuery({ attempt, error: error.message }); },
      );
    }, 100);
    return () => { clearTimeout(start); controller.abort(); };
  }, [request, attempt, cancelled]);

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
  return <SpatialInvestmentSummary areas={areas} localZones={localZones} renderChart={renderChart} data={current.data}>
    {children?.(current.data)}
  </SpatialInvestmentSummary>;
}

export default function SpatialAnalysis({ zones, filters = {}, areas, localZones, renderChart, onResult, children }) {
  if (!zones.length) return <p className="ws-empty" role="status">La selección ya no está disponible en esta pestaña. Vuelve al mapa para seleccionar superficies temporales.</p>;
  const request = JSON.stringify({ geometries: zones.map((zone) => zone.geometry), filters });
  return <SpatialQuery key={request} request={request} areas={areas} localZones={localZones} renderChart={renderChart} onResult={onResult}>{children}</SpatialQuery>;
}
