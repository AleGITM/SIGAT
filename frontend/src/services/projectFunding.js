import { sumClp } from "../utils/clp.js";

export function eligibleFundingResources(project, { recursos, vinculosFinanciamiento = [] }) {
  const linked = new Set(vinculosFinanciamiento.map((link) => link.recursoId));
  return recursos.filter((resource) => resource.estado === "Activo" && !linked.has(resource.id)
    && resource.comunaId === project.comunaId && resource.categoria_id === Number(project.categoria_id)
    && resource.anio === Number(project.anio));
}

export function projectFundingRows(projects, { recursos, vinculosFinanciamiento = [] }) {
  const resources = new Map(recursos.map((item) => [item.id, item]));
  const linked = new Map();
  for (const { proyectoId, recursoId } of vinculosFinanciamiento) {
    const resource = resources.get(recursoId);
    if (!resource) continue;
    const items = linked.get(proyectoId) ?? [];
    items.push(resource);
    linked.set(proyectoId, items);
  }
  return projects.map((project) => {
    const asociados = linked.get(project.id) ?? [];
    const presupuesto = project.presupuesto ?? project.monto;
    const asignado = sumClp(asociados.filter(({ estado }) => estado === "Activo"), "monto_asignado");
    const saldo = BigInt(presupuesto) - BigInt(asignado);
    return { ...project, presupuesto, asociados, asignado, pendiente: saldo > 0n ? saldo : 0n };
  });
}

export function fundingCoverage({ presupuesto, asignado }) {
  const budget = BigInt(presupuesto);
  if (budget === 0n) return "No aplica";
  const tenths = (BigInt(asignado) * 1000n + budget / 2n) / budget;
  const whole = new Intl.NumberFormat("es-CL").format(tenths / 10n);
  return `${whole}${tenths % 10n ? `,${tenths % 10n}` : ""} %`;
}
