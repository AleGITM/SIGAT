import { ProjectFundingTable } from "../components/registros/ProjectFunding";
import { filterTerritorialRecords, territorialRecords } from "../services/territorialAnalysis";
import { useLocation } from "react-router-dom";
import { AreaFilter, AreaLabel } from "../components/areas/AreaIdentity";
import SpatialWorkspace from "../components/territory/SpatialWorkspace";
import ChartPanel from "../components/charts/ChartPanel";
import useReducedMotion from "../hooks/useReducedMotion";
import { Bar } from "react-chartjs-2";
import { Download } from "lucide-react";
import { localZoneOptions, unassignedZoneScope } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import useRouteFilters from "../hooks/useRouteFilters";
import { communes } from "../data/territory";
import { buildReport, reportYears } from "../services/reporting";
import { DataTable, FilteredEmpty, ModuleHeader } from "../components/workspace/Workspace";
import { money } from "../utils/format";
import "./Reportes.css";

const defaults = { anio: "2026", comparar: "2025" };
const percent = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const positiveMoney = (value) => value > 0 ? money.format(value) : null;

export default function Reportes() {
  const route = useRouteFilters("reportes", defaults);
  const { state } = useLocation();
  return route.params.has("analisis")
    ? <SpatialWorkspace title="Reportes e indicadores" route={route} mapOrigin={state?.mapOrigin} />
    : <ConventionalReports route={route} />;
}

function ConventionalReports({ route }) {
  const data = usePortfolio();
  const { params, setFilter, clearFilters } = route;
  const reduced = useReducedMotion();
  const filters = { comuna: params.get("comuna") ?? "", area: params.get("area") ?? "", zona: params.get("zona") ?? "" };
  const anios = reportYears(data, filters);
  const hasRecords = anios.length > 0 || reportYears(data).length > 0;
  const anio = anios.includes(params.get("anio")) ? params.get("anio") : anios[0] ?? "";
  const comparisonYears = anios.filter((year) => year !== anio);
  const comparar = comparisonYears.includes(params.get("comparar")) ? params.get("comparar") : comparisonYears[0] ?? "";
  const report = buildReport(data, { ...filters, anio, comparar });
  const annual = report.annual.filter((row) => row.recursos > 0 || row.proyectos > 0);
  const byArea = report.byArea.filter((row) => row.actual > 0 || row.anterior > 0);
  const hasAmounts = annual.some((row) => row.monto > 0 || row.presupuesto > 0);
  const hasIndicators = report.current?.monto > 0 || report.current?.presupuesto > 0 || report.variation != null;
  const areaTitle = comparar ? "Comparación por área" : "Asignación por área";
  const areaColumns = [
    { label: "Área", render: (row) => <AreaLabel areas={data.areas} id={row.id} /> },
    { label: `Asignación ${anio}`, render: (row) => positiveMoney(row.actual) },
  ];
  const areaSeries = [
    { label: anio, data: byArea.map((row) => Number(row.actual) || null), exactAmounts: byArea.map((row) => row.actual), backgroundColor: "#167d8d", borderRadius: 4 },
  ];
  if (comparar) {
    areaColumns.push({ label: `Comparación ${comparar}`, render: (row) => positiveMoney(row.anterior) });
    areaSeries.push({ label: comparar, data: byArea.map((row) => Number(row.anterior) || null), exactAmounts: byArea.map((row) => row.anterior), backgroundColor: "#e5ac58", borderRadius: 4 });
  }
  const options = {
    responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
    plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${money.format(context.dataset.exactAmounts[context.dataIndex])}` } } },
    scales: { y: { beginAtZero: true, ticks: { callback: (value) => new Intl.NumberFormat("es-CL", { notation: "compact" }).format(value) }, grid: { color: "#edf1f4" } }, x: { grid: { display: false } } },
  };
  return <section className="sigat-workspace sigat-reports">
    <ModuleHeader eyebrow="Consulta regional" title="Reportes e indicadores" description="Consulta asignaciones y presupuestos por comuna, área y año. Todos los montos se expresan en CLP.">
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />PDF</button>
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />CSV</button>
    </ModuleHeader>
    {hasRecords && <form className="ws-filters" aria-label="Filtros de reportes" onSubmit={(event) => event.preventDefault()}>
      <label>Comuna<select value={params.get("comuna") ?? ""} onChange={(event) => setFilter("comuna", event.target.value)}><option value="">Todas las comunas</option>{communes.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      <AreaFilter areas={data.areas} value={params.get("area") ?? ""} onChange={(value) => setFilter("area", value)} />
      <label>Zona local<select value={filters.zona} onChange={(event) => setFilter("zona", event.target.value)}><option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Año de análisis<select value={anio} disabled={!anios.length} onChange={(event) => setFilter("anio", event.target.value)}>
        {!anios.length && <option value="">Sin años disponibles</option>}{anios.map((year) => <option key={year}>{year}</option>)}
      </select></label>
      {comparar && <label>Comparar con<select value={comparar} onChange={(event) => setFilter("comparar", event.target.value)}>{comparisonYears.map((year) => <option key={year}>{year}</option>)}</select></label>}
      <button className="ws-button ws-secondary" type="button" onClick={clearFilters}>Limpiar filtros</button>
    </form>}
    {hasRecords && filters.zona === "sin-zona" && <p className="ws-note">{unassignedZoneScope}</p>}
    {!data.portfolioLoading && !data.portfolioError && !annual.length && (
      hasRecords ? <FilteredEmpty onClear={clearFilters} />
        : <p className="ws-empty" role="status">{data.recursos.length || data.proyectos.length
          ? "No hay inversiones vigentes." : "Todavía no hay recursos ni proyectos registrados."}</p>
    )}
    {hasIndicators && <div className="report-indicators" aria-live="polite" aria-atomic="true">
      {report.current?.monto > 0 && <dl><dt>Asignación · {anio}</dt><dd>{money.format(report.current.monto)}</dd></dl>}
      {report.current?.presupuesto > 0 && <dl><dt>Presupuesto de proyectos · {anio}</dt><dd>{money.format(report.current.presupuesto)}</dd></dl>}
      {report.variation != null && <dl><dt>Variación frente a {comparar}</dt><dd>{percent.format(report.variation)}</dd></dl>}
    </div>}
    {(hasAmounts || byArea.length > 0) && <div className="report-charts">
      {hasAmounts && <ChartPanel
        title="Evolución anual"
        description="Asignación de recursos y presupuesto de proyectos por año."
        panelClass="report-chart-panel"
        chartClass="report-chart"
        chart={<Bar role="img" aria-label="Evolución anual; valores disponibles en la tabla inferior" options={options} data={{ labels: annual.map((row) => row.anio), datasets: [
          { label: "Recursos", data: annual.map((row) => Number(row.monto) || null), exactAmounts: annual.map((row) => row.monto), backgroundColor: "#167d8d", borderRadius: 4 },
          { label: "Proyectos", data: annual.map((row) => Number(row.presupuesto) || null), exactAmounts: annual.map((row) => row.presupuesto), backgroundColor: "#8b9db9", borderRadius: 4 },
        ] }} />}
      />}
      {byArea.length > 0 && <ChartPanel
        title={areaTitle}
        description={comparar ? `Asignación de recursos de ${anio} frente a ${comparar}.` : `Asignación de recursos de ${anio}.`}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        chart={<Bar role="img" aria-label={`${areaTitle}. Valores disponibles en la tabla inferior`} options={options}
          data={{ labels: byArea.map((row) => row.nombre), datasets: areaSeries }} />}
      />}
    </div>}
    {annual.length > 0 && <section className="ws-section"><h2>Detalle anual</h2><DataTable rows={annual} caption="Indicadores por año" columns={[
      { label: "Año", render: (row) => <strong>{row.anio}</strong> },
      { label: "Recursos activos", render: (row) => row.recursos || null },
      { label: "Asignación", render: (row) => <span className="ws-money">{positiveMoney(row.monto)}</span> },
      { label: "Proyectos", render: (row) => row.proyectos || null },
      { label: "Presupuesto", render: (row) => <span className="ws-money">{positiveMoney(row.presupuesto)}</span> },
    ]} /></section>}
    {byArea.length > 0 && <section className="ws-section"><h2>{comparar ? "Detalle de comparación por área" : "Detalle de asignación por área"}</h2><DataTable rows={byArea}
      caption={comparar ? "Montos por área y año de comparación" : `Montos por área en ${anio}`} columns={areaColumns} /></section>}
    <ProjectFundingTable projects={anio ? filterTerritorialRecords(territorialRecords(data), { ...filters, anio })
      .filter(({ kind }) => kind === "proyectos") : []} data={data} />
    <p id="report-export-note" className="ws-note">Exportación PDF y CSV no disponible.</p>
  </section>;
}
