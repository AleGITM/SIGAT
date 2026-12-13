import { periodKeys, readPeriod, periodLabel } from "../../services/periods";
import PeriodFilters from "../workspace/PeriodFilters";
import { createPortal } from "react-dom";
import TerritorialSelect from "./TerritorialSelect";
import { communeOptions } from "../../services/territorialOptions";
import { useState } from "react";
import { Link } from "react-router-dom";
import { money } from "../../utils/format";
import { localZoneOptions } from "../../services/localZones";
import { usePortfolio } from "../../context/portfolioState";
import useAnalysisZones from "../../hooks/useAnalysisZones";
import useSavedPolygons from "../../hooks/useSavedPolygons";
import { savedSelection } from "../../services/savedPolygons";
import { communeName } from "../../data/territory";
import { readSpatialFilters, resolveSpatialZones, spatialMapParams } from "../../services/analysisStore";
import { AreaFilter, AreaLabel } from "../areas/AreaIdentity";
import ChartPanel from "../charts/ChartPanel";
import InvestmentChart, { ChartTypeSelect } from "../charts/InvestmentChart";
import "../charts/InvestmentCharts.css";
import { DataTable, ModuleHeader } from "../workspace/Workspace";
import SpatialAnalysis from "./SpatialAnalysis";
import { investmentTypes } from "../../services/territorialAnalysis";

const metricLabels = { cantidad: "Cantidad de registros", recursosClp: "Monto de recursos", presupuesto: "Presupuesto de proyectos" };
function SpatialChart({ title, dimension, metric, rows, colors, table }) {
  const [chart, setChart] = useState("barras");
  const counting = metric === "cantidad";
  const temporal = dimension === "anio";
  const countKey = metric === "presupuesto" ? "proyectos" : "recursos";
  const model = {
    rows: rows.map((row, index) => ({ ...row, year: temporal ? Number(row.clave) : null,
      color: dimension === "area" ? colors[index] : undefined })),
    series: [{ key: metric, label: metricLabels[metric], ...(!counting && temporal && { sizeKey: countKey }) }],
    breakdown: counting ? [{ key: "recursos", label: "Recursos" }, { key: "proyectos", label: "Proyectos" }] : [],
    x: temporal ? { key: "year", label: "Año", unit: "year" }
      : !counting ? { key: countKey, label: "Cantidad de registros", unit: "count" } : null,
    unit: counting ? "count" : "clp", temporal,
  };
  return <ChartPanel title={title} panelClass="dash-panel" chartClass="dash-chart"
    controls={<ChartTypeSelect model={model} selected={chart} onChange={setChart} />}
    chart={<InvestmentChart model={model} selected={chart} label="Distribución espacial, valores disponibles en la tabla" />}>
    {table}
  </ChartPanel>;
}

export default function SpatialWorkspace({ title, route, showReports, mapOrigin, renderExports, district, territory }) {
  const { params, setFilters } = route;
  const [slot, setSlot] = useState(null);
  const data = usePortfolio();
  const setFilter = (key, value) => setFilters({ [key]: value, ...(key === "area" && { categoria: null }) });
  const { zones } = useAnalysisZones();
  const selection = district?.id ?? params.get("analisis");
  const comparison = params.get("compararSuperficies") === "1";
  const { layers, refresh } = useSavedPolygons(savedSelection(selection));
  const { selected, missing } = resolveSpatialZones(district ? [district] : [...zones, ...layers.rows], selection);
  const filters = readSpatialFilters(params);
  // Desde el mapa se respeta la selección original de todos los años.
  if (!params.has("anio") && (mapOrigin || params.get("origen") === "mapa") && !filters.periodicidad) filters.anio = "";
  else Object.assign(filters, readPeriod(params, true));
  const years = [...data.recursos, ...data.proyectos].map((item) => item.anio);
  const mapParams = spatialMapParams(mapOrigin?.split("?")[1], selection, filters);
  const reportParams = new URLSearchParams({ analisis: selection });
  if (!filters.anio) reportParams.set("anio", "todos");
  if (comparison) {
    mapParams.set("compararSuperficies", "1");
    reportParams.set("compararSuperficies", "1");
  } else mapParams.delete("compararSuperficies");
  Object.entries(filters).forEach(([key, value]) => { if (value) reportParams.set(key, value); });

  return <section className="sigat-workspace sigat-dashboard" aria-label="Análisis de inversiones por superficie">
    <ModuleHeader eyebrow="Selección territorial temporal" title={title}>
      {!district && <Link className="ws-button ws-secondary" to={`/mapa?${mapParams}`}>Volver al mapa</Link>}
      {showReports && <Link className="ws-button ws-secondary" to={`/reportes?${reportParams}`} state={{ mapOrigin }}>Consultar en Reportes</Link>}
      {!district && <button className="ws-button ws-secondary" type="button" onClick={() => setFilters({ analisis: null, compararSuperficies: null })}>Quitar selección territorial</button>}
      {renderExports && <div ref={setSlot} className="report-export-slot" />}
    </ModuleHeader>
    {selected.length > 0 && <>
      <p className="ws-note">{!territory && filters.provincia && `Provincia ${filters.provincia} · `}{selected.map((item) => item.nombre).join(" · ")}</p>
      <form className="ws-filters dashboard-filters" aria-label="Filtros de inversión espacial" onSubmit={(event) => event.preventDefault()}>
        {territory ?? <TerritorialSelect name="comuna" label="Comuna" emptyLabel="Todas las comunas" options={communeOptions.filter((c) => !filters.provincia || c.value.startsWith(filters.provincia))}
          value={filters.comuna} onChange={(value) => setFilter("comuna", value)} />}
        <AreaFilter areas={data.areas} value={filters.area} onChange={(value) => setFilter("area", value)} name="area" />
        <PeriodFilters filters={filters} years={years} setFilters={setFilters} allowAll />
        <label>Zona local<select value={filters.zona} onChange={(event) => setFilter("zona", event.target.value)}>
          <option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Tipo de registro<select name="tipo" value={filters.tipo} onChange={(event) => setFilter("tipo", event.target.value)}>
          <option value="">Todos los tipos</option>{Object.entries(investmentTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="button" className="ws-button ws-secondary" onClick={() => setFilters(Object.fromEntries([...Object.keys(filters), ...periodKeys, "categoria", "distrito", "provincia"].map((key) => [key, null])))}>Limpiar filtros</button>
      </form>
    </>}
    {layers.loading && layers.rows.length === 0 ? <p role="status">Cargando polígonos guardados…</p>
      : layers.error ? <p role="alert">{layers.error} <button type="button" className="ws-text-button" onClick={refresh}>Reintentar</button></p>
      : missing.length > 0 ? <p role="status">Ya no están disponibles: {missing.join(", ")}. Se conservan las demás zonas.{" "}
      {selected.length > 0 && <button type="button" className="ws-button ws-secondary"
        onClick={() => setFilter("analisis", selected.map((zone) => zone.id).join(","))}>Confirmar selección restante</button>}</p>
      : <SpatialAnalysis zones={selected} filters={filters} comparison={comparison}
        renderActions={slot && renderExports ? (result, comparing) => createPortal(
          renderExports({ result, comparing, zones: selected, filters }), slot) : undefined}
        onModeChange={(enabled) => setFilter("compararSuperficies", enabled ? "1" : null)} areas={data.areas} localZones={data.zonas} renderChart={(options) => <SpatialChart {...options} title={options.title + " · " + periodLabel(filters)} />}>
      {(result) => <>
        {result.cantidad > result.registros.length && <p className="ws-note">Se muestran hasta {result.registros.length} registros. Los totales incluyen todas las coincidencias.</p>}
        <DataTable rows={result.registros.map((row) => ({ ...row, key: `${row.tipo}:${row.id}` }))}
          caption="Registros de la selección territorial" columns={[
            { label: "Registro", render: (row) => row.nombre },
            { label: "Tipo", render: (row) => investmentTypes[row.tipo] },
            { label: "Comuna", render: (row) => communeName(row.comunaId) },
            { label: "Área", render: (row) => <AreaLabel areas={data.areas} id={row.areaId} /> },
            { label: "Período", render: (row) => periodLabel(filters, row.anio) },
            { label: "Monto CLP", render: (row) => money.format(BigInt(row.clp)) },
          ]} />
      </>}
    </SpatialAnalysis>}
  </section>;
}
