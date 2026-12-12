import { ProjectFundingTable } from "../components/registros/ProjectFunding";
import { filterTerritorialRecords, territorialRecords } from "../services/territorialAnalysis";
import { useLocation } from "react-router-dom";
import { AreaFilter, AreaLabel } from "../components/areas/AreaIdentity";
import SpatialWorkspace from "../components/territory/SpatialWorkspace";
import ChartPanel from "../components/charts/ChartPanel";
import InvestmentChart, { ChartTypeSelect } from "../components/charts/InvestmentChart";
import "../components/charts/InvestmentCharts.css";
import { Download } from "lucide-react";
import { localZoneOptions, unassignedZoneScope } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import useRouteFilters from "../hooks/useRouteFilters";
import { communeOptions } from "../services/territorialOptions";
import TerritorialSelect from "../components/territory/TerritorialSelect";
import { buildReport, reportYears } from "../services/reporting";
import { DataTable, FilteredEmpty, ModuleHeader } from "../components/workspace/Workspace";
import { money } from "../utils/format";
import { firstInvestmentYear } from "../config/investmentYears";
import "./Reportes.css";

const defaults = { anio: String(firstInvestmentYear) };
const percent = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const countSeries = [{ key: "recursos", label: "Recursos" }, { key: "proyectos", label: "Proyectos" }];
const amountSeries = [
  { key: "monto", label: "Asignación de recursos", sizeKey: "recursos" },
  { key: "presupuesto", label: "Presupuesto de proyectos", sizeKey: "proyectos" },
];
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
  const filters = { comuna: params.get("comuna") ?? "", area: params.get("area") ?? "", zona: params.get("zona") ?? "" };
  const availableYears = reportYears(data, filters);
  const anios = [...new Set([defaults.anio, ...availableYears])].sort((a, b) => Number(b) - Number(a));
  const hasRecords = availableYears.length > 0 || reportYears(data).length > 0;
  const anio = anios.includes(params.get("anio")) ? params.get("anio") : defaults.anio;
  const comparisonYears = availableYears.filter((year) => year !== anio);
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
  const areaSeries = [{ key: "actual", label: `Asignación ${anio}` }];
  if (comparar) {
    areaColumns.push({ label: `Comparación ${comparar}`, render: (row) => positiveMoney(row.anterior) });
    areaSeries.push({ key: "anterior", label: `Asignación ${comparar}` });
  }
  const countAnnual = !hasAmounts || params.get("indicadorAnual") === "registros";
  const annualModel = {
    rows: annual.map((row) => ({ ...row, label: String(row.anio) })),
    series: countAnnual ? countSeries : amountSeries, breakdown: countAnnual ? countSeries : [],
    unit: countAnnual ? "count" : "clp", temporal: true, x: { key: "anio", label: "Año", unit: "year" },
  };
  const areaModel = {
    rows: byArea.map((row) => ({ ...row, label: row.nombre })),
    series: areaSeries, unit: "clp",
  };
  const annualChart = params.get("graficoAnual") ?? "barras";
  const areaChart = params.get("graficoArea") ?? "barras";
  return <section className="sigat-workspace sigat-reports">
    <ModuleHeader eyebrow="Consulta regional" title="Reportes e indicadores" description="Consulta asignaciones y presupuestos por comuna, área y año. Todos los montos se expresan en CLP.">
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />PDF</button>
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />CSV</button>
    </ModuleHeader>
    {hasRecords && <form className="ws-filters" aria-label="Filtros de reportes" onSubmit={(event) => event.preventDefault()}>
      <TerritorialSelect name="comuna" label="Comuna" emptyLabel="Todas las comunas" options={communeOptions}
        value={filters.comuna ?? ""} onChange={(value) => setFilter("comuna", value)} />
      <AreaFilter areas={data.areas} value={params.get("area") ?? ""} onChange={(value) => setFilter("area", value)} />
      <label>Zona local<select value={filters.zona} onChange={(event) => setFilter("zona", event.target.value)}><option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Año de análisis<select value={anio} onChange={(event) => setFilter("anio", event.target.value)}>
        {anios.map((year) => <option key={year}>{year}</option>)}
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
    {(annual.length > 0 || byArea.length > 0) && <div className="report-charts">
      {annual.length > 0 && <ChartPanel
        title="Evolución anual"
        description={countAnnual ? "Recursos y proyectos vigentes por año." : "Asignación de recursos y presupuesto de proyectos por año."}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        controls={<>
          {hasAmounts && <label className="investment-chart-type">Indicador anual<select value={countAnnual ? "registros" : "montos"}
            onChange={(event) => setFilter("indicadorAnual", event.target.value)}>
            <option value="montos">Montos (CLP)</option><option value="registros">Cantidad de registros</option>
          </select></label>}
          <ChartTypeSelect label="Gráfico anual" model={annualModel} selected={annualChart} onChange={(value) => setFilter("graficoAnual", value)} />
        </>}
        chart={<InvestmentChart model={annualModel} selected={annualChart} label="Evolución anual; valores disponibles en la tabla inferior" />}
      />}
      {byArea.length > 0 && <ChartPanel
        title={areaTitle}
        description={comparar ? `Asignación de recursos de ${anio} frente a ${comparar}.` : `Asignación de recursos de ${anio}.`}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        controls={<ChartTypeSelect label="Gráfico por área" model={areaModel} selected={areaChart} onChange={(value) => setFilter("graficoArea", value)} />}
        chart={<InvestmentChart model={areaModel} selected={areaChart} label={`${areaTitle}. Valores disponibles en la tabla inferior`} />}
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
