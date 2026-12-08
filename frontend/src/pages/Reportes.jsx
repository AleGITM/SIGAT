import ChartPanel from "../components/charts/ChartPanel";
import useReducedMotion from "../hooks/useReducedMotion";
import { Bar } from "react-chartjs-2";
import { Download } from "lucide-react";
import { usePortfolio } from "../context/portfolioState";
import useRouteFilters from "../hooks/useRouteFilters";
import { communes } from "../data/territory";
import { buildReport } from "../services/reporting";
import { DataTable, FilteredEmpty, ModuleHeader } from "../components/workspace/Workspace";
import { money } from "../utils/format";
import "./Reportes.css";

const defaults = { anio: "2026", comparar: "2025" };
const percent = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const positiveMoney = (value) => value > 0 ? money.format(value) : null;

export default function Reportes() {
  const data = usePortfolio();
  const { params, setFilter, clearFilters } = useRouteFilters("reportes", defaults);
  const reduced = useReducedMotion();
  const anios = [...new Set([...data.recursos, ...data.proyectos].map((item) => item.anio))].sort((a, b) => b - a);
  const anio = anios.includes(Number(params.get("anio"))) ? params.get("anio") : String(anios[0]);
  const candidate = anios.includes(Number(params.get("comparar"))) ? params.get("comparar") : String(anios[1] ?? anios[0]);
  const comparar = candidate === anio ? String(anios.find((year) => String(year) !== anio) ?? anio) : candidate;
  const report = buildReport(data, { comuna: params.get("comuna") ?? "", area: params.get("area") ?? "", anio, comparar });
  const annual = report.annual.filter((row) => row.recursos > 0 || row.proyectos > 0);
  const byArea = report.byArea.filter((row) => row.actual > 0 || row.anterior > 0);
  const hasAmounts = annual.some((row) => row.monto > 0 || row.presupuesto > 0);
  const hasIndicators = report.current?.monto > 0 || report.current?.presupuesto > 0 || report.variation != null;
  const options = {
    responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
    plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${money.format(context.dataset.exactAmounts[context.dataIndex])}` } } },
    scales: { y: { beginAtZero: true, ticks: { callback: (value) => new Intl.NumberFormat("es-CL", { notation: "compact" }).format(value) }, grid: { color: "#edf1f4" } }, x: { grid: { display: false } } },
  };
  return <section className="sigat-workspace sigat-reports">
    <ModuleHeader eyebrow="Consulta regional" title="Reportes e indicadores" description="Compara asignaciones y presupuestos por comuna, área y año. Todos los montos se expresan en CLP.">
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />PDF</button>
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />CSV</button>
    </ModuleHeader>
    {anios.length > 0 && <form className="ws-filters" aria-label="Filtros de reportes" onSubmit={(event) => event.preventDefault()}>
      <label>Comuna<select value={params.get("comuna") ?? ""} onChange={(event) => setFilter("comuna", event.target.value)}><option value="">Todas las comunas de la muestra</option>{communes.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      <label>Área<select value={params.get("area") ?? ""} onChange={(event) => setFilter("area", event.target.value)}><option value="">Todas las áreas</option>{data.areas.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      <label>Año de análisis<select value={anio} onChange={(event) => setFilter("anio", event.target.value)}>{anios.map((year) => <option key={year}>{year}</option>)}</select></label>
      {anios.length > 1 && <label>Comparar con<select value={comparar} onChange={(event) => setFilter("comparar", event.target.value)}>{anios.map((year) => <option key={year} disabled={String(year) === anio}>{year}</option>)}</select></label>}
      <button className="ws-button ws-secondary" type="button" onClick={clearFilters}>Limpiar filtros</button>
    </form>}
    {anios.length > 0 && !annual.length && <FilteredEmpty onClear={clearFilters} />}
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
        title="Comparación por área"
        description={`Asignación de recursos de ${anio} frente a ${comparar}.`}
        panelClass="report-chart-panel"
        chartClass="report-chart"
        chart={<Bar role="img" aria-label="Comparación por área; valores disponibles en la tabla inferior" options={options} data={{ labels: byArea.map((row) => row.nombre), datasets: [
          { label: String(anio), data: byArea.map((row) => Number(row.actual) || null), exactAmounts: byArea.map((row) => row.actual), backgroundColor: "#167d8d", borderRadius: 4 },
          { label: String(comparar), data: byArea.map((row) => Number(row.anterior) || null), exactAmounts: byArea.map((row) => row.anterior), backgroundColor: "#e5ac58", borderRadius: 4 },
        ] }} />}
      />}
    </div>}
    {annual.length > 0 && <section className="ws-section"><h2>Detalle anual</h2><DataTable rows={annual} caption="Indicadores por año" columns={[
      { label: "Año", render: (row) => <strong>{row.anio}</strong> },
      { label: "Recursos activos", render: (row) => row.recursos || null },
      { label: "Asignación", render: (row) => <span className="ws-money">{positiveMoney(row.monto)}</span> },
      { label: "Proyectos", render: (row) => row.proyectos || null },
      { label: "Presupuesto", render: (row) => <span className="ws-money">{positiveMoney(row.presupuesto)}</span> },
    ]} /></section>}
    {byArea.length > 0 && <section className="ws-section"><h2>Detalle de comparación por área</h2><DataTable rows={byArea} caption="Montos por área y año de comparación" columns={[
      { label: "Área", render: (row) => row.nombre },
      { label: `Asignación ${anio}`, render: (row) => positiveMoney(row.actual) },
      { label: `Comparación ${comparar}`, render: (row) => positiveMoney(row.anterior) },
    ]} /></section>}
    <p id="report-export-note" className="ws-note">Exportación PDF y CSV no disponible.</p>
  </section>;
}
