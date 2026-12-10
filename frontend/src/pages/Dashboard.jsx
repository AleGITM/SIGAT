import { ProjectFundingTable } from "../components/registros/ProjectFunding";
import { AreaFilter, AreaLabel, AreaLegend } from "../components/areas/AreaIdentity";
import ChartPanel from "../components/charts/ChartPanel";
import useReducedMotion from "../hooks/useReducedMotion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { localZoneOptions, unassignedZoneScope } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import { useAuth } from "../context/useAuth";
import { hasPermission, PERMISSIONS } from "../config/permissions";
import SpatialWorkspace from "../components/territory/SpatialWorkspace";
import useRouteFilters from "../hooks/useRouteFilters";
import { municipalities, communeName } from "../data/territory";
import { territorialRecords } from "../services/territorialAnalysis";
import { buildDashboardAnalysis } from "../services/dashboardAnalysis";
import { averageClp } from "../utils/clp";
import { money } from "../utils/format";
import { Badge, DataTable, FilteredEmpty, ModuleHeader } from "../components/workspace/Workspace";
import "../components/charts/InvestmentCharts.css";
import "./Dashboard.css";

const titles = { area: "Inversión por área", comuna: "Comparación entre comunas", anual: "Evolución anual", zona: "Inversión por zona" };
const indicatorTitles = { monto: "Monto asignado a recursos", presupuesto: "Presupuesto de proyectos", registros: "Cantidad de registros" };

export default function Dashboard() {
  const route = useRouteFilters("dashboard");
  const { user } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const returnToMap = (event) => {
    if (!state?.mapOrigin || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    navigate(-1);
  };
  if (route.params.has("analisis")) {
    return <SpatialWorkspace title="Dashboard" route={route}
      mapOrigin={state?.mapOrigin}
      showReports={hasPermission(user, PERMISSIONS.VIEW_REPORTS)} />;
  }
  return <ConventionalDashboard route={route} mapOrigin={state?.mapOrigin} onReturnToMap={returnToMap} />;
}

function ConventionalDashboard({ route, mapOrigin, onReturnToMap }) {
  const { params, setFilter, resetFilters } = route;
  const data = usePortfolio();
  const reduced = useReducedMotion();
  const filters = Object.fromEntries(params);
  filters.area = params.get("area") ?? params.get("categoria") ?? "";
  const regionalRecords = territorialRecords(data);
  const territorial = filters.comuna ? regionalRecords.filter((item) => item.comunaId === filters.comuna) : regionalRecords;
  const analysis = buildDashboardAnalysis(data, filters, regionalRecords);
  const chart = ["barras", "distribucion", "linea"].includes(params.get("grafico")) ? params.get("grafico") : "barras";
  const graph = chart === "linea" && analysis.grouping !== "anual" ? "barras" : chart;
  const years = [...new Set([...data.recursos, ...data.proyectos].map((item) => item.anio))].sort((a, b) => b - a);
  const formatValue = (value) => analysis.indicator === "registros" ? new Intl.NumberFormat("es-CL").format(value) : money.format(value);
  const groups = analysis.groups;
  const chartData = { labels: groups.map((item) => item.nombre), datasets: [{ label: indicatorTitles[analysis.indicator], data: groups.map((item) => Number(item.value)), backgroundColor: graph === "distribucion" ? groups.map((item, i) => analysis.grouping === "area" ? item.color : ["#167d8d", "#8973BA", "#3B9965", "#E68B35", "#C077A5"][i % 5]) : groups.map((item) => item.color), borderColor: graph === "distribucion" ? "#fff" : "#167d8d", borderWidth: graph === "distribucion" ? 2 : 0, borderRadius: graph === "barras" ? 5 : undefined, tension: 0.15 }] };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
    plugins: { legend: { display: graph === "distribucion", position: "bottom" }, tooltip: { callbacks: { label: (context) => formatValue(groups[context.dataIndex].value) } } },
    ...(graph === "distribucion" ? { cutout: "65%" } : { scales: { y: { beginAtZero: true, ticks: { precision: analysis.indicator === "registros" ? 0 : undefined, callback: (value) => new Intl.NumberFormat("es-CL", { notation: "compact" }).format(value) }, grid: { color: "#edf1f4" } }, x: { grid: { display: false } } } }),
  };
  const changeArea = (value) => { const next = new URLSearchParams(params); next.delete("categoria"); if (value) next.set("area", value); else next.delete("area"); resetFilters(next); };
  const clear = () => {
    const next = new URLSearchParams(params);
    ["area", "categoria", "anio", "zona", "indicador", "vista", "grafico", "region"].forEach((key) => next.delete(key));
    if (!territorial.length) next.delete("comuna");
    resetFilters(next);
  };
  const back = mapOrigin ?? (filters.comuna ? `/mapa?municipio=${encodeURIComponent(filters.comuna)}` : "/mapa");
  const resourceZones = new Set(analysis.resourceRecords.map((item) => item.zona_id).filter(Boolean)).size;
  return <section className="sigat-dashboard sigat-workspace" aria-label="Análisis territorial">
    <ModuleHeader eyebrow="Panorama territorial" title="Dashboard"><Link className="ws-button ws-secondary" to={back} onClick={onReturnToMap}>Volver al mapa</Link></ModuleHeader>
    {regionalRecords.length > 0 && <form className="ws-filters dashboard-filters" onSubmit={(event) => event.preventDefault()} aria-label="Filtros del Dashboard">
      <label>Territorio<select name="comuna" value={filters.comuna ?? ""} onChange={(event) => setFilter("comuna", event.target.value)}><option value="">Región de O’Higgins</option>{municipalities.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.id}</option>)}</select></label>
      {territorial.length > 0 && <>
      <AreaFilter areas={data.areas} value={filters.area} onChange={changeArea} name="area" />
      <label>Año<select name="anio" value={filters.anio ?? ""} onChange={(event) => setFilter("anio", event.target.value)}><option value="">Todos los años</option>{years.map((year) => <option key={year}>{year}</option>)}</select></label>
      <label>Indicador<select value={analysis.indicator} onChange={(event) => setFilter("indicador", event.target.value)}>{Object.entries(indicatorTitles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Agrupar por<select value={analysis.grouping} onChange={(event) => setFilter("vista", event.target.value)}><option value="area">Área</option><option value="comuna">Comuna</option><option value="anual">Evolución anual</option><option value="zona">Zona de referencia local</option></select></label>
      <label>Gráfico<select value={graph} onChange={(event) => setFilter("grafico", event.target.value)}><option value="barras">Barras</option><option value="distribucion">Distribución</option><option value="linea" disabled={analysis.grouping !== "anual"}>Línea temporal</option></select></label>
      <label>Zona local<select value={filters.zona ?? ""} onChange={(event) => setFilter("zona", event.target.value)}><option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
      <button type="button" className="ws-button ws-secondary" onClick={clear}>Limpiar filtros</button>
      </>}
    </form>}
    {analysis.records.length > 0 && (analysis.grouping === "zona" || filters.zona === "sin-zona") && <p className="ws-note">{unassignedZoneScope}</p>}
    {analysis.records.length > 0 ? <>
      <dl className="dash-summary" aria-label="Indicadores de la selección">
        {analysis.resourceRecords.length > 0 && <div><dt>Recursos</dt><dd>{analysis.resourceRecords.length}</dd></div>}
        {analysis.projects.length > 0 && <div><dt>Proyectos</dt><dd>{analysis.projects.length}</dd></div>}
        {analysis.totalResource > 0 && <><div><dt>Monto asignado</dt><dd>{money.format(analysis.totalResource)}</dd></div><div><dt>Asignación promedio</dt><dd>{money.format(averageClp(analysis.totalResource, analysis.resourceRecords.length))}</dd></div></>}
        {analysis.totalProject > 0 && <div><dt>Presupuesto de proyectos</dt><dd>{money.format(analysis.totalProject)}</dd></div>}
        {resourceZones > 0 && <div><dt>Zonas con recursos</dt><dd>{resourceZones}</dd></div>}
      </dl>
      {groups.length > 0 && <ChartPanel
        title={titles[analysis.grouping]}
        description={`${indicatorTitles[analysis.indicator]} · ${filters.comuna ? communeName(filters.comuna) : "O’Higgins"}`}
        panelClass="dash-panel"
        descriptionClass="dash-description"
        chartClass={`dash-chart ${graph === "distribucion" ? "dashboard-doughnut" : ""}`}
        chart={graph === "distribucion" ? <Doughnut role="img" aria-label="Distribución de los registros seleccionados; detalle en la tabla" data={chartData} options={options} /> : graph === "linea" ? <Line role="img" aria-label="Evolución anual de los registros seleccionados; detalle en la tabla" data={chartData} options={options} /> : <Bar role="img" aria-label="Comparación de los registros seleccionados; detalle en la tabla" data={chartData} options={options} />}
      >
        {analysis.grouping === "area" && graph !== "distribucion" && <AreaLegend areas={data.areas.filter((area) => groups.some((group) => group.id === area.id))} />}
        <DataTable caption="Detalle del indicador por agrupación" rows={groups} columns={[{ label: analysis.grouping === "anual" ? "Año" : "Agrupación", render: (item) => analysis.grouping === "area" ? <AreaLabel areas={data.areas} id={item.id} /> : item.nombre }, { label: indicatorTitles[analysis.indicator], render: (item) => formatValue(item.value) }]} />
      </ChartPanel>}
      <ProjectFundingTable projects={analysis.projects} data={data} />
      <section className="ws-section"><h2>Registros de la selección</h2><DataTable rows={analysis.records} caption="Recursos y proyectos del análisis" columns={[
        { label: "Registro", render: (item) => <><strong>{item.nombre}</strong><small>{item.descripcion}</small></> },
        { label: "Tipo", render: (item) => item.kind === "recursos" ? "Recurso" : "Proyecto" },
        { label: "Comuna", render: (item) => communeName(item.comunaId) },
        { label: "Área", render: (item) => <AreaLabel areas={data.areas} id={item.categoria_id} /> },
        { label: "Año", render: (item) => item.anio },
        { label: "Estado", render: (item) => <Badge value={item.estado} /> },
        { label: "Monto", render: (item) => item.monto > 0 ? money.format(item.monto) : null },
      ]} /></section>
      <p className="dash-footnote">Cálculos sobre los registros vigentes de SIGAT.</p>
    </> : !data.portfolioLoading && !data.portfolioError && (
      regionalRecords.length > 0 ? <FilteredEmpty onClear={clear} />
        : <p className="ws-empty" role="status">{data.recursos.length || data.proyectos.length
          ? "No hay inversiones vigentes." : "Todavía no hay recursos ni proyectos registrados."}</p>
    )}
  </section>;
}
