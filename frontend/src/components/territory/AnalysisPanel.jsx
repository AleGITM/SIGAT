import { useEffect, useEffectEvent, useState } from "react";
import { Trash2, Eye } from "lucide-react";
import { subareaName } from "../../services/subareas";
import { SpatialAreaLabel, InvestmentAreaFilters } from "../areas/AreaIdentity";
import RecordHistoryLink from "../registros/RecordHistoryLink";
import RecordDetails from "../registros/RecordDetails";
import MapDashboardLink from "./MapDashboardLink";
import SpatialAnalysis from "./SpatialAnalysis";
import { isSavedPolygon } from "../../services/savedPolygons";
import { geospatial } from "../../services/geospatial";
import { localZoneLabel } from "../../services/localZones";
import { communeName, getRecordPoint } from "../../data/territory";
import { Dialog } from "../workspace/Workspace";
import { periodLabel } from "../../services/periods";

export default function AnalysisPanel({ user, data, zones, selection, missingZones, filters, setFilters, onClearFilters, onResult, focusZone, onSelect, onChangeSelection, comparison, onComparison, onRemove, onSave, savedLoading, locked, onLocateRecord }) {
  const [detail, setDetail] = useState(null);
  const [loaded, setLoaded] = useState(null);
  const requestKey = JSON.stringify([selection, filters, missingZones]);
  const visibleDetail = detail?.requestKey === requestKey;
  const showOnMap = useEffectEvent((record, fromKeyboard) => {
    setDetail(null);
    onLocateRecord(record, fromKeyboard);
  });
  useEffect(() => {
    if (!visibleDetail) return;
    const controller = new AbortController();
    geospatial.readInvestment(detail.tipo, detail.id, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        const record = { ...data, kind: detail.tipo };
        if (detail.locate && getRecordPoint(record)) showOnMap(record, detail.fromKeyboard);
        else setLoaded({ detail, record, error: detail.locate ? "La ubicación verificada ya no está disponible." : "" });
      },
      (error) => { if (!controller.signal.aborted) setLoaded({ detail, error: error.message }); },
    );
    return () => controller.abort();
  }, [detail, visibleDetail]);
  const current = loaded?.detail === detail ? loaded : null;
  const selectionIds = selection.map((zone) => zone.id);
  const filterLabels = [
    filters.provincia && "Provincia " + filters.provincia,
    filters.comuna && communeName(filters.comuna),
    filters.area && data.areas.find((area) => String(area.id) === filters.area)?.nombre,
    filters.subarea && subareaName(data.areas, filters.area, filters.subarea),
    filters.anio && periodLabel(filters),
    filters.zona && localZoneLabel(filters.zona, data.zonas),
    filters.tipo && (filters.tipo === "recursos" ? "Recursos" : "Proyectos"),
  ].filter(Boolean);
  return <section className="territorial-analysis" aria-label="Análisis de zonas temporales">
    {zones.length === 0 && !savedLoading && <p className="ws-empty" role="status">{user
      ? "Todavía no hay superficies dibujadas."
      : "Selecciona un límite comunal o distrital. Para dibujar superficies personalizadas, inicia sesión."}</p>}
    {zones.length > 0 && <div className="municipality-record-filters">
      <InvestmentAreaFilters areas={data.areas} filters={filters} setFilters={setFilters} />
    </div>}
    {filterLabels.length > 0 && <p className="ws-note">Filtros del análisis: {filterLabels.join(" · ")}.{" "}
      <button type="button" className="ws-button ws-secondary" onClick={onClearFilters}>Limpiar filtros del análisis</button></p>}
    {zones.length > 0 && <fieldset className="geo-zones">
      <legend>Superficies incluidas en el análisis</legend>
      <ul className="analysis-zone-list">{zones.map((item) => <li key={item.id}>
        <label><input type="checkbox" checked={selectionIds.includes(item.id)} disabled={!selectionIds.includes(item.id) && selectionIds.length >= 20} onChange={(event) => {
          const ids = event.target.checked ? [...selectionIds, item.id] : selectionIds.filter((id) => id !== item.id);
          onChangeSelection(ids);
        }} /><span>{item.nombre}{item.official ? <small>Límite oficial</small> : isSavedPolygon(item.id) && <small>Guardado</small>}</span></label>
        <button type="button" className="ws-button ws-secondary" aria-label={`Encuadrar ${item.nombre}`} aria-current={focusZone?.id === item.id ? "true" : undefined} onClick={(event) => onSelect(item.id, event.detail === 0)}>Encuadrar</button>
        {!item.official && !isSavedPolygon(item.id) && onSave && <button type="button" className="ws-button ws-secondary"
          disabled={locked} aria-label={`Guardar ${item.nombre}`} onClick={() => onSave(item)}>Guardar</button>}
        <button type="button" className="ws-button ws-secondary" disabled={locked}
          aria-label={(item.official || isSavedPolygon(item.id)) ? `Retirar ${item.nombre} del mapa` : `Eliminar ${item.nombre}`}
          onClick={() => onRemove(item.id)}>{(item.official || isSavedPolygon(item.id)) ? "Retirar" : <Trash2 size={15} aria-hidden="true" />}</button>
      </li>)}</ul>
    </fieldset>}
    {selectionIds.length >= 20 && <p className="ws-note">La selección admite hasta 20 polígonos.</p>}
    {savedLoading && <p role="status">Cargando polígonos guardados…</p>}
    {!savedLoading && missingZones.length > 0 && <p role="status">Ya no están disponibles: {missingZones.join(", ")}. Se conservan las demás zonas. Confirma la selección restante para calcular sus resultados.{" "}
      <button type="button" className="ws-button ws-secondary" onClick={() => onChangeSelection(selectionIds)}>Confirmar selección restante</button></p>}
    {!savedLoading && !missingZones.length && selection.length > 0 && <>
      <MapDashboardLink filters={{ ...filters, zoneId: selectionIds.join(","), comparison }}>Analizar en Dashboard</MapDashboardLink>
      <SpatialAnalysis zones={selection} filters={filters} comparison={comparison} onModeChange={onComparison} areas={data.areas} localZones={data.zonas} onResult={onResult}>{(result) => <>
        {result.cantidad > result.registros.length && <p className="ws-note">Se muestran hasta {result.registros.length} registros. Los totales incluyen todas las coincidencias.</p>}
        <ul className="municipality-record-list">{result.registros.map((row) => <li key={`${row.tipo}:${row.id}`}>
          <div><small>{row.tipo === "recursos" ? "Recurso" : "Proyecto"} · {row.anio}</small><strong>{row.nombre}</strong><SpatialAreaLabel data={data} row={row} /></div>
          <div className="ws-actions">
            <button type="button" className="ws-button ws-secondary" onClick={() => setDetail({ ...row, requestKey })} aria-haspopup="dialog"><Eye size={15} aria-hidden="true" />Detalle</button>
            <button type="button" className="ws-button ws-secondary" onClick={(event) => setDetail({ ...row, requestKey, locate: true, fromKeyboard: event.detail === 0 })} aria-haspopup="dialog">Ver en mapa</button>
          </div>
        </li>)}</ul>
      </>}</SpatialAnalysis>
    </>}
    {!savedLoading && !missingZones.length && !selection.length && zones.length > 0 && <p role="status">Selecciona una o más superficies para consultar inversiones.</p>}
    {visibleDetail && <Dialog title="Detalle del registro identificado" onClose={() => setDetail(null)}>
      {!current && <p role="status">Cargando inversión vigente…</p>}
      {current?.error && <p role="alert">{current.error}</p>}
      {current?.record && <>
        <RecordDetails item={current.record} kind={current.record.kind} areas={data.areas} zonas={data.zonas} />
        <div className="ws-actions">
          <RecordHistoryLink user={user} kind={current.record.kind} item={current.record} />
          {getRecordPoint(current.record) && <button type="button" className="ws-button ws-secondary"
            onClick={(event) => { onLocateRecord(current.record, event.detail === 0); setDetail(null); }}>Centrar en la ubicación vigente</button>}
        </div>
      </>}
    </Dialog>}
  </section>;
}
