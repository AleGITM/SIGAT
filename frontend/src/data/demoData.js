import { areaCatalog } from "./areaCatalog.js";
import { communes } from "./territory.js";

// Alias compatible con los formularios existentes. El catálogo territorial es
// oficial; únicamente los recursos, proyectos y usuarios siguientes son ficticios.
export const comunasDemo = communes;

export const demoData = {
  areas: areaCatalog,
  zonas: [{ id: 1, nombre: "Zona de prueba A" }, { id: 2, nombre: "Zona de prueba B" }],
  recursos: [
    { id: 1, nombre: "Mejoramiento de plaza", descripcion: "Renovación de mobiliario y recorridos peatonales de ejemplo.", monto_asignado: 25000000, zona_id: 1, categoria_id: 2, subareaId: "espacios-plazas", comunaId: "06301", anio: 2026, prioridad: "Alta", estado: "Activo" },
    { id: 2, nombre: "Equipamiento comunitario", descripcion: "Equipamiento de una sede comunitaria ficticia.", monto_asignado: 12000000, zona_id: 2, categoria_id: 1, subareaId: "infra-equipamiento", comunaId: "06301", anio: 2026, prioridad: "Media", estado: "Activo" },
    { id: 3, nombre: "Conectividad de barrio", descripcion: "Asignación de ejemplo para recorridos locales.", monto_asignado: 18000000, zona_id: 2, categoria_id: 1, subareaId: "infra-conectividad", comunaId: "06101", anio: 2025, prioridad: "Alta", estado: "Activo" },
    { id: 4, nombre: "Accesibilidad de espacios", descripcion: "Intervención ficticia en accesos peatonales.", monto_asignado: 9000000, zona_id: 1, categoria_id: 2, subareaId: "espacios-accesibilidad", comunaId: "06303", anio: 2026, prioridad: "Baja", estado: "Activo" },
    { id: 5, nombre: "Renovación de sede", descripcion: "Registro histórico ficticio para comparación anual.", monto_asignado: 16000000, zona_id: 1, categoria_id: 1, subareaId: "infra-equipamiento", comunaId: "06301", anio: 2025, prioridad: "Media", estado: "Activo" },
    { id: 6, nombre: "Recuperación de plaza", descripcion: "Registro histórico ficticio para comparación anual.", monto_asignado: 11000000, zona_id: 2, categoria_id: 2, subareaId: "espacios-plazas", comunaId: "06303", anio: 2024, prioridad: "Media", estado: "Activo" },
  ],
  proyectos: [
    { id: 1, nombre: "Red de sedes comunitarias", descripcion: "Proyecto de ejemplo para equipamiento de sedes.", comunaId: "06301", categoria_id: 1, subareaId: "infra-equipamiento", presupuesto: 48000000, anio: 2026, prioridad: "Alta", estado: "En ejecución" },
    { id: 2, nombre: "Entornos peatonales", descripcion: "Mejoras de accesibilidad de ejemplo.", comunaId: "06101", categoria_id: 2, subareaId: "espacios-accesibilidad", presupuesto: 32000000, anio: 2025, prioridad: "Media", estado: "Finalizado" },
    { id: 3, nombre: "Plazas de encuentro", descripcion: "Proyecto ficticio de recuperación de espacios.", comunaId: "06303", categoria_id: 2, subareaId: "espacios-plazas", presupuesto: 21000000, anio: 2026, prioridad: "Baja", estado: "En formulación" },
    { id: 4, nombre: "Accesos comunitarios", descripcion: "Antecedente ficticio para el análisis anual.", comunaId: "06301", categoria_id: 1, subareaId: "infra-conectividad", presupuesto: 19000000, anio: 2024, prioridad: "Media", estado: "Finalizado" },
  ],
  solicitudes: [],
  usuarios: [
    { id: "demo-admin", nombre: "Ana Administradora", email: "admin@sigat.example", role: "administrador", comunaId: null, estado: "Activa" },
    { id: "demo-funcionario", nombre: "Felipe Municipal", email: "funcionario@sigat.example", role: "funcionario", comunaId: "06301", estado: "Activa" },
    { id: "demo-consultor", nombre: "Camila Consultora", email: "consultor@sigat.example", role: "consultor", comunaId: null, estado: "Activa" },
  ],
};
