import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { money } from "../utils/format.js";
import { fundingCoverage } from "./projectFunding.js";

const ink = "#173d4c";
const teal = "#126961";
const muted = "#465f6b";
const clp = (value) => money.format(BigInt(value));
const date = (iso) => iso ? iso.split("-").reverse().join("/") : "Sin fecha";
const generated = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago", dateStyle: "medium", timeStyle: "short",
});

export function reportPdf(report, charts = []) {
  const doc = new jsPDF({ format: "a4", compress: true });
  const { period, totals, rows, comparison, previous, spatialFunding } = report;
  const title = "Reporte de inversiones";
  doc.setProperties({ title: title + " · " + period, author: "SIGAT" });
  let y = 31;
  const font = (size, color = ink, weight = "normal") =>
    doc.setFont("helvetica", weight).setFontSize(size).setTextColor(color);
  function room(height) {
    if (y + height > 277) {
      doc.addPage();
      y = 31;
    }
  }
  function line(text, size = 10, color = muted, weight = "normal") {
    font(size, color, weight);
    for (const part of doc.splitTextToSize(text, 178)) {
      room(size * 0.45);
      doc.text(part, 16, y);
      y += size * 0.45;
    }
  }
  function section(label, height = 28) {
    room(height);
    y += 3;
    line(label, 12, teal, "bold");
  }
  function table(label, head, body, numeric = [], widths = {}) {
    if (!body.length) return;
    section(label, 24 + Math.min(body.length, 4) * 11);
    autoTable(doc, {
      head: [head], body, startY: y, margin: { left: 16, right: 16, top: 27, bottom: 22 },
      theme: "striped", rowPageBreak: "avoid", showHead: "everyPage",
      styles: { font: "helvetica", fontSize: 9, textColor: ink, cellPadding: 2, overflow: "linebreak", valign: "middle" },
      headStyles: { fillColor: ink, textColor: "#ffffff", fontStyle: "bold" },
      alternateRowStyles: { fillColor: "#eff6f5" },
      columnStyles: Object.fromEntries(head.map((_, i) => [i, {
        halign: numeric.includes(i) ? "right" : "left", cellWidth: widths[i] ?? "auto",
      }])),
    });
    y = doc.lastAutoTable.finalY + 7;
  }

  line(title, 20, ink, "bold");
  line(period, 14, teal, "bold");
  y += 2;
  line(report.territory);
  line(report.criteria);
  if (report.sinFecha) line(`Registros excluidos sin fecha financiera en el período seleccionado: ${report.sinFecha}.`);
  if (report.withoutLocation) line(`Sin ubicación verificada en las comunas intersectadas: ${report.withoutLocation} registros.`);
  if (report.sinFechaComparacion) line(`Sin fecha financiera en ${previous}: ${report.sinFechaComparacion} registros excluidos.`);
  y += 4;
  room(24);
  doc.setFillColor("#eaf4f2").roundedRect(16, y, 178, 20, 1, 1, "F");
  const cards = [[`Recursos asignados (${totals.recursos})`, totals.monto],
    [`Presupuesto de proyectos (${totals.proyectos})`, totals.presupuesto]];
  cards.forEach(([label, value], i) => {
    const x = 20 + i * 89;
    font(10, muted).text(label, x, y + 7);
    font(14, ink, "bold").text(clp(value), x, y + 15, { maxWidth: 81 });
  });
  y += 27;
  if (report.variation != null) {
    const delta = report.variation.toLocaleString("es-CL", { style: "percent", maximumFractionDigits: 1 });
    line(`Variación de la asignación frente a ${previous}: ${delta}.`);
  }
  if (totals.proyectos) {
    line(`Financiamiento acumulado: ${clp(totals.asignado)}    Pendiente: ${clp(totals.pendiente)}    Cobertura: ${fundingCoverage(totals)}`, 10, ink, "bold");
    line("La cobertura incluye todos los recursos vigentes vinculados a los proyectos seleccionados, incluso los asignados fuera del período o del territorio.", 9);
  }
  if (spatialFunding) {
    line(`En la selección: ${clp(spatialFunding.asociadosEnSeleccion)} vinculados y ${clp(spatialFunding.independientes)} independientes. De los vinculados, ${clp(spatialFunding.asignadoEnSeleccion)} corresponden a los proyectos seleccionados.`);
  }
  for (const chart of charts) {
    section(chart.title, 84);
    doc.addImage(chart.image, "PNG", 16, y, 178, 69);
    y += 76;
  }
  if (!charts.length) {
    const series = comparison.length ? comparison : [{ nombre: period, ...totals }];
    const seriesAmounts = [
      ["Asignación de recursos", (r) => r.monto ?? BigInt(r.independientes) + BigInt(r.asociadosEnSeleccion)],
      ["Presupuesto de proyectos", (r) => r.presupuesto],
    ];
    for (const [label, amount] of seriesAmounts) {
      const max = Math.max(...series.map((item) => Number(amount(item))));
      if (!max) continue;
      section(label, 26);
      for (const item of series) {
        room(14);
        line(item.nombre, 9);
        doc.setFillColor(teal).rect(16, y, 120 * Number(amount(item)) / max, 3, "F");
        font(9, ink).text(clp(amount(item)), 194, y + 3, { align: "right" });
        y += 8;
      }
    }
  }
  table("Comparación territorial y unión sin duplicados", ["Superficie", "Recursos", "Proyectos", "Asignación", "Presupuesto", "Sin fecha"],
    comparison.map((c) => [c.nombre, c.recursos, c.proyectos, clp(BigInt(c.independientes) + BigInt(c.asociadosEnSeleccion)), clp(c.presupuesto), c.sinFecha]), [1, 2, 3, 4, 5]);
  table("Indicadores por período", ["Período", "Recursos", "Asignación", "Proyectos", "Presupuesto"],
    report.evolution.map((r) => [r.label, r.recursos, clp(r.monto), r.proyectos, clp(r.presupuesto)]), [1, 2, 3, 4]);
  table("Asignación por área", ["Área", period, ...(previous ? [previous] : [])],
    report.areas.map((r) => [r.nombre, clp(r.actual), ...(previous ? [clp(r.anterior)] : [])]), [1, 2]);
  const projects = rows.filter((r) => r.tipo === "Proyecto");
  table("Financiamiento acumulado por proyecto", ["Proyecto", "Presupuesto", "Asociado", "Pendiente", "Cobertura"],
    projects.map((r) => [r.nombre, clp(r.presupuesto), clp(r.asignado), clp(r.pendiente), r.cobertura]), [1, 2, 3, 4], { 0: 55 });
  for (const [type, label, amount] of [["Recurso", "Recursos", "Asignación"], ["Proyecto", "Proyectos", "Presupuesto"]]) {
    table(label + " del período", ["ID", "Nombre", "Comuna, área y subárea", "Fecha financiera", amount],
      rows.filter((r) => r.tipo === type).map((r) => [r.id, r.nombre, [r.comuna, r.area, r.subarea].join(" / "), date(r.fecha), clp(r.monto ?? r.presupuesto)]),
      [4], { 0: 16, 1: 54, 2: 43, 3: 28 });
  }
  const pages = doc.getNumberOfPages();
  const stamp = generated.format(new Date());
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    font(16, teal, "bold").text("SIGAT", 16, 16);
    font(9, muted).text("Región de O'Higgins", 39, 16);
    font(9, ink).text("Generado el " + stamp, 194, 16, { align: "right" });
    doc.setDrawColor(teal).setLineWidth(0.4).line(16, 20, 194, 20);
    doc.setDrawColor("#c5d6d5").line(16, 281, 194, 281);
    font(9, muted).text(period + "   /   Montos en CLP", 16, 288);
    doc.text(`Página ${i} de ${pages}`, 194, 288, { align: "right" });
  }
  return doc;
}
