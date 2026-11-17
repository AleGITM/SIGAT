import { useSyncExternalStore } from "react";
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from "chart.js";
import { Bar } from "react-chartjs-2";
import { Download } from "lucide-react";
import useDemoData from "../hooks/useDemoData";
import useRouteFilters from "../hooks/useRouteFilters";
import { comunasDemo } from "../data/demoData";
import { buildReport } from "../services/reporting";
import { DataTable, ModuleHeader } from "../components/workspace/Workspace";
import { money } from "../services/display";
import "./Reportes.css";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);
function subscribeMotion(listener) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const getMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const serverMotion = () => true;
const defaults = { anio: "2026", comparar: "2025" };

export default function Reportes() {
  const data = useDemoData();
  const { params, setFilter, clearFilters } = useRouteFilters("reportes", defaults);
  const reduced = useSyncExternalStore(subscribeMotion, getMotion, serverMotion);
  const anios = [...new Set([...data.recursos, ...data.proyectos].map((item) => item.anio))].sort((a, b) => b - a);
  const anio = anios.includes(Number(params.get("anio"))) ? params.get("anio") : String(anios[0]);
  const candidate = anios.includes(Number(params.get("comparar"))) ? params.get("comparar") : String(anios[1] ?? anios[0]);
  const comparar = candidate === anio ? String(anios.find((year) => String(year) !== anio) ?? anio) : candidate;
  const report = buildReport(data, { comuna: params.get("comuna") ?? "", area: params.get("area") ?? "", anio, comparar });
  const options = {
    responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
    plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${money.format(context.parsed.y)}` } } },
    scales: { y: { beginAtZero: true, ticks: { callback: (value) => new Intl.NumberFormat("es-CL", { notation: "compact" }).format(value) }, grid: { color: "#edf1f4" } }, x: { grid: { display: false } } },
  };
  return <section className="sigat-workspace sigat-reports">
    <ModuleHeader eyebrow="Consulta regional" title="Reportes e indicadores" description="Compara asignaciones y presupuestos por comuna, área y año. Todos los montos se expresan en CLP.">
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />PDF</button>
      <button className="ws-button ws-secondary" type="button" disabled aria-describedby="report-export-note"><Download size={15} aria-hidden="true" />CSV</button>
    </ModuleHeader>
    <form className="ws-filters" aria-label="Filtros de reportes" onSubmit={(event) => event.preventDefault()}>
      <label>Comuna<select value={params.get("comuna") ?? ""} onChange={(event) => setFilter("comuna", event.target.value)}><option value="">Todas las comunas de la muestra</option>{comunasDemo.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      <label>Área<select value={params.get("area") ?? ""} onChange={(event) => setFilter("area", event.target.value)}><option value="">Todas las áreas</option>{data.areas.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
      <label>Año de análisis<select value={anio} onChange={(event) => setFilter("anio", event.target.value)}>{anios.map((year) => <option key={year}>{year}</option>)}</select></label>
      <label>Comparar con<select value={comparar} onChange={(event) => setFilter("comparar", event.target.value)}>{anios.map((year) => <option key={year} disabled={String(year) === anio}>{year}</option>)}</select></label>
      <label>Período<select value="anual" aria-describedby="report-period-note" onChange={() => {}}><option value="anual">Anual</option><option disabled>Trimestral · sin datos</option><option disabled>Mensual · sin datos</option></select></label>
      <button className="ws-button ws-secondary" type="button" onClick={clearFilters}>Limpiar</button>
    </form>
    <p id="report-period-note" className="ws-note">La muestra registra únicamente el año. El análisis mensual y trimestral no está disponible. Se excluyen recursos con cancelación aprobada.</p>
    {!report.annual.some((row) => row.recursos || row.proyectos) && <p className="ws-feedback" role="status">No hay registros para esta combinación de comuna y área. Prueba otros filtros.</p>}
    <div className="report-indicators" aria-live="polite" aria-atomic="true">
      <dl><dt>Asignación · {anio}</dt><dd>{money.format(report.current.monto)}</dd><small>{report.current.recursos} recursos activos</small></dl>
      <dl><dt>Presupuesto de proyectos · {anio}</dt><dd>{money.format(report.current.presupuesto)}</dd><small>{report.current.proyectos} proyectos registrados</small></dl>
      <dl><dt>Variación frente a {comparar}</dt><dd>{report.variation == null ? "Sin base" : new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(report.variation)}</dd><small>{report.variation == null ? "El año de comparación no tiene monto asignado" : "Comparación de montos de recursos"}</small></dl>
    </div>
    <div className="report-charts">
      <section className="report-chart-panel"><h2>Evolución anual</h2><p>Asignación de recursos y presupuesto de proyectos por año.</p><div className="report-chart"><Bar role="img" aria-label="Evolución anual; valores disponibles en la tabla inferior" options={options} data={{ labels: report.annual.map((row) => row.anio), datasets: [
        { label: "Recursos", data: report.annual.map((row) => row.monto), backgroundColor: "#167d8d", borderRadius: 4 },
        { label: "Proyectos", data: report.annual.map((row) => row.presupuesto), backgroundColor: "#8b9db9", borderRadius: 4 },
      ] }} /></div></section>
      <section className="report-chart-panel"><h2>Comparación por área</h2><p>Asignación de recursos de {anio} frente a {comparar}.</p><div className="report-chart"><Bar role="img" aria-label="Comparación por área; valores disponibles en la tabla inferior" options={options} data={{ labels: report.byArea.map((row) => row.nombre), datasets: [
        { label: String(anio), data: report.byArea.map((row) => row.actual), backgroundColor: "#167d8d", borderRadius: 4 },
        { label: String(comparar), data: report.byArea.map((row) => row.anterior), backgroundColor: "#e5ac58", borderRadius: 4 },
      ] }} /></div></section>
    </div>
    <section className="ws-section"><h2>Detalle anual</h2><DataTable rows={report.annual} caption="Indicadores por año" columns={[
      { label: "Año", render: (row) => <strong>{row.anio}</strong> },
      { label: "Recursos activos", render: (row) => row.recursos },
      { label: "Asignación", render: (row) => <span className="ws-money">{money.format(row.monto)}</span> },
      { label: "Proyectos", render: (row) => row.proyectos },
      { label: "Presupuesto", render: (row) => <span className="ws-money">{money.format(row.presupuesto)}</span> },
    ]} /></section>
    <section className="ws-section"><h2>Detalle de comparación por área</h2><DataTable rows={report.byArea} caption="Montos por área y año de comparación" columns={[
      { label: "Área", render: (row) => row.nombre },
      { label: `Asignación ${anio}`, render: (row) => money.format(row.actual) },
      { label: `Comparación ${comparar}`, render: (row) => money.format(row.anterior) },
    ]} /></section>
    <p id="report-export-note" className="ws-note">Exportación PDF y CSV no disponible. Se habilitará cuando exista un generador de archivos implementado.</p>
  </section>;
}
