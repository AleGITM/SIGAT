import RecordDetails from "../registros/RecordDetails";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChartNoAxesCombined, Trash2 } from "lucide-react";
import { analysisStore } from "../../services/analysisStore";
import useAnalysisZones from "../../hooks/useAnalysisZones";
import { recordsInGeometry, summarizeRecords, territorialRecords } from "../../services/territorialAnalysis";
import { dashboardLink } from "../../utils/dashboardLink";
import { AreaLabel, Badge, Dialog } from "../workspace/Workspace";
import { money } from "../../utils/format";

export default function AnalysisPanel({ data, selectedId, onSelect, onLocateRecord }) {
  const { zones } = useAnalysisZones();
  const [selected, setSelected] = useState(null);
  const zone = zones.find((item) => item.id === selectedId) ?? zones.at(-1);
  const records = zone ? recordsInGeometry(territorialRecords(data), zone.geometry) : [];
  return <section className="territorial-analysis" aria-label="Análisis de zonas temporales"><h2>Analizar zona</h2><p className="ws-note">Dibuja un polígono con las herramientas del mapa. Puedes editar sus vértices o eliminarlo sin alterar las comunas oficiales.</p>
    {zones.length > 0 && <ul className="analysis-zone-list">{zones.map((item) => <li key={item.id}><button type="button" className="ws-button ws-secondary" aria-pressed={zone?.id === item.id} onClick={() => onSelect(item.id)}>{item.nombre}</button><button type="button" className="ws-button ws-secondary" aria-label={`Eliminar ${item.nombre}`} onClick={() => analysisStore.remove(item.id)}><Trash2 size={15} aria-hidden="true" /></button></li>)}</ul>}
    {zone && <><h3>{zone.nombre}</h3><Link className="ws-button ws-secondary" to={dashboardLink({ zoneId: zone.id })}><ChartNoAxesCombined size={16} aria-hidden="true" />Analizar en Dashboard</Link>
      {records.length > 0 ? <><dl className="municipality-summary">{summarizeRecords(records).map((item) => <div key={item.kind}><dt>{item.count} {item.kind}</dt>{item.amount > 0 && <dd>{money.format(item.amount)}</dd>}</div>)}</dl><ul className="municipality-record-list">{records.map((item) => <li key={item.key}><div><small>{item.kind === "recursos" ? "Recurso" : "Proyecto"} · {item.anio}</small><strong>{item.nombre}</strong><AreaLabel areas={data.areas} id={item.categoria_id} /><Badge value={item.estado} /></div><div className="ws-actions"><button type="button" className="ws-button ws-secondary" onClick={() => setSelected(item)} aria-haspopup="dialog">Detalle</button><button type="button" className="ws-button ws-secondary" onClick={() => onLocateRecord(item)}>Ver en mapa</button></div></li>)}</ul></> : <p className="municipality-brief-note">No hay registros con ubicación verificada dentro de este polígono.</p>}
    </>}
    {selected && <Dialog title="Detalle del registro identificado" onClose={() => setSelected(null)}><RecordDetails item={selected} kind={selected.kind} areas={data.areas} zonas={data.zonas} /><button className="ws-button ws-secondary" type="button" onClick={() => setSelected(null)}>Cerrar</button></Dialog>}
  </section>;
}
