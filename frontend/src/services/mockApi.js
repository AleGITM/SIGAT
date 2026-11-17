import { demoStore } from "./demoStore.js";

// Adaptador local compatible con el dashboard. Sin red ni persistencia de datos.
export async function getZonas() { return demoStore.getSnapshot().zonas; }
export async function getCategorias() { return demoStore.getSnapshot().areas; }
export async function getRecursos() { return demoStore.getSnapshot().recursos.filter((record) => record.estado !== "Cancelado"); }
export async function getDashboard() {
  const recursos = await getRecursos();
  return {
    total_recursos: recursos.length,
    total_zonas: demoStore.getSnapshot().zonas.length,
    monto_total: recursos.reduce((sum, record) => sum + record.monto_asignado, 0),
  };
}
