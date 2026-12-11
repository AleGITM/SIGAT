import { useState } from "react";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { Link } from "react-router-dom";
import useReducedMotion from "../../hooks/useReducedMotion";
import { money, number } from "../../utils/format";
import { localZoneOptions } from "../../services/localZones";
import { usePortfolio } from "../../context/portfolioState";
import useAnalysisZones from "../../hooks/useAnalysisZones";
import useSavedPolygons from "../../hooks/useSavedPolygons";
import { savedSelection } from "../../services/savedPolygons";
import { communeName, communes } from "../../data/territory";
import { readSpatialFilters, resolveSpatialZones, spatialMapParams } from "../../services/analysisStore";
import { AreaFilter, AreaLabel } from "../areas/AreaIdentity";
import ChartPanel from "../charts/ChartPanel";
import "../charts/InvestmentCharts.css";
import { DataTable, ModuleHeader } from "../workspace/Workspace";
import SpatialAnalysis from "./SpatialAnalysis";
import { investmentTypes } from "../../services/territorialAnalysis";

function SpatialChart({ title, dimension, metric, rows, labels, colors, table }) {
  const reduced = useReducedMotion();
  const [chart, setChart] = useState("barras");
  const mode = chart === "linea" && dimension !== "anio" ? "barras" : chart;
  const Chart = mode === "distribucion" ? Doughnut : mode === "linea" ? Line : Bar;
  const format = (row) => metric === "cantidad" ? number.format(row.cantidad) : money.format(BigInt(row[metric]));
  return <>
    <label>Gráfico<select value={mode} onChange={(event) => setChart(event.target.value)}>
      <option value="barras">Barras</option><option value="distribucion">Distribución</option>
      <option value="linea" disabled={dimension !== "anio"}>Línea temporal</option>
    </select></label>
    <ChartPanel title={title} panelClass="dash-panel" chartClass="dash-chart"
      chart={<Chart role="img" aria-label="Distribución espacial, valores disponibles en la tabla"
        data={{ labels, datasets: [{ data: rows.map((row) => Number(row[metric])),
          backgroundColor: mode === "distribucion" && dimension !== "area"
            ? rows.map((_, index) => ["#167d8d", "#8973ba", "#3b9965", "#e68b35", "#c077a5"][index % 5]) : colors,
          borderColor: mode === "linea" ? "#167d8d" : undefined,
        }] }}
        options={{ responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
          ...(mode === "distribucion" ? { cutout: "65%" } : { scales: { y: { beginAtZero: true, ticks: {
            precision: metric === "cantidad" ? 0 : undefined,
          } } } }),
          plugins: { legend: { display: mode === "distribucion", position: "bottom" },
            tooltip: { callbacks: { label: ({ dataIndex }) => format(rows[dataIndex]) } } },
        }} />}>
      {table}
    </ChartPanel>
  </>;
}

export default function SpatialWorkspace({ title, route, showReports, mapOrigin }) {
  const { params, setFilters } = route;
  const data = usePortfolio();
  const setFilter = (key, value) => setFilters({ [key]: value, ...(key === "area" && { categoria: null }) });
  const { zones } = useAnalysisZones();
  const selection = params.get("analisis");
  const comparison = params.get("compararSuperficies") === "1";
  const { layers, refresh } = useSavedPolygons(savedSelection(selection));
  const { selected, missing } = resolveSpatialZones([...zones, ...layers.rows], selection);
  const filters = readSpatialFilters(params);
  const years = [...new Set([...data.recursos, ...data.proyectos].map((item) => item.anio))].sort((a, b) => b - a);
  const mapParams = spatialMapParams(mapOrigin?.split("?")[1], selection, filters);
  const reportParams = new URLSearchParams({ analisis: selection });
  if (comparison) {
    mapParams.set("compararSuperficies", "1");
    reportParams.set("compararSuperficies", "1");
  } else mapParams.delete("compararSuperficies");
  Object.entries(filters).forEach(([key, value]) => { if (value) reportParams.set(key, value); });

  return <section className="sigat-workspace sigat-dashboard" aria-label="Análisis de inversiones por superficie">
    <ModuleHeader eyebrow="Selección territorial temporal" title={title}>
      <Link className="ws-button ws-secondary" to={`/mapa?${mapParams}`}>Volver al mapa</Link>
      {showReports && <Link className="ws-button ws-secondary" to={`/reportes?${reportParams}`} state={{ mapOrigin }}>Consultar en Reportes</Link>}
      <button className="ws-button ws-secondary" type="button" onClick={() => setFilters({ analisis: null, compararSuperficies: null })}>Quitar selección territorial</button>
    </ModuleHeader>
    {selected.length > 0 && <>
      <p className="ws-note">{selected.map((item) => item.nombre).join(" · ")}</p>
      <form className="ws-filters dashboard-filters" aria-label="Filtros de inversión espacial" onSubmit={(event) => event.preventDefault()}>
        <label>Comuna<select value={filters.comuna} onChange={(event) => setFilter("comuna", event.target.value)}>
          <option value="">Todas las comunas</option>{communes.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select></label>
        <AreaFilter areas={data.areas} value={filters.area} onChange={(value) => setFilter("area", value)} name="area" />
        <label>Año<select value={filters.anio} onChange={(event) => setFilter("anio", event.target.value)}>
          <option value="">Todos los años</option>{years.map((year) => <option key={year}>{year}</option>)}
        </select></label>
        <label>Zona local<select value={filters.zona} onChange={(event) => setFilter("zona", event.target.value)}>
          <option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Tipo de registro<select value={filters.tipo} onChange={(event) => setFilter("tipo", event.target.value)}>
          <option value="">Todos los tipos</option>{Object.entries(investmentTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="button" className="ws-button ws-secondary" onClick={() => setFilters(Object.fromEntries([...Object.keys(filters), "categoria"].map((key) => [key, null])))}>Limpiar filtros</button>
      </form>
    </>}
    {layers.loading && layers.rows.length === 0 ? <p role="status">Cargando polígonos guardados…</p>
      : layers.error ? <p role="alert">{layers.error} <button type="button" className="ws-text-button" onClick={refresh}>Reintentar</button></p>
      : missing.length > 0 ? <p role="status">Ya no están disponibles: {missing.join(", ")}. Se conservan las demás zonas.{" "}
      {selected.length > 0 && <button type="button" className="ws-button ws-secondary"
        onClick={() => setFilter("analisis", selected.map((zone) => zone.id).join(","))}>Confirmar selección restante</button>}</p>
      : <SpatialAnalysis zones={selected} filters={filters} comparison={comparison}
        onModeChange={(enabled) => setFilter("compararSuperficies", enabled ? "1" : null)} areas={data.areas} localZones={data.zonas} renderChart={(options) => <SpatialChart {...options} />}>
      {(result) => <>
        {result.cantidad > result.registros.length && <p className="ws-note">Se muestran hasta {result.registros.length} registros. Los totales incluyen todas las coincidencias.</p>}
        <DataTable rows={result.registros.map((row) => ({ ...row, key: `${row.tipo}:${row.id}` }))}
          caption="Registros de la selección territorial" columns={[
            { label: "Registro", render: (row) => row.nombre },
            { label: "Tipo", render: (row) => investmentTypes[row.tipo] },
            { label: "Comuna", render: (row) => communeName(row.comunaId) },
            { label: "Área", render: (row) => <AreaLabel areas={data.areas} id={row.areaId} /> },
            { label: "Año", render: (row) => row.anio },
            { label: "Monto CLP", render: (row) => money.format(BigInt(row.clp)) },
          ]} />
      </>}
    </SpatialAnalysis>}
  </section>;
}
