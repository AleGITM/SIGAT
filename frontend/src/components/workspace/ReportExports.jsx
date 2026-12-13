import { useState } from "react";
import { Download } from "lucide-react";
import { Chart } from "chart.js";
import { usePortfolio } from "../../context/portfolioState";
import { geospatial } from "../../services/geospatial";
import { spatialSurface } from "../../services/officialSurfaces";
import { exportReport } from "../../services/reportExport";

function chartsForPrint(page) {
  return [...page.querySelectorAll("canvas[data-chart-mode]")].flatMap((canvas) => {
    const chart = Chart.getChart(canvas);
    if (!chart) return [];
    const title = canvas.closest("section")?.querySelector("h2")?.textContent;
    const copy = document.createElement("canvas");
    copy.width = 660;
    copy.height = 255;
    const print = new Chart(copy, {
      type: chart.config.type, data: structuredClone(chart.data),
      options: { ...chart.config.options, animation: false, responsive: false, devicePixelRatio: 2 },
    });
    try { return [{ title, image: copy.toDataURL("image/png") }]; }
    finally { print.destroy(); }
  });
}

export default function ReportExports({ filters, report, spatial }) {
  const data = usePortfolio();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const summary = report?.current ?? (spatial.comparing ? spatial.result.conjunto : spatial.result).financiamiento;
  const empty = !summary.recursos && !summary.proyectos;
  async function download(event) {
    const page = event.currentTarget.closest(".sigat-workspace");
    setBusy(true);
    setError("");
    try {
      const charts = chartsForPrint(page);
      let detail = spatial?.result;
      if (spatial && (spatial.comparing || detail.registros.length < detail.cantidad)) {
        const query = { geometries: spatial.zones.map(spatialSurface), filters };
        if (spatial.comparing) detail = await geospatial.analyze(query);
        if (detail.registros.length < detail.cantidad) {
          detail = await geospatial.analyze({ ...query, filters: { ...filters, detalle: "completo" } });
        }
      }
      const selection = exportReport(data, filters, report, spatial && { ...spatial, detail });
      const name = "SIGAT-" + selection.period.replaceAll(" ", "-");
      const { reportPdf } = await import("../../services/reportPdf");
      reportPdf(selection, charts).save(name + ".pdf");
    } catch (cause) {
      setError(cause.message || "No se pudo generar el archivo.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="report-exports">
    <button className="ws-button ws-secondary" type="button" disabled={empty || busy || data.portfolioLoading || !!data.portfolioError}
      onClick={download}><Download size={15} aria-hidden="true" />PDF</button>
    {busy && <span role="status">Preparando archivo…</span>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
