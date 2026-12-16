import { periodKeys } from "../../services/periods";
import { readClassification } from "../../services/analysisStore";
import { InvestmentAreaFilters, AreaLabel } from "../areas/AreaIdentity";
import RecordHistoryLink from "../registros/RecordHistoryLink";
import RecordDetails from "../registros/RecordDetails";
import { useId, useState } from "react";
import { Building2, Copy, Globe, Mail, MapPin, Phone, RotateCcw, Eye } from "lucide-react";
import { getMunicipalBuildingPoint, getRecordPoint } from "../../data/territory";
import { matchesClassification, summarizeRecords, territorialRecords } from "../../services/territorialAnalysis";
import MapDashboardLink from "./MapDashboardLink";
import { Badge, Dialog } from "../workspace/Workspace";
import { money } from "../../utils/format";

function BuildingPhoto({ municipality }) {
  const [failed, setFailed] = useState(false);
  const photo = municipality.fotografia;
  if (!photo || failed) return null;
  const year = photo.date?.match(/\b(?:19|20)\d{2}\b/)?.[0];
  return <figure className="municipality-photo"><img src={photo.src} alt={`Edificio de ${municipality.municipalidad}${year ? `, fotografía de ${year}` : ""}`} onError={() => setFailed(true)} /><figcaption><a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>{year ? ` · ${year}` : ""}</figcaption></figure>;
}

function Contact({ title, field, type, Icon }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const value = field?.valor;
  const digits = value?.split(/anexo/i)[0].replace(/[^\d+]/g, "");
  const href = type === "web" && /^https?:\/\//i.test(value ?? "") ? value : type === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value ?? "") ? `mailto:${value}` : type === "phone" && /^\+?\d{7,12}$/.test(digits ?? "") ? `tel:${digits}` : null;
  return <li className="municipality-contact"><Icon size={18} aria-hidden="true" /><div><span>{title}</span>{href ? <a href={href} {...(type === "web" ? { target: "_blank", rel: "noreferrer" } : {})}>{value}</a> : <p>{value || "No disponible"}</p>}{field?.ambito && <small>{field.ambito}</small>}{type === "phone" && value && !href && <button type="button" className="contact-copy" onClick={async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setError(""); }
    catch { setError("No se pudo copiar. Selecciona el número para copiarlo."); }
  }}><Copy size={12} aria-hidden="true" />{copied ? "Copiado" : "Copiar teléfono"}</button>}{error && <small role="status">{error}</small>}</div></li>;
}

export default function MunicipalityCard({ user, municipality, data, records, params, setFilter, setFilters, onClearFilters, onLocateBuilding, onLocateRecord }) {
  const [selected, setSelected] = useState(null);
  const id = useId();
  const allRecords = (records ?? territorialRecords(data, { includeCancelled: true })).filter((item) => item.comunaId === municipality.id);
  const filters = readClassification(params);
  const year = params.get("anio") === "todos" ? "" : params.get("anio") ?? "";
  const changeYear = (anio) => {
    if (anio) setFilter("anio", anio);
    else setFilters(Object.fromEntries(["anio", ...periodKeys].map((key) => [key, null])));
  };
  const rows = allRecords.filter((item) => matchesClassification(item, filters) && (!params.get("estado") || item.estado === params.get("estado")) && (!year || String(item.anio) === year));
  const tabs = [{ value: "resumen", label: "Resumen" }, ...(allRecords.length ? [{ value: "registros", label: "Registros" }] : []), { value: "contacto", label: "Contacto" }];
  const tab = tabs.some((item) => item.value === params.get("pestana")) ? params.get("pestana") : "resumen";
  const years = [...new Set(allRecords.map((item) => String(item.anio)).concat(year || []))].sort((a, b) => Number(b) - Number(a));
  const states = [...new Set(allRecords.map((item) => item.estado).concat(params.get("estado") || []))].sort();
  const summary = summarizeRecords(rows.filter((record) => record.estado !== "Cancelado"));
  const activate = (value) => setFilter("pestana", value);
  return <article className="municipality-card" aria-labelledby={`${id}-title`}>
    <header className="municipality-identity"><span className="municipality-identity-icon"><Building2 size={20} aria-hidden="true" /></span><div><p className="municipality-code">COMUNA {municipality.id} · {municipality.provincia}</p><h2 id={`${id}-title`}>{municipality.municipalidad}</h2><p>{municipality.nombre}</p></div></header>
    <div className="municipality-tabs" role="tablist" aria-label="Información municipal">{tabs.map((item, index) => <button key={item.value} id={`${id}-${item.value}`} type="button" role="tab" aria-selected={tab === item.value} aria-controls={`${id}-panel`} tabIndex={tab === item.value ? 0 : -1} onClick={() => activate(item.value)} onKeyDown={(event) => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      if (next != null) { event.preventDefault(); document.getElementById(`${id}-${tabs[next].value}`)?.focus(); activate(tabs[next].value); }
    }}>{item.label}</button>)}</div>
    <div className="municipality-tab-panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} tabIndex={0}>
      {tab === "resumen" && <>
        <BuildingPhoto key={municipality.id} municipality={municipality} />
        {summary.length > 0 && <section className="municipality-record-overview" aria-label="Resumen de registros"><h3>Registros asociados</h3><p className="ws-note">Resumen de registros vigentes. El listado conserva los cancelados.</p><dl className="municipality-summary">{summary.map((item) => <div key={item.kind}><dt>{item.count} {item.kind}</dt>{item.amount > 0 && <dd>{money.format(item.amount)}</dd>}</div>)}</dl></section>}
        <div className="municipality-main-actions">
          {getMunicipalBuildingPoint(municipality) ? <button className="ws-button" type="button" onClick={onLocateBuilding}><MapPin size={15} aria-hidden="true" />Ver edificio municipal</button> : <p className="municipality-brief-note">Ubicación del edificio pendiente de verificación.</p>}
          <MapDashboardLink filters={{ comuna: municipality.id, ...filters, anio: year }}>Analizar comuna en Dashboard</MapDashboardLink>
        </div>
      </>}
      {tab === "contacto" && <ul className="municipality-contact-list"><Contact title="Dirección" field={municipality.direccion} Icon={MapPin} /><Contact title="Teléfono institucional" field={municipality.telefono} type="phone" Icon={Phone} /><Contact title="Correo de contacto" field={municipality.correo} type="email" Icon={Mail} /><Contact title="Sitio web" field={municipality.sitioWeb} type="web" Icon={Globe} /></ul>}
      {tab === "registros" && allRecords.length > 0 && <section className="municipality-records">
        <form className="municipality-record-filters" onSubmit={(event) => event.preventDefault()} aria-label="Filtrar registros municipales">
          <InvestmentAreaFilters areas={data.areas} filters={filters} setFilters={setFilters} />
          <label>Estado<select value={params.get("estado") ?? ""} onChange={(event) => setFilter("estado", event.target.value)}><option value="">Todos los estados</option>{states.map((state) => <option key={state}>{state}</option>)}</select></label>
          <label>Año<select value={year} onChange={(event) => changeYear(event.target.value)}><option value="">Todos los años</option>{years.map((year) => <option key={year}>{year}</option>)}</select></label>
          <button type="button" className="ws-button ws-secondary" onClick={onClearFilters}><RotateCcw size={15} aria-hidden="true" />Limpiar filtros</button>
        </form>
        {!rows.length && <p className="ws-empty" role="status">No hay registros que coincidan con los filtros.</p>}
        {rows.length > 0 && <ul className="municipality-record-list">{rows.map((item) => <li key={item.key}><div><small>{item.kind === "recursos" ? "Recurso" : "Proyecto"} · {item.anio}</small><strong>{item.nombre}</strong><AreaLabel areas={data.areas} id={item.categoria_id} subareaId={item.subareaId} /><Badge value={item.estado} />{item.monto > 0 && <span>{money.format(item.monto)}</span>}</div><div className="ws-actions"><button className="ws-button ws-secondary" type="button" onClick={() => setSelected(item)} aria-haspopup="dialog" aria-label={`Detalle de ${item.nombre}`}><Eye size={15} aria-hidden="true" />Detalle</button>{getRecordPoint(item) && <button type="button" className="ws-button ws-secondary" onClick={(event) => onLocateRecord(item, event.detail === 0)}><MapPin size={15} aria-hidden="true" />Ver en mapa</button>}</div></li>)}</ul>}
      </section>}
    </div>
    {selected && <Dialog title="Detalle del registro municipal" onClose={() => setSelected(null)}><RecordDetails item={selected} kind={selected.kind} areas={data.areas} zonas={data.zonas} /><div className="ws-actions"><RecordHistoryLink user={user} kind={selected.kind} item={selected} />{getRecordPoint(selected) && <button className="ws-button" type="button" onClick={(event) => { const fromKeyboard = event.detail === 0; setSelected(null); requestAnimationFrame(() => onLocateRecord(selected, fromKeyboard)); }}>Ver en mapa</button>}<button type="button" className="ws-button ws-secondary" onClick={() => setSelected(null)}>Cerrar detalle</button></div></Dialog>}
  </article>;
}
