import { AreaLabel } from "../areas/AreaIdentity";
import RecordHistoryLink from "../registros/RecordHistoryLink";
import RecordDetails from "../registros/RecordDetails";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { recordsInGeometry, summarizeRecords } from "../../services/territorialAnalysis";
import MapDashboardLink from "./MapDashboardLink";
import { getRecordPoint } from "../../data/territory";
import { Badge, Dialog } from "../workspace/Workspace";
import { money } from "../../utils/format";

export default function AnalysisPanel({ user, data, records, zones, zone, missingZone, onSelect, onRemove, onLocateRecord }) {
  const [selected, setSelected] = useState(null);
  const matches = zone ? recordsInGeometry(records, zone.geometry) : [];
  const unlocated = zone ? records.filter((record) => !getRecordPoint(record)).length : 0;
  return <section className="territorial-analysis" aria-label="Análisis de zonas temporales"><h2>Analizar zona</h2><p className="ws-note">Usa las herramientas del mapa para dibujar o editar polígonos.</p>
    {missingZone && <p className="municipality-brief-note" role="status">La zona solicitada no está disponible en esta pestaña. Selecciona una zona o dibuja otra.</p>}
    {zones.length > 0 && <ul className="analysis-zone-list">{zones.map((item) => <li key={item.id}><button type="button" className="ws-button ws-secondary" aria-pressed={zone?.id === item.id} onClick={() => onSelect(item.id)}>{item.nombre}</button><button type="button" className="ws-button ws-secondary" aria-label={`Eliminar ${item.nombre}`} onClick={() => onRemove(item.id)}><Trash2 size={15} aria-hidden="true" /></button></li>)}</ul>}
    {zone && <><h3>{zone.nombre}</h3><MapDashboardLink filters={{ zoneId: zone.id }}>Analizar en Dashboard</MapDashboardLink>
      {matches.length > 0 ? <><dl className="municipality-summary">{summarizeRecords(matches).map((item) => <div key={item.kind}><dt>{item.count} {item.kind}</dt>{item.amount > 0 && <dd>{money.format(item.amount)}</dd>}</div>)}</dl><ul className="municipality-record-list">{matches.map((item) => <li key={item.key}><div><small>{item.kind === "recursos" ? "Recurso" : "Proyecto"} · {item.anio}</small><strong>{item.nombre}</strong><AreaLabel areas={data.areas} id={item.categoria_id} /><Badge value={item.estado} /></div><div className="ws-actions"><button type="button" className="ws-button ws-secondary" onClick={() => setSelected(item)} aria-haspopup="dialog">Detalle</button><button type="button" className="ws-button ws-secondary" onClick={() => onLocateRecord(item)}>Ver en mapa</button></div></li>)}</ul></> : <p className="municipality-brief-note">No hay registros ubicados dentro del polígono.</p>}
      {unlocated > 0 && <p className="ws-note">Registros excluidos por falta de coordenadas verificadas: {unlocated}.</p>}
    </>}
    {selected && <Dialog title="Detalle del registro identificado" onClose={() => setSelected(null)}><RecordDetails item={selected} kind={selected.kind} areas={data.areas} zonas={data.zonas} /><div className="ws-actions"><RecordHistoryLink user={user} kind={selected.kind} item={selected} /><button className="ws-button ws-secondary" type="button" onClick={() => setSelected(null)}>Cerrar</button></div></Dialog>}
  </section>;
}
