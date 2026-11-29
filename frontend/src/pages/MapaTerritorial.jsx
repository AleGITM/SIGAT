import { lazy, Suspense, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, Maximize2 } from "lucide-react";
import { getMunicipalBuildingPoint } from "../data/territory";
import useMunicipalities from "../hooks/useMunicipalities";
import useRouteFilters from "../hooks/useRouteFilters";
import useDemoData from "../hooks/useDemoData";
import { normalizeText } from "../utils/normalizeText";
import { ModuleHeader } from "../components/workspace/Workspace";
import MunicipalityCard from "../components/territory/MunicipalityCard";
import AnalysisPanel from "../components/territory/AnalysisPanel";
import TerritorialSources from "../components/territory/TerritorialSources";
import "./MapaTerritorial.css";

const RegionalMap = lazy(() => import("../components/territory/RegionalMap"));
const emptyCatalog = [];

export default function MapaTerritorial() {
  const { params, setFilter, resetFilters } = useRouteFilters("mapa-regional");
  const data = useDemoData();
  const [recordTarget, setRecordTarget] = useState(null);
  const [revision, setRevision] = useState(0);
  const [analysisError, setAnalysisError] = useState("");
  const mapRef = useRef(null);
  const selectedCut = params.get("municipio") || null;
  const mode = params.get("modo") === "analizar" ? "analizar" : "explorar";
  const catalog = useMunicipalities();
  const detail = useMunicipalities(mode === "explorar" ? selectedCut : null);
  const municipalities = catalog.data ?? emptyCatalog;
  const selected = detail.data;
  const catalogSelection = municipalities.find((item) => item.id === selectedCut);
  const selectionForMap = selected ?? catalogSelection;
  const visible = municipalities.filter((item) => normalizeText(`${item.nombre} ${item.municipalidad} ${item.id} ${(item.aliases ?? []).join(" ")}`).includes(normalizeText(params.get("buscar"))) && (!params.get("provincia") || item.provincia === params.get("provincia")));
  const select = (id) => { setFilter("municipio", id); setRecordTarget(null); setRevision((value) => value + 1); };
  const retryDetail = () => {
    detail.retry();
    if (catalog.status === "error") catalog.retry();
  };
  const showRegion = () => { setFilter("municipio", ""); setRecordTarget(null); setRevision((value) => value + 1); };
  const locate = (record) => { setRecordTarget(record); setRevision((value) => value + 1); mapRef.current?.scrollIntoView({ block: "nearest", behavior: "auto" }); };
  const clearRecordFilters = () => {
    const next = new URLSearchParams(params);
    ["area", "estado", "anio"].forEach((key) => next.delete(key));
    resetFilters(next);
  };
  return <section className="sigat-workspace territorial-workspace">
    <ModuleHeader eyebrow="Región de O’Higgins" title="Mapa territorial" description="Explora las 33 comunas. Selecciona una municipalidad para consultar sus contactos, recursos y proyectos.">
      <Link className="ws-button ws-secondary" to="/zonas">Distritos de San Fernando</Link>
    </ModuleHeader>
    <div className="territorial-layout">
      <div className="regional-map-panel" ref={mapRef}>
        <div className="regional-map-toolbar"><div className="map-modes" role="group" aria-label="Modo del mapa"><button type="button" aria-pressed={mode === "explorar"} onClick={() => setFilter("modo", "explorar")}>Explorar</button><button type="button" aria-pressed={mode === "analizar"} onClick={() => setFilter("modo", "analizar")}>Analizar zona</button></div><button className="ws-button ws-secondary" type="button" onClick={showRegion}><Maximize2 size={15} aria-hidden="true" />Ver región completa</button></div>
        <div className="regional-map-frame" role="region" aria-label="Mapa interactivo de las comunas de O’Higgins">
          <Suspense fallback={<div className="regional-map-loading" role="status">Cargando el mapa territorial…</div>}><RegionalMap municipalities={municipalities} selectedId={selectedCut} selectedMunicipality={selectionForMap} recordTarget={mode === "analizar" || recordTarget?.comunaId === selectedCut ? recordTarget : null} revision={revision} onSelect={select} mode={mode} data={data} onAnalysisError={setAnalysisError} onSelectZone={(id) => setFilter("zona", id)} /></Suspense>
        </div>
        {analysisError && <p className="map-status" role="alert">{analysisError}</p>}
      </div>
      <aside className="territorial-browser" aria-label="Catálogo y ficha de municipalidades">
        {mode === "analizar" ? <AnalysisPanel data={data} selectedId={params.get("zona")} onSelect={(id) => setFilter("zona", id)} onLocateRecord={locate} /> : <>
          <div className="municipality-picker">
            <label>Municipalidad<select value={catalogSelection?.id ?? ""} disabled={catalog.status !== "ready"} onChange={(event) => select(event.target.value)}>
              <option value="">Selecciona una de las 33 comunas</option>
              {municipalities.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.id}</option>)}
            </select></label>
            {catalog.status === "loading" && <p className="ws-summary" role="status">Cargando municipalidades…</p>}
            {catalog.status === "error" && <p className="ws-error" role="alert">No se pudo cargar el catálogo municipal. <button type="button" className="ws-button ws-secondary" onClick={catalog.retry}>Reintentar catálogo</button></p>}
          </div>
          {selectedCut ? <>
            <button type="button" className="municipality-back" onClick={showRegion}>Volver al catálogo de comunas</button>
            {detail.status === "loading" && <p className="ws-summary" role="status">Cargando ficha municipal…</p>}
            {detail.status === "error" && <p className="ws-error" role="alert">No se pudo cargar la ficha municipal. <button type="button" className="ws-button ws-secondary" onClick={retryDetail}>Reintentar ficha</button></p>}
            {detail.status === "ready" && (selected
              ? <MunicipalityCard key={selected.id} municipality={selected} data={data} params={params} setFilter={setFilter} onClearFilters={clearRecordFilters} onLocateBuilding={() => { setRecordTarget(null); setRevision(revision + 1); }} onLocateRecord={locate} />
              : <p className="ws-empty" role="status">No se encontró la municipalidad solicitada.</p>)}
          </> : <>
            <form className="municipality-search" onSubmit={(event) => event.preventDefault()}><label>Buscar comuna o código<input type="search" value={params.get("buscar") ?? ""} onChange={(event) => setFilter("buscar", event.target.value)} placeholder="Nombre o código CUT" /></label><label>Provincia<select value={params.get("provincia") ?? ""} onChange={(event) => setFilter("provincia", event.target.value)}><option value="">Todas las provincias</option>{[...new Set(municipalities.map((item) => item.provincia))].map((province) => <option key={province}>{province}</option>)}</select></label><button className="ws-button ws-secondary" type="button" onClick={() => resetFilters()}>Limpiar búsqueda</button></form>
            {catalog.status === "ready" && <>
              <p className="ws-summary" role="status">{visible.length} de {municipalities.length} comunas</p>
              <ul className="municipality-catalog">{visible.map((item) => <li key={item.id}><button type="button" onClick={() => select(item.id)}><Building2 size={19} aria-hidden="true" /><span><strong>{item.nombre}</strong><small>{item.provincia} · {item.id}{!getMunicipalBuildingPoint(item) ? " · Punto pendiente" : ""}</small></span></button></li>)}</ul>
              {!visible.length && <p className="ws-empty" role="status">No hay comunas que coincidan con la búsqueda.</p>}
            </>}
          </>}
        </>}
      </aside>
    </div>
    <TerritorialSources municipality={selected} />
  </section>;
}
