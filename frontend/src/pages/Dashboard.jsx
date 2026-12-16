import { memo, useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { ProjectFundingTable } from "../components/registros/ProjectFunding";
import PeriodFilters, { MissingDates } from "../components/workspace/PeriodFilters";
import { municipalityMapLink } from "../utils/dashboardLink";
import { readAnalysisFilters } from "../services/analysisStore";
import { periodLabel, isSubannual } from "../services/periods";
import { InvestmentAreaFilters, AreaLabel, AreaLegend } from "../components/areas/AreaIdentity";
import ChartPanel from "../components/charts/ChartPanel";
import InvestmentChart, { ChartTypeSelect } from "../components/charts/InvestmentChart";
import { effectiveChart } from "../components/charts/investmentCharts";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { localZoneOptions, unassignedZoneScope } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import { useAuth } from "../context/useAuth";
import { hasPermission, PERMISSIONS } from "../config/permissions";
import SpatialWorkspace from "../components/territory/SpatialWorkspace";
import { useInvestmentFilters } from "../hooks/useRouteFilters";
import { communeName } from "../data/territory";
import { provinces } from "../services/territorialOptions";
import { ProvinceCommuneFilters, InvestmentTypeFilter } from "../components/territory/InvestmentFilters";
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
  const route = useInvestmentFilters("dashboard");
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
  const filters = { ...readAnalysisFilters(params, params.get("origen") === "mapa"),
    indicador: params.get("indicador"), vista: params.get("vista"), region: params.get("region") };
  const province = provinces.find(([code]) => code === filters.provincia)?.[1];
  const { recursos, proyectos } = data;
  const regionalRecords = useMemo(() => territorialRecords({ recursos, proyectos }), [recursos, proyectos]);
  const territorial = filters.comuna ? regionalRecords.filter((item) => item.comunaId === filters.comuna) : regionalRecords;
  const analysis = buildDashboardAnalysis(data, filters, regionalRecords);
  const chart = params.get("grafico") ?? "barras";
  const years = regionalRecords.map((item) => item.anio);
  const counting = analysis.indicator === "registros";
  const formatValue = (value) => counting ? new Intl.NumberFormat("es-CL").format(value) : money.format(value);
  const groups = analysis.groups;
  const temporal = analysis.grouping === "anual";
  const period = periodLabel(filters);
  const periodGroup = temporal && isSubannual(filters);
  const model = {
    rows: groups.map((item) => ({ ...item, label: periodGroup ? period : item.nombre, year: temporal ? Number(item.id) : null,
      color: analysis.grouping === "area" ? item.color : undefined })),
    series: [{ key: "value", label: indicatorTitles[analysis.indicator], ...(!counting && temporal && { sizeKey: "count" }) }],
    breakdown: counting ? [{ key: "recursos", label: "Recursos" }, { key: "proyectos", label: "Proyectos" }] : [],
    temporal, unit: counting ? "count" : "clp",
    x: temporal ? { key: "year", label: "Año", unit: "year" }
      : !counting ? { key: "count", label: "Cantidad de registros", unit: "count" } : null,
  };
  const { mode: graph } = effectiveChart(model, chart);
  const clear = () => params.get("origen") === "mapa"
    ? resetFilters({}, { state: { rememberFilters: false } }) : resetFilters();
  const indicators = Object.entries(indicatorTitles).filter(([key]) => !filters.tipo || key === "registros"
    || key === (filters.tipo === "proyectos" ? "presupuesto" : "monto"));
  const back = mapOrigin && params.get("origen") !== "mapa"
    ? mapOrigin : municipalityMapLink(filters, province, mapOrigin);
  const resourceZones = new Set(analysis.resourceRecords.map((item) => item.zona_id).filter(Boolean)).size;
  return <section className="sigat-dashboard sigat-workspace" aria-label="Análisis territorial">
    <ModuleHeader eyebrow="Panorama territorial" title="Dashboard"><Link className="ws-button ws-secondary" to={back} onClick={back === mapOrigin ? onReturnToMap : undefined}>Volver al mapa</Link></ModuleHeader>
    {regionalRecords.length > 0 && <form className="ws-filters dashboard-filters" onSubmit={(event) => event.preventDefault()} aria-label="Filtros del Dashboard">
      <ProvinceCommuneFilters route={route} />
      <InvestmentTypeFilter value={filters.tipo} onChange={(tipo) => route.setFilters({
        tipo, indicador: filters.indicador === "registros" ? "registros" : null,
      })} />
      <InvestmentAreaFilters areas={data.areas} filters={filters} setFilters={route.setFilters} />
      <PeriodFilters filters={filters} years={years} setFilters={route.setFilters} allowAll />
      <label>Indicador<select value={analysis.indicator} onChange={(event) => setFilter("indicador", event.target.value)}>{indicators.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Agrupar por<select value={analysis.grouping} onChange={(event) => setFilter("vista", event.target.value)}><option value="area">Área</option><option value="comuna">Comuna</option><option value="anual">{isSubannual(filters) ? "Período" : "Evolución anual"}</option><option value="zona">Zona de referencia local</option></select></label>
      <ChartTypeSelect model={model} selected={chart} onChange={(value) => setFilter("grafico", value)} />
      <label>Zona local<select value={filters.zona ?? ""} onChange={(event) => setFilter("zona", event.target.value)}><option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
      <button type="button" className="ws-button ws-secondary" onClick={clear}><RotateCcw size={15} aria-hidden="true" />Limpiar filtros</button>
    </form>}
    <MissingDates count={analysis.sinFecha} year={filters.anio} />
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
        title={periodGroup ? "Inversión del período" : titles[analysis.grouping]}
        description={`${indicatorTitles[analysis.indicator]} · ${filters.comuna ? communeName(filters.comuna) : province ?? "O’Higgins"} · ${period}`}
        panelClass="dash-panel"
        descriptionClass="dash-description"
        chartClass={`dash-chart ${graph === "distribucion" ? "dashboard-doughnut" : ""}`}
        chart={graph && <InvestmentChart model={model} selected={chart} label="Indicador de los registros seleccionados; detalle en la tabla" />}
      >
        {analysis.grouping === "area" && graph !== "distribucion" && <AreaLegend areas={data.areas.filter((area) => groups.some((group) => group.id === area.id))} />}
        <DataTable caption="Detalle del indicador por agrupación" rows={groups} columns={[{ label: periodGroup ? "Período" : temporal ? "Año" : "Agrupación", render: (item) => analysis.grouping === "area" ? <AreaLabel areas={data.areas} id={item.id} /> : periodGroup ? period : item.nombre }, { label: indicatorTitles[analysis.indicator], numeric: true, render: (item) => formatValue(item.value) }]} />
      </ChartPanel>}
      <ProjectFundingTable projects={analysis.projects} data={data} />
      <SelectionTable records={analysis.records} areas={data.areas} periodicidad={filters.periodicidad}
        mes={filters.mes} trimestre={filters.trimestre} semestre={filters.semestre} />
      <p className="dash-footnote">Cálculos sobre los registros vigentes de SIGAT.</p>
    </> : !data.portfolioLoading && !data.portfolioError && (
      regionalRecords.length > 0 ? <FilteredEmpty onClear={clear} period={territorial.length && filters.anio ? period : null} />
        : <p className="ws-empty" role="status">{data.recursos.length || data.proyectos.length
          ? "No hay inversiones vigentes." : "Todavía no hay recursos ni proyectos registrados."}</p>
    )}
  </section>;
}

const SelectionTable = memo(function SelectionTable({ records, areas, periodicidad, mes, trimestre, semestre }) {
  return <section className="ws-section"><h2>Registros de la selección</h2><DataTable rows={records} pageSize={25} caption="Recursos y proyectos del análisis" columns={[
    { label: "Registro", render: (item) => <><strong>{item.nombre}</strong><small>{item.descripcion}</small></> },
    { label: "Tipo", render: (item) => item.kind === "recursos" ? "Recurso" : "Proyecto" },
    { label: "Comuna", render: (item) => communeName(item.comunaId) },
    { label: "Área", render: (item) => <AreaLabel areas={areas} id={item.categoria_id} subareaId={item.subareaId} /> },
    { label: "Período", render: (item) => periodLabel({ periodicidad, mes, trimestre, semestre }, item.anio) },
    { label: "Estado", render: (item) => <Badge value={item.estado} /> },
    { label: "Monto", numeric: true, render: (item) => item.monto > 0 ? money.format(item.monto) : null },
  ]} /></section>;
}, (a, b) => a.areas === b.areas && a.periodicidad === b.periodicidad && a.mes === b.mes
  && a.trimestre === b.trimestre && a.semestre === b.semestre
  && a.records.length === b.records.length && a.records.every((row, index) => row === b.records[index]));
