import { ProjectFundingTable } from "../components/registros/ProjectFunding";
import PeriodFilters, { MissingDates } from "../components/workspace/PeriodFilters";
import { readPeriod, periodLabel, isSubannual } from "../services/periods";
import { useLocation } from "react-router-dom";
import { AreaFilter, AreaLabel } from "../components/areas/AreaIdentity";
import SpatialWorkspace from "../components/territory/SpatialWorkspace";
import ChartPanel from "../components/charts/ChartPanel";
import InvestmentChart, { ChartTypeSelect } from "../components/charts/InvestmentChart";
import "../components/charts/InvestmentCharts.css";
import ReportExports from "../components/workspace/ReportExports";
import { provinces } from "../services/reportExport";
import useDistricts from "../hooks/useDistricts";
import { officialSurfaceId } from "../services/officialSurfaces";
import { localZoneOptions, unassignedZoneScope } from "../services/localZones";
import { usePortfolio } from "../context/portfolioState";
import useRouteFilters from "../hooks/useRouteFilters";
import { communeOptions, districtOptions } from "../services/territorialOptions";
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

function ReportTerritory({ route, districtData }) {
  const { params, setFilters, setFilter } = route;
  const province = params.get("provincia") ?? "";
  const commune = params.get("comuna") ?? "";
  const { districts, status, retry } = districtData;
  return <>
    <label>Provincia<select name="provincia" value={province}
      onChange={(e) => setFilters({ provincia: e.target.value, comuna: null, distrito: null })}>
      <option value="">Toda la región</option>
      {provinces.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select></label>
    <TerritorialSelect name="comuna" label="Comuna" emptyLabel="Todas las comunas"
      options={communeOptions.filter((c) => c.value.startsWith(province))}
      value={commune} onChange={(value) => setFilters({ comuna: value, distrito: null })} />
    {commune && !params.has("analisis") && <TerritorialSelect name="distrito" label="Distrito censal 2024" emptyLabel="Todos los distritos"
      disabled={status !== "ready"} options={districtOptions(districts)} value={params.get("distrito") ?? ""}
      onChange={(value) => setFilter("distrito", value)} />}
    {commune && status === "error" && <button type="button" className="ws-button ws-secondary" onClick={retry}>Reintentar distritos</button>}
  </>;
}

export default function Reportes() {
  const route = useRouteFilters("reportes", defaults);
  const { params } = route;
  const { state } = useLocation();
  const spatial = params.has("analisis");
  const districtData = useDistricts(spatial ? null : params.get("comuna"), "2024", true);
  const territory = <ReportTerritory route={route} districtData={districtData} />;
  const code = params.get("distrito");
  if (!spatial && !code) return <ConventionalReports route={route} territory={territory} />;
  const district = districtData.districts.find((row) => row.codigo === code);
  if (!spatial && !district) return <section className="sigat-workspace">
    <ModuleHeader title="Reportes e indicadores" />
    <div className="ws-filters">{territory}</div>
    <p role="status">{districtData.status === "loading" ? "Cargando distrito censal…" : "Distrito no disponible."}</p>
    <button type="button" className="ws-button ws-secondary" onClick={() => route.setFilter("distrito", null)}>Quitar distrito</button>
  </section>;
  const official = { distrito: code };
  return <SpatialWorkspace title="Reportes e indicadores" route={route} mapOrigin={state?.mapOrigin}
    district={!spatial && { id: officialSurfaceId(official), official, nombre: district.nombre + " · " + code }}
    territory={territory}
    renderExports={(selection) => <ReportExports filters={selection.filters} spatial={selection} />} />;
}

function ConventionalReports({ route, territory }) {
  const data = usePortfolio();
  const { params, setFilter, clearFilters } = route;
  const filters = { ...readPeriod(params), provincia: params.get("provincia") ?? "", tipo: params.get("tipo") ?? "",
    comuna: params.get("comuna") ?? "", area: params.get("area") ?? "", zona: params.get("zona") ?? "" };
  const availableYears = reportYears(data, filters);
  const anios = reportYears(data);
  const hasRecords = anios.length > 0;
  const { anio } = filters;
  const comparisonYears = availableYears.filter((year) => year !== anio);
  const comparar = comparisonYears.includes(params.get("comparar")) ? params.get("comparar") : comparisonYears[0] ?? "";
  const report = buildReport(data, { ...filters, anio, comparar });
  const subannual = isSubannual(filters);
  const period = periodLabel(filters);
  const comparison = periodLabel(filters, comparar);
  const evolution = subannual ? "Comparación del mismo período entre años" : "Evolución anual";
  const hasSelection = report.current.recursos > 0 || report.current.proyectos > 0;
  const annual = hasSelection ? report.annual.filter((row) => row.recursos > 0 || row.proyectos > 0) : [];
  const byArea = hasSelection ? report.byArea.filter((row) => row.actual > 0 || row.anterior > 0) : [];
  const hasAmounts = annual.some((row) => row.monto > 0 || row.presupuesto > 0);
  const hasIndicators = report.current?.monto > 0 || report.current?.presupuesto > 0 || report.variation != null;
  const areaTitle = comparar ? "Comparación por área" : "Asignación por área";
  const areaColumns = [
    { label: "Área", render: (row) => <AreaLabel areas={data.areas} id={row.id} /> },
    { label: `Asignación ${period}`, render: (row) => positiveMoney(row.actual) },
  ];
  const areaSeries = [{ key: "actual", label: `Asignación ${period}` }];
  if (comparar) {
    areaColumns.push({ label: `Comparación ${comparison}`, render: (row) => positiveMoney(row.anterior) });
    areaSeries.push({ key: "anterior", label: `Asignación ${comparison}` });
  }
  const countAnnual = !hasAmounts || params.get("indicadorAnual") === "registros";
  const annualModel = {
    rows: annual.map((row) => ({ ...row, label: periodLabel(filters, row.anio) })),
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
    <ModuleHeader eyebrow="Consulta regional" title="Reportes e indicadores" description="Consulta asignaciones y presupuestos por comuna, área y período. Todos los montos se expresan en CLP.">
      <ReportExports filters={filters} report={report} />
    </ModuleHeader>
    {hasRecords && <form className="ws-filters" aria-label="Filtros de reportes" onSubmit={(event) => event.preventDefault()}>
      {territory}
      <label>Tipo de inversión<select name="tipo" value={filters.tipo} onChange={(e) => setFilter("tipo", e.target.value)}>
        <option value="">Todos los tipos</option><option value="recursos">Recursos</option><option value="proyectos">Proyectos</option>
      </select></label>
      <AreaFilter areas={data.areas} value={params.get("area") ?? ""} onChange={(value) => setFilter("area", value)} />
      <label>Zona local<select value={filters.zona} onChange={(event) => setFilter("zona", event.target.value)}><option value="">Todas las zonas</option>{localZoneOptions(data.zonas).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
      <PeriodFilters filters={filters} years={anios} setFilters={route.setFilters} />
      {comparar && <label>Comparar con<select name="comparar" value={comparar} onChange={(event) => setFilter("comparar", event.target.value)}>{comparisonYears.map((year) => <option key={year}>{year}</option>)}</select></label>}
      <button className="ws-button ws-secondary" type="button" onClick={clearFilters}>Limpiar filtros</button>
    </form>}
    <MissingDates count={report.sinFecha} year={anio} />
    <MissingDates count={report.sinFechaComparacion} year={comparar} />
    {hasRecords && filters.zona === "sin-zona" && <p className="ws-note">{unassignedZoneScope}</p>}
    {!data.portfolioLoading && !data.portfolioError && !annual.length && (
      hasRecords ? <FilteredEmpty onClear={clearFilters} period={availableYears.length ? period : null} />
        : <p className="ws-empty" role="status">{data.recursos.length || data.proyectos.length
          ? "No hay inversiones vigentes." : "Todavía no hay recursos ni proyectos registrados."}</p>
    )}
    {hasIndicators && <div className="report-indicators" aria-live="polite" aria-atomic="true">
      {report.current?.monto > 0 && <dl><dt>Asignación · {period}</dt><dd>{money.format(report.current.monto)}</dd></dl>}
      {report.current?.presupuesto > 0 && <dl><dt>Presupuesto de proyectos · {period}</dt><dd>{money.format(report.current.presupuesto)}</dd></dl>}
      {report.variation != null && <dl><dt>Variación frente a {comparison}</dt><dd>{percent.format(report.variation)}</dd></dl>}
    </div>}
    {(annual.length > 0 || byArea.length > 0) && <div className="report-charts">
      {annual.length > 0 && <ChartPanel
        title={evolution}
        description={subannual ? "Cada año incluye solo el período seleccionado." : countAnnual ? "Recursos y proyectos vigentes por año." : "Asignación de recursos y presupuesto de proyectos por año."}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        controls={<>
          {hasAmounts && <label className="investment-chart-type">{subannual ? "Indicador" : "Indicador anual"}<select value={countAnnual ? "registros" : "montos"}
            onChange={(event) => setFilter("indicadorAnual", event.target.value)}>
            <option value="montos">Montos (CLP)</option><option value="registros">Cantidad de registros</option>
          </select></label>}
          <ChartTypeSelect label={subannual ? "Gráfico por período" : "Gráfico anual"} model={annualModel} selected={annualChart} onChange={(value) => setFilter("graficoAnual", value)} />
        </>}
        chart={<InvestmentChart model={annualModel} selected={annualChart} label={evolution} />}
      />}
      {byArea.length > 0 && <ChartPanel
        title={areaTitle}
        description={comparar ? `Asignación de recursos de ${period} frente a ${comparison}.` : `Asignación de recursos de ${period}.`}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        controls={<ChartTypeSelect label="Gráfico por área" model={areaModel} selected={areaChart} onChange={(value) => setFilter("graficoArea", value)} />}
        chart={<InvestmentChart model={areaModel} selected={areaChart} label={`${areaTitle}. Valores disponibles en la tabla inferior`} />}
      />}
    </div>}
    {annual.length > 0 && <section className="ws-section"><h2>{subannual ? "Detalle por período" : "Detalle anual"}</h2><DataTable rows={annual} caption={subannual ? "Indicadores por período" : "Indicadores por año"} columns={[
      { label: subannual ? "Período" : "Año", render: (row) => <strong>{periodLabel(filters, row.anio)}</strong> },
      { label: "Recursos activos", render: (row) => row.recursos || null },
      { label: "Asignación", render: (row) => <span className="ws-money">{positiveMoney(row.monto)}</span> },
      { label: "Proyectos", render: (row) => row.proyectos || null },
      { label: "Presupuesto", render: (row) => <span className="ws-money">{positiveMoney(row.presupuesto)}</span> },
    ]} /></section>}
    {byArea.length > 0 && <section className="ws-section"><h2>{comparar ? "Detalle de comparación por área" : "Detalle de asignación por área"}</h2><DataTable rows={byArea}
      caption={comparar ? "Montos por área y período de comparación" : `Montos por área en ${period}`} columns={areaColumns} /></section>}
    <ProjectFundingTable projects={report.projects} data={data} />
  </section>;
}
