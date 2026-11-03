
/*
 * SIGAT - Datos de demostración
 * Todos los registros son ficticios.
 * Campos provisionales hasta confirmar el contrato API.
 */

const zonas = [
  {
    id: 1,
    nombre: "Zona de prueba A",
  },
  {
    id: 2,
    nombre: "Zona de prueba B",
  },
];

const categorias = [
  {
    id: 1,
    nombre: "Infraestructura",
  },
  {
    id: 2,
    nombre: "Espacios públicos",
  },
];

const recursos = [
  {
    id: 1,
    nombre: "Mejoramiento de plaza",
    descripcion: "Proyecto ficticio de demostración",
    monto_asignado: 25000000,
    zona_id: 1,
    categoria_id: 2,
    anio: 2026,
  },
  {
    id: 2,
    nombre: "Equipamiento comunitario",
    descripcion: "Proyecto ficticio de demostración",
    monto_asignado: 12000000,
    zona_id: 2,
    categoria_id: 1,
    anio: 2026,
  },
];

// Obtener todas las zonas
export async function getZonas() {
  return zonas;
}

// Obtener todas las categorías
export async function getCategorias() {
  return categorias;
}

// Obtener todos los recursos
export async function getRecursos() {
  return recursos;
}

// Obtener métricas del dashboard
export async function getDashboard() {
  const totalRecursos = recursos.length;
  const totalZonas = zonas.length;

  const montoTotal = recursos.reduce(
    (acumulador, recurso) =>
      acumulador + recurso.monto_asignado,
    0
  );

  return {
    total_recursos: totalRecursos,
    total_zonas: totalZonas,
    monto_total: montoTotal,
  };
}
