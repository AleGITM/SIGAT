import { subareaName } from "./subareas.js";
import { communes } from "../data/territory.js";
import { financialDate, periodLabel } from "./periods.js";
import { localZoneLabel } from "./localZones.js";
import { projectFundingRows, fundingCoverage } from "./projectFunding.js";
import { sumClp } from "../utils/clp.js";
import { provinces } from "./territorialOptions.js";

const communeById = new Map(communes.map((c) => [c.id, c]));
const changed = "Los resultados cambiaron. Actualiza el reporte antes de descargar.";
const byYear = (filters, row) => periodLabel(filters, row.anio);

// Solo se trasladan campos públicos a los generadores de archivos.
export function exportReport(data, filters, report, spatial) {
  const areas = new Map(data.areas.map((a) => [String(a.id), a.nombre]));
  const commune = communeById.get(filters.comuna);
  const territory = [
    "Región de O'Higgins", commune?.provincia ?? provinces.find(([id]) => id === filters.provincia)?.[1],
    commune?.nombre, ...(spatial?.zones.map((z) => z.nombre) ?? []),
  ].filter(Boolean).join(" / ");
  const criteria = [
    filters.tipo === "proyectos" ? "Proyectos" : filters.tipo === "recursos" ? "Recursos" : "Recursos y proyectos",
    areas.get(filters.area) ?? "Todas las áreas",
    ...(filters.subarea ? [subareaName(data.areas, filters.area, filters.subarea)] : []),
    filters.zona ? localZoneLabel(filters.zona, data.zonas) : "Todas las zonas",
  ].join(" / ");
  let resources = report?.resources;
  let projects = report?.projects;
  let funding;
  let comparison = [];
  if (spatial) {
    const { result, comparing, detail, zones } = spatial;
    // Igual cantidad e importe no garantizan las mismas inversiones.
    if (!data.revisionCartera || result.revisionCartera !== data.revisionCartera
      || detail.revisionCartera !== data.revisionCartera) throw new Error(changed);
    const ids = new Set(detail.registros.map((r) => r.tipo + ":" + r.id));
    resources = data.recursos.filter((r) => r.estado === "Activo" && ids.has("recursos:" + r.id));
    projects = data.proyectos.filter((p) => p.estado !== "Cancelado" && ids.has("proyectos:" + p.id));
    funding = (comparing ? result.conjunto : result).financiamiento;
    if (comparing) comparison = [...result.individuales, result.conjunto].map((item, i) => ({
      nombre: zones[i]?.nombre ?? "Unión", ...item.financiamiento, sinFecha: item.sinFecha ?? 0,
    }));
  }
  const funded = projectFundingRows(projects, data);
  const totals = {
    recursos: resources.length, proyectos: projects.length,
    monto: sumClp(resources, "monto_asignado"), presupuesto: sumClp(funded, "presupuesto"),
    asignado: sumClp(funded, "asignado"), pendiente: sumClp(funded, "pendiente"),
  };
  const expected = funding ? { ...funding, monto: BigInt(funding.independientes) + BigInt(funding.asociadosEnSeleccion) } : report.current;
  for (const key of Object.keys(totals)) {
    if (expected[key] != null && BigInt(expected[key]) !== BigInt(totals[key])) throw new Error(changed);
  }
  if (!resources.length && !projects.length) throw new Error("No hay inversiones para exportar.");
  const row = (record, tipo) => ({
    id: record.id, nombre: record.nombre, tipo,
    provincia: communeById.get(record.comunaId)?.provincia, comuna: communeById.get(record.comunaId)?.nombre,
    subarea: subareaName(data.areas, record.categoria_id, record.subareaId),
    area: areas.get(String(record.categoria_id)), anio: record.anio, fecha: financialDate(record) ?? "",
    estado: record.estado,
  });
  const rows = [
    ...resources.map((r) => ({ ...row(r, "Recurso"), monto: r.monto_asignado })),
    ...funded.map((p) => ({ ...row(p, "Proyecto"), presupuesto: p.presupuesto,
      asignado: p.asignado, pendiente: p.pendiente, cobertura: fundingCoverage(p) })),
  ];
  return {
    period: periodLabel(filters), territory, criteria, totals, rows, comparison,
    sinFecha: report?.sinFecha ?? spatial?.detail.sinFecha ?? 0,
    sinFechaComparacion: report?.sinFechaComparacion ?? 0,
    previous: report?.previous && byYear(filters, report.previous),
    variation: report?.variation,
    evolution: report?.annual.filter((y) => y.recursos || y.proyectos).map((y) => ({ ...y, label: byYear(filters, y) })) ?? [],
    areas: report?.byArea.filter((a) => a.actual || a.anterior) ?? [],
    spatialFunding: funding,
    withoutLocation: spatial?.detail.excluidos,
  };
}
