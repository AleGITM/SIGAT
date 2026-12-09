// Catálogo sintético usado por las pruebas. Los IDs 1 y 2 y las cuatro subáreas históricas
// conservan las referencias utilizadas por los registros anteriores de SIGAT.
// Las subáreas son una propuesta controlada, pendiente de validar con datasets.
export const areaCatalog = [
  { id: 3, nombre: "Salud", color: "#29B6D8", activa: true, subareas: [
    { id: "salud-atencion", nombre: "Atención primaria", activa: true },
    { id: "salud-equipamiento", nombre: "Equipamiento sanitario", activa: true },
  ] },
  { id: 4, nombre: "Educación", color: "#E05B57", activa: true, subareas: [
    { id: "educacion-infraestructura", nombre: "Infraestructura educativa", activa: true },
    { id: "educacion-apoyo", nombre: "Apoyo educativo", activa: true },
  ] },
  { id: 5, nombre: "Seguridad pública", color: "#315A87", activa: true, subareas: [
    { id: "seguridad-prevencion", nombre: "Prevención comunitaria", activa: true },
    { id: "seguridad-equipamiento", nombre: "Equipamiento de seguridad", activa: true },
  ] },
  { id: 2, nombre: "Áreas verdes y espacios públicos", color: "#3B9965", activa: true, subareas: [
    { id: "espacios-plazas", nombre: "Plazas y parques", activa: true },
    { id: "espacios-accesibilidad", nombre: "Accesibilidad", activa: true },
  ] },
  { id: 6, nombre: "Deportes y recreación", color: "#E68B35", activa: true, subareas: [
    { id: "deportes-recintos", nombre: "Recintos deportivos", activa: true },
    { id: "deportes-actividades", nombre: "Actividad física y recreación", activa: true },
  ] },
  { id: 1, nombre: "Infraestructura y obras públicas", color: "#8973BA", activa: true, subareas: [
    { id: "infra-equipamiento", nombre: "Equipamiento comunitario", activa: true },
    { id: "infra-conectividad", nombre: "Conectividad local", activa: true },
  ] },
  { id: 7, nombre: "Desarrollo social", color: "#C077A5", activa: true, subareas: [
    { id: "social-apoyo", nombre: "Apoyo comunitario", activa: true },
    { id: "social-inclusion", nombre: "Inclusión social", activa: true },
  ] },
  { id: 8, nombre: "Medioambiente y servicios municipales", color: "#0D9488", activa: true, subareas: [
    { id: "ambiente-residuos", nombre: "Gestión de residuos", activa: true },
    { id: "ambiente-servicios", nombre: "Servicios municipales", activa: true },
  ] },
];

export function reconcileAreaCatalog(previous = []) {
  return areaCatalog.map((fixed) => {
    const old = previous.find((area) => area.id === fixed.id);
    return { ...fixed, activa: old?.activa ?? true, subareas: fixed.subareas.map((subarea) => ({
      ...subarea, activa: old?.subareas?.find((item) => item.id === subarea.id)?.activa ?? true,
    })) };
  });
}
