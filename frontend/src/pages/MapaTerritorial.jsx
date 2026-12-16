import TerritorialSelect from "../components/territory/TerritorialSelect";
import { districtOptions, municipalityOptions } from "../services/territorialOptions";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Building2, Layers2, Maximize2, ScanLine } from "lucide-react";
import { communeName, getMunicipalBuildingPoint, getRecordPoint, regionBounds } from "../data/territory";
import useDistricts from "../hooks/useDistricts";
import useMunicipalities from "../hooks/useMunicipalities";
import { useInvestmentFilters } from "../hooks/useRouteFilters";
import { analysisStore, resolveAnalysisZone, resolveSpatialZones, readClassification, readSpatialFilters } from "../services/analysisStore";
import useAnalysisZones from "../hooks/useAnalysisZones";
import useSavedPolygons, { useLoadedPolygons } from "../hooks/useSavedPolygons";
import { isSavedPolygon, savedPolygons, savedSelection } from "../services/savedPolygons";
import SavedPolygonLibrary from "../components/territory/SavedPolygonLibrary";
import { inPeriod } from "../services/periods";
import { filterTerritorialRecords, matchesClassification, territorialRecords } from "../services/territorialAnalysis";
import { useAuth } from "../context/useAuth";
import { usePortfolio } from "../context/portfolioState";
import { officialSurfaceId } from "../services/officialSurfaces";
import { normalizeText } from "../utils/normalizeText";
import { AreaLegend } from "../components/areas/AreaIdentity";
import { ModuleHeader } from "../components/workspace/Workspace";
import MapLayersControl from "../components/territory/MapLayersControl";
import MunicipalityCard from "../components/territory/MunicipalityCard";
import AnalysisPanel from "../components/territory/AnalysisPanel";
import TerritorialTools from "../components/territory/TerritorialTools";
import TerritorialSources from "../components/territory/TerritorialSources";
import "./MapaTerritorial.css";

const RegionalMap = lazy(() => import("../components/territory/RegionalMap"));
const emptyCatalog = [];

export default function MapaTerritorial() {
  const { user } = useAuth();
  // Desmontar borradores, resultados y capas privadas al cambiar de cuenta.
  return <TerritorialMap key={user?.id ?? "publico"} />;
}

function TerritorialMap() {
  const { params, setFilter, setFilters, resetFilters } = useInvestmentFilters("mapa-regional");
  const data = usePortfolio();
  const { user, sessionVersion, isSessionUsable } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { zones: temporaryZones } = useAnalysisZones();
  const loaded = useLoadedPolygons(user?.id);
  const [libraryAction, setLibraryAction] = useState(null);
  const [editingSaved, setEditingSaved] = useState(false);
  const [dirtySaved, setDirtySaved] = useState(false);
  const [savingSaved, setSavingSaved] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const action = libraryAction && libraryAction.sessionVersion === sessionVersion ? libraryAction.action : null;
  const setAction = (action) => setLibraryAction({ action, sessionVersion });
  const savedNavigation = useRef(null);
  useEffect(() => {
    if (action || !savedNavigation.current) return;
    const navigation = savedNavigation.current;
    savedNavigation.current = null;
    if (isSessionUsable(sessionVersion) && navigation.sessionVersion === sessionVersion) setFilters(navigation.filters);
  }, [action, sessionVersion, isSessionUsable, setFilters]);
  const [target, setTarget] = useState(null);
  const [mapPick, setMapPick] = useState(null);
  const [showTools, setShowTools] = useState(false);
  const [financialResult, setFinancialResult] = useState(null);
  const [toolOverlay, setToolOverlay] = useState(null);
  const [navigationVersion, setNavigationVersion] = useState(0);
  const toolContext = useMemo(() => ({ location, navigationVersion, showTools }), [location, navigationVersion, showTools]);
  const activePick = mapPick?.context === toolContext ? mapPick : null;
  const activeOverlay = toolOverlay?.context === toolContext ? toolOverlay : null;
  const [analysisError, setAnalysisError] = useState("");
  const mapRef = useRef(null);
  const pickerRef = useRef(null);
  const previousSelection = useRef(null);
  const selectedCut = params.get("municipio") || null;
  const districtId = params.get("distrito");
  const mode = params.get("modo") === "analizar" ? "analizar" : "explorar";
  const [snapOfficial, setSnapOfficial] = useState(false);
  const [basemap, setBasemap] = useState("mapa");
  const [layers, setLayers] = useState(() => ({
    base: true, communes: true, districts: Boolean(districtId), buildings: true, investments: true, surfaces: true,
  }));
  const showDistricts = layers.districts;
  const districtData = useDistricts(showDistricts || (snapOfficial && mode === "analizar") ? selectedCut : null, "2024", true);
  const districts = districtData.districts;
  const selectedDistrict = districts.find(({ codigo }) => codigo === districtId);
  useEffect(() => {
    const previous = previousSelection.current;
    previousSelection.current = selectedCut;
    if (selectedCut || !previous) return;
    (document.getElementById(`commune-option-${previous}`) ?? pickerRef.current)?.focus({ preventScroll: true });
  }, [selectedCut]);
  const catalog = useMunicipalities();
  const detail = useMunicipalities(mode === "explorar" ? selectedCut : null);
  const municipalities = catalog.data ?? emptyCatalog;
  const selected = detail.data;
  const catalogSelection = municipalities.find((item) => item.id === selectedCut);
  const requestedZoneId = params.get("zona");
  const focusId = params.get("foco") || requestedZoneId;
  const requestedSavedIds = [...new Set([...savedSelection(params.get("analisis")), ...savedSelection(focusId), ...loaded.ids])].slice(0, 20);
  const saved = useSavedPolygons(mode === "analizar" || showTools ? requestedSavedIds : [], mode === "analizar" && !showTools);
  const zones = [...requestedSavedIds.flatMap((id) => saved.layers.rows.filter((record) => record.id === id)), ...temporaryZones];
  const defaultZone = resolveAnalysisZone(zones, requestedZoneId);
  const selectedZone = resolveAnalysisZone(zones, focusId);
  const spatialIds = params.get("analisis");
  const comparison = params.get("compararSuperficies") === "1";
  const { selected: spatialSelection, missing: missingZones } = spatialIds === null
    ? { selected: defaultZone ? [defaultZone] : [], missing: requestedZoneId && !defaultZone ? [requestedZoneId] : [] }
    : resolveSpatialZones(zones, spatialIds);
  const comparing = !showTools && mode === "analizar" && comparison && spatialSelection.length > 1 && missingZones.length === 0;
  const spatialFilters = useMemo(() => readSpatialFilters(new URLSearchParams(location.search), true), [location.search]);
  const classification = readClassification(params);
  const spatialKey = JSON.stringify([spatialSelection, spatialFilters, missingZones, comparing]);
  const markFinancialResult = useCallback((data) => {
    setFinancialResult(data ? { key: spatialKey, data } : null);
  }, [spatialKey]);
  const scope = mode === "analizar" ? "analizar" : selectedCut ?? "region";
  const linkedKind = params.get("tipoRegistro");
  const linkedId = params.get("registro");
  const linked = mode === "explorar" && selectedCut && ["recursos", "proyectos"].includes(linkedKind)
    ? data[linkedKind].find((record) => record.comunaId === selectedCut && String(record.id) === linkedId) : null;
  const linkedTarget = useMemo(() => {
    const point = linked && getRecordPoint(linked);
    return point ? { scope, point, record: { ...linked, kind: linkedKind }, type: "point" } : null;
  }, [linked, linkedKind, scope]);
  const districtTarget = useMemo(() => showDistricts && selectedDistrict
    ? { scope, type: "polygon", geometry: selectedDistrict.geometry } : null, [scope, selectedDistrict, showDistricts]);
  const selectedTarget = target?.scope === scope ? target : districtTarget ?? linkedTarget;
  const activeTarget = selectedTarget?.record && !matchesClassification(selectedTarget.record, classification)
    ? null : selectedTarget;
  const { recursos, proyectos } = data;
  const records = useMemo(() => territorialRecords({ recursos, proyectos }, { includeCancelled: mode === "explorar" }),
    [recursos, proyectos, mode]);
  const locatedRecords = useMemo(() => {
    if (mode !== "analizar") return activeTarget?.record ? [{ record: activeTarget.record, point: activeTarget.point }] : [];
    return filterTerritorialRecords(records, spatialFilters).flatMap((record) => {
      if (!inPeriod(record, spatialFilters)) return [];
      const point = getRecordPoint(record);
      return point ? [{ record, point }] : [];
    });
  }, [mode, records, spatialFilters, activeTarget]);
  const markerAreas = new Set(locatedRecords.map(({ record }) => record.categoria_id));
  const areasOnMap = data.areas.filter((area) => markerAreas.has(area.id));
  const visible = municipalities.filter((item) => normalizeText(`${item.nombre} ${item.municipalidad} ${item.id} ${(item.aliases ?? []).join(" ")}`).includes(normalizeText(params.get("buscar"))) && (!params.get("provincia") || item.provincia === params.get("provincia")));
  const recordFilters = { area: null, categoria: null, subarea: null, anio: null, periodicidad: null, mes: null, trimestre: null, semestre: null };
  const municipalityFilters = {
    pestana: null, estado: null, tipoRegistro: null, registro: null, distrito: null,
    ...(mode === "explorar" && recordFilters),
  };
  const select = (id) => {
    if ((id || null) === selectedCut) return;
    setTarget(id ? { scope: mode === "analizar" ? scope : id, type: "municipality" } : null);
    setFilters({ ...municipalityFilters, municipio: id }, {
      replace: Boolean(selectedCut) || !id,
      state: id && (location.state?.fromCatalog || !selectedCut) ? { fromCatalog: true } : null,
    });
  };
  const selectDistrict = (district) => {
    setTarget(district ? { scope, type: "polygon", geometry: district.geometry } : { scope, type: "municipality" });
    setFilter("distrito", district?.codigo ?? null);
  };
  const retryDetail = () => {
    detail.retry();
    if (catalog.status === "error") catalog.retry();
  };
  const showRegion = () => {
    setNavigationVersion((version) => version + 1);
    setTarget({ scope, type: "region" });
  };
  const returnToCatalog = () => {
    setTarget(null);
    if (location.state?.fromCatalog) navigate(-1);
    else select(null);
  };
  const locate = (point, record, fromKeyboard) => {
    if (!point) return;
    setNavigationVersion((version) => version + 1);
    setTarget({ scope, point, record, type: "point" });
    mapRef.current?.scrollIntoView({ block: window.matchMedia("(max-width: 1150px)").matches ? "start" : "nearest" });
    if (fromKeyboard) mapRef.current?.focus({ preventScroll: true });
  };
  const changeMode = (nextMode) => {
    setMapPick(null);
    if (mode === nextMode) return;
    setTarget(null);
    setAnalysisError("");
    setFilter("modo", nextMode === "analizar" ? nextMode : null, { replace: false, state: null });
  };
  function selectPanel(panel) {
    if (savingSaved || (panel === "herramientas" && showTools)) return;
    if (dirtySaved && panel === "herramientas" && window.confirm("¿Descartar los cambios de geometría sin guardar?") === false) return;
    setMapPick(null);
    setToolOverlay(null);
    setShowTools(panel === "herramientas");
    if (panel !== "herramientas") changeMode(panel);
  }
  function pickOnMap(callback) {
    setMapPick({ context: toolContext, callback });
    mapRef.current?.scrollIntoView({ block: "nearest" });
  }
  function markToolPoints(points, proximity) {
    const [[south, west], [north, east]] = regionBounds;
    const [lon, lat] = proximity?.centro ?? [];
    const inMap = lat >= south && lat <= north && lon >= west && lon <= east;
    const target = proximity
      ? (inMap || proximity.cantidad > 0 ? { point: proximity.centro, radius: proximity.radioMetros } : null)
      : (points.length === 1 ? { point: points[0] } : null);
    setToolOverlay(points.length || proximity ? { context: toolContext, points, target, proximity } : null);
  }
  const selectZone = (id) => {
    if (window.location.pathname !== location.pathname) return;
    // Una selección reciente puede estar en la URL mientras React confirma la navegación.
    const next = new URLSearchParams(window.location.search);
    next.set("foco", id);
    resetFilters(next);
  };
  const frameZone = (id, fromKeyboard) => {
    const zone = zones.find((item) => item.id === id);
    if (!zone) return;
    selectZone(id);
    setTarget(zone.official ? { scope, official: zone.official } : { scope, type: "polygon", geometry: zone.geometry });
    mapRef.current?.scrollIntoView({ block: "nearest" });
    if (fromKeyboard) mapRef.current?.focus({ preventScroll: true });
  };
  function analyzeOfficial(reference, name) {
    try {
      const current = spatialSelection.map(({ id }) => id);
      if (current.length >= 20 && !current.includes(officialSurfaceId(reference))) {
        setAnalysisError("Retira una superficie del análisis antes de añadir otra.");
        return;
      }
      const zone = analysisStore.addOfficial(reference, name);
      const ids = [...new Set([...current, zone.id])];
      setAnalysisError("");
      setShowTools(false);
      setMapPick(null);
      setToolOverlay(null);
      setTarget({ scope: "analizar", official: zone.official });
      setFilters({ modo: "analizar", foco: zone.id, analisis: ids.join(",") });
    } catch (error) {
      setAnalysisError(error.message);
    }
  }
  function loadSaved(id) {
    const ids = [...new Set([...requestedSavedIds, id])];
    if (ids.length > 20) { setAnalysisError("Retira un polígono guardado del mapa antes de cargar otro."); return; }
    loaded.setIds(ids);
    setFilters({ foco: id });
    setAnalysisError("");
  }
  function removeZone(id) {
    try {
      if (isSavedPolygon(id)) {
        loaded.setIds(requestedSavedIds.filter((savedId) => savedId !== id));
        setFilters({
          ...(spatialIds !== null && { analisis: spatialIds.split(",").filter((zoneId) => zoneId !== id).join(",") || "-" }),
          ...(requestedZoneId === id && { zona: null }),
          ...(selectedZone?.id === id && { foco: null }),
        });
      } else {
        analysisStore.remove(id);
        const fallback = analysisStore.getSnapshot().zones.at(-1)?.id;
        if (requestedZoneId === id || selectedZone?.id === id || spatialIds !== null) setFilters({
          ...(spatialIds !== null && { analisis: spatialIds.split(",").filter((zoneId) => zoneId !== id).join(",") || "-" }),
          ...(requestedZoneId === id && { zona: fallback }),
          ...(selectedZone?.id === id && { foco: fallback }),
        });
      }
      setAnalysisError("");
      return true;
    } catch (error) {
      setAnalysisError(error.message);
      return false;
    }
  }
  function handleSaved(record) {
    if (!isSessionUsable(sessionVersion)) return;
    setAction(null);
    saved.refresh();
    setSavedNotice("Polígono guardado.");
    if (action.type !== "save") return;
    if (requestedSavedIds.length >= 20) {
      setSavedNotice("Polígono guardado en la biblioteca. Retira un polígono guardado del mapa para cargarlo.");
      return;
    }
    loaded.setIds([...requestedSavedIds, record.id]);
    const previous = action.record.id;
    try {
      analysisStore.remove(previous);
    } catch {
      setSavedNotice("Polígono guardado en la biblioteca. Se conservó también el temporal de esta pestaña.");
      return;
    }
    const nextSelection = spatialSelection.map((zone) => zone.id === previous ? record.id : zone.id);
    // El diálogo debe desmontarse para retirar su bloqueo de navegación.
    savedNavigation.current = { sessionVersion, filters: {
      foco: record.id,
      ...(requestedZoneId === previous && { zona: null }),
      analisis: nextSelection.join(",") || "-",
    } };
  }
  async function updateSavedGeometry(zone, geometry, signal) {
    const record = await savedPolygons.update(zone, { geometry }, signal);
    if (isSessionUsable(sessionVersion)) {
      saved.refresh();
      setSavedNotice("Geometría guardada.");
    }
    return record;
  }
  const clearRecordFilters = () => setFilters({ ...recordFilters, estado: null });
  return <section className="sigat-workspace territorial-workspace">
    <ModuleHeader eyebrow="Región de O’Higgins" title="Mapa territorial" />
    <div className="map-toolbar" role="group" aria-label="Herramientas del mapa">
      <div className="map-modes" role="group" aria-label="Operación en el mapa">
        <button type="button" disabled={savingSaved} aria-pressed={!showTools && mode === "explorar"} onClick={() => selectPanel("explorar")}><Building2 size={16} aria-hidden="true" />Explorar comunas</button>
        <button type="button" disabled={savingSaved} aria-pressed={!showTools && mode === "analizar"} onClick={() => selectPanel("analizar")}><Layers2 size={16} aria-hidden="true" />Analizar zonas</button>
        <button type="button" disabled={savingSaved} aria-pressed={showTools} onClick={() => selectPanel("herramientas")}><ScanLine size={16} aria-hidden="true" />Consultas y mediciones</button>
      </div>
      <div className="map-toolbar-actions">
        <button className="ws-button ws-secondary" type="button" onClick={showRegion}><Maximize2 size={15} aria-hidden="true" />Ver región completa</button>
        <MapLayersControl layers={layers} onChange={(key, enabled) => setLayers((current) => ({ ...current, [key]: enabled }))}
          districtsLink={selectedCut ? `/zonas?comuna=${encodeURIComponent(selectedCut)}` : "/zonas"} />
      </div>
    </div>
    <div className={comparing ? "territorial-layout territorial-layout-comparison" : "territorial-layout"}>
      <div className="regional-map-panel">
        <div className={["regional-map-frame", ...Object.keys(layers).filter((name) => !layers[name]).map((name) => `map-hide-${name}`)].join(" ")} ref={mapRef} tabIndex={-1} role="region" aria-label="Mapa interactivo de las comunas de O’Higgins">
          <Suspense fallback={<div className="regional-map-loading" role="status">Cargando el mapa territorial…</div>}><RegionalMap municipalities={municipalities} selectedId={selectedCut} scope={scope} target={activeTarget} onSelect={select} districts={districts} selectedDistrictId={districtId} onSelectDistrict={selectDistrict} layers={layers} basemap={basemap} onBasemapChange={setBasemap} snapOfficial={snapOfficial} onOfficialSnapChange={setSnapOfficial} mode={mode} locatedRecords={locatedRecords} areas={data.areas} zones={zones} selectedZoneId={selectedZone?.id} polygonToolsActive={!showTools} comparisonColors={comparing} onSelectZone={selectZone}
            polygonSession={user?.id} onUpdateSaved={updateSavedGeometry}
            onSavedEditChange={(editing, dirty, saving) => { setEditingSaved(editing); setDirtySaved(dirty); setSavingSaved(saving); }} toolOverlay={activeOverlay} analysisZones={spatialSelection} financialResult={mode === "analizar" && financialResult?.key === spatialKey ? financialResult.data : null}
            onPick={activePick && ((point) => { setMapPick(null); activePick.callback(point); })} /></Suspense>
        </div>
        {layers.investments && <AreaLegend areas={areasOnMap} />}
        {analysisError && <p className="map-status" role="alert">{analysisError}</p>}
      </div>
      <aside className="territorial-browser" aria-label="Controles y resultados del mapa">
        {showDistricts && <section className="map-district-panel" aria-label="Distritos censales 2024">
          {mode === "analizar" && <TerritorialSelect label="Comuna de los distritos" name="comuna"
            emptyLabel="Selecciona una comuna" options={municipalityOptions(municipalities)} value={selectedCut ?? ""}
            onChange={(value) => select(value || null)} />}
          {!selectedCut && mode === "explorar" && <p className="ws-note">Selecciona una comuna para ver sus distritos censales de 2024.</p>}
          {districtData.status === "loading" && <p role="status">Cargando distritos censales…</p>}
          {districtData.status === "error" && <p role="alert">No se pudieron cargar los distritos. <button type="button" className="ws-text-button" onClick={districtData.retry}>Reintentar</button></p>}
          {districts.length > 0 && <TerritorialSelect label={`Distrito censal de ${communeName(selectedCut)}`} name="distrito"
            emptyLabel="Todos los distritos" options={districtOptions(districts)} value={selectedDistrict?.codigo ?? ""}
            onChange={(value) => selectDistrict(districts.find(({ codigo }) => codigo === value))} />}
          {selectedDistrict && <div className="ws-actions">
            <button type="button" className="ws-button ws-secondary" onClick={() => selectDistrict(selectedDistrict)}>Encuadrar distrito</button>
            <button type="button" className="ws-button ws-secondary" disabled={editingSaved || savingSaved}
              onClick={() => analyzeOfficial({ distrito: selectedDistrict.codigo }, selectedDistrict.nombre)}>Analizar límite distrital</button>
          </div>}
        </section>}
        {catalogSelection && !showTools && <button type="button" className="ws-button ws-secondary map-official-action" disabled={editingSaved || savingSaved}
          onClick={() => analyzeOfficial({ comuna: selectedCut }, catalogSelection.nombre)}>Analizar límite comunal</button>}
        {!showTools && mode === "analizar" && user && <>
          <SavedPolygonLibrary key={`${user.id}:${sessionVersion}`} library={saved.library} user={user} zones={zones}
            action={action} setAction={setAction} refresh={saved.refresh} locked={editingSaved}
            onLoad={loadSaved} onSaved={handleSaved} onDeleted={(record) => {
              if (!isSessionUsable(sessionVersion)) return;
              if (requestedSavedIds.includes(record.id)) removeZone(record.id);
              setAction(null);
              saved.refresh();
              setSavedNotice("Polígono eliminado.");
            }} />
          {savedNotice && <p role="status">{savedNotice}</p>}
          {saved.layers.error && <p role="alert">{saved.layers.error} <button type="button" className="ws-text-button" onClick={saved.refresh}>Reintentar</button></p>}
        </>}
        <TerritorialTools active={showTools} context={toolContext} areas={data.areas} zones={zones} selectedZone={selectedZone} picking={Boolean(activePick)}
          onPick={pickOnMap} onCancelPick={() => setMapPick(null)} onMarkPoints={markToolPoints}
          onDraw={user ? () => { selectPanel("analizar"); mapRef.current?.scrollIntoView({ block: "nearest" }); } : undefined}
          onSelectCommune={(cut) => {
            setShowTools(false);
            setToolOverlay(null);
            if (mode === "explorar") return select(cut);
            setTarget({ scope: cut, type: "municipality" });
            setFilters({ ...municipalityFilters, municipio: cut, modo: null }, { replace: false });
          }} />
        {showTools ? null : mode === "analizar" ? <AnalysisPanel user={user} data={data} zones={zones} selection={spatialSelection} comparison={comparison}
          savedLoading={saved.layers.loading && saved.layers.rows.length === 0} locked={editingSaved}
          onSave={user ? (record) => setAction({ type: "save", record }) : undefined}
          onComparison={(enabled) => setFilter("compararSuperficies", enabled ? "1" : null)} missingZones={missingZones} filters={spatialFilters} setFilters={setFilters} onResult={markFinancialResult} focusZone={selectedZone}
          onClearFilters={() => setFilters({ comuna: null, area: null, subarea: null, categoria: null, anio: null, zonaLocal: null, tipo: null, periodicidad: null, mes: null, trimestre: null, semestre: null, provinciaAnalisis: null })}
          onChangeSelection={(ids) => setFilter("analisis", ids.join(",") || "-")} onSelect={frameZone} onRemove={removeZone} onLocateRecord={(record, fromKeyboard) => locate(getRecordPoint(record), record, fromKeyboard)} /> : <>
          <div className="municipality-picker">
            <TerritorialSelect label="Municipalidad" name="municipio" inputRef={pickerRef}
              value={catalogSelection?.id ?? ""} disabled={catalog.status !== "ready"} emptyLabel="Selecciona una de las 33 comunas"
              options={municipalityOptions(municipalities)} onChange={(value) => value ? select(value) : returnToCatalog()} />
            {catalog.status === "loading" && <p className="ws-summary" role="status">Cargando municipalidades…</p>}
            {catalog.status === "error" && <p className="ws-error" role="alert">No se pudo cargar el catálogo municipal. <button type="button" className="ws-button ws-secondary" onClick={catalog.retry}>Reintentar catálogo</button></p>}
          </div>
          {selectedCut ? <>
            <button type="button" className="municipality-back" onClick={returnToCatalog}>Volver al catálogo de comunas</button>
            {detail.status === "loading" && <p className="ws-summary" role="status">Cargando ficha municipal…</p>}
            {detail.status === "error" && <p className="ws-error" role="alert">No se pudo cargar la ficha municipal. <button type="button" className="ws-button ws-secondary" onClick={retryDetail}>Reintentar ficha</button></p>}
            {detail.status === "ready" && (selected
              ? <MunicipalityCard key={selected.id} municipality={selected} user={user} data={data} params={params} setFilter={setFilter} setFilters={setFilters} onClearFilters={clearRecordFilters} records={records} onLocateBuilding={(event) => locate(getMunicipalBuildingPoint(selected), null, event.detail === 0)} onLocateRecord={(record, fromKeyboard) => locate(getRecordPoint(record), record, fromKeyboard)} />
              : <p className="ws-empty" role="status">No se encontró la municipalidad solicitada.</p>)}
          </> : <>
            <form className="municipality-search" onSubmit={(event) => event.preventDefault()}><label>Buscar comuna o código<input type="search" value={params.get("buscar") ?? ""} onChange={(event) => setFilter("buscar", event.target.value)} placeholder="Nombre o código CUT" /></label><label>Provincia<select value={params.get("provincia") ?? ""} onChange={(event) => setFilter("provincia", event.target.value)}><option value="">Todas las provincias</option>{[...new Set(municipalities.map((item) => item.provincia))].map((province) => <option key={province}>{province}</option>)}</select></label>{(params.get("buscar") || params.get("provincia")) && <button className="ws-button ws-secondary" type="button" onClick={() => setFilters({ buscar: null, provincia: null })}>Limpiar búsqueda</button>}</form>
            {catalog.status === "ready" && <>
              <p className="ws-summary" role="status">{visible.length} de {municipalities.length} comunas</p>
              <ul className="municipality-catalog">{visible.map((item) => <li key={item.id}><button type="button" id={`commune-option-${item.id}`} onClick={() => select(item.id)}><Building2 size={19} aria-hidden="true" /><span><strong>{item.nombre}</strong><small>{item.provincia} · {item.id}{!getMunicipalBuildingPoint(item) ? " · Punto pendiente" : ""}</small></span></button></li>)}</ul>
              {!visible.length && <p className="ws-empty" role="status">No hay comunas que coincidan con la búsqueda.</p>}
            </>}
          </>}
        </>}
      </aside>
    </div>
    <TerritorialSources municipality={selected} />
  </section>;
}
