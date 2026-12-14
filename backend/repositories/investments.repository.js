const { HttpError } = require("../middleware/http");

const { periodSql, portfolioRevisionSql } = require("../services/periods");

const errors = {
  "28000": [401, "SESSION_EXPIRED", "La sesión no está vigente"],
  "42501": [403, "FORBIDDEN", "No tienes permiso para esta operación"],
  P0002: [404, "NOT_FOUND", "El registro solicitado no está disponible"],
  SG409: [409, "REQUEST_CONFLICT", "El registro está cancelado o ya tiene una solicitud pendiente o resuelta"],
  SG411: [409, "FUNDING_ALREADY_LINKED", "Un recurso ya está asociado a un proyecto"],
  SG421: [422, "FUNDING_CONTEXT_MISMATCH", "El recurso y el proyecto deben compartir comuna, área y año"],
  SG410: [409, "OPERATION_KEY_CONFLICT", "La clave de esta operación ya fue usada con otros datos"],
  SG503: [503, "GEO_UNAVAILABLE", "La cartografía comunal vigente no está disponible"],
  SG413: [409, "NO_PENDING_LOCATION", "No hay una ubicación pendiente de verificación"],
  SG412: [409, "STALE_RECORD", "El registro cambió. Revisa su estado antes de continuar"],
  "23505": [409, "DUPLICATE_REQUEST", "Ya existe una operación sobre este registro"],
  "23503": [422, "INVALID_REFERENCE", "Revisa la comuna, el área, la subárea o la zona seleccionada"],
  "23514": [422, "INVALID_RECORD", "Los valores no cumplen las reglas del registro"],
  "23502": [422, "MISSING_VALUE", "Faltan valores obligatorios"],
  "22023": [422, "INVALID_PROPOSAL", "Revisa los valores de la propuesta"],
  "22P02": [422, "INVALID_VALUE", "Revisa el formato de los valores"],
};

const fieldConstraints = {
  recurso_anio_asignacion: ["fechaAsignacion", "La fecha de asignación debe corresponder al año de inversión."],
  proyecto_anio_presupuestario: ["fechaPresupuestaria", "La fecha presupuestaria debe corresponder al año de inversión."],
  inversion_anio: ["anio", "El año de inversión debe estar entre 2027 y 2100"],
  financiamiento_contexto_recurso: ["comunaId", "Retira el vínculo de financiamiento antes de cambiar la comuna, el área o el año del recurso"],
  financiamiento_contexto_proyecto: ["comunaId", "Retira los vínculos de financiamiento antes de cambiar la comuna, el área o el año del proyecto"],
  inversion_comuna: ["comunaId", "Selecciona una comuna válida"],
  recursos_comuna_cut_fkey: ["comunaId", "Selecciona una comuna válida"],
  proyectos_comuna_cut_fkey: ["comunaId", "Selecciona una comuna válida"],
  inversion_area: ["categoria_id", "Selecciona un área disponible"],
  inversion_subarea: ["subareaId", "Selecciona una subárea disponible para esta área"],
  inversion_ubicacion_comuna: ["latitud", "La ubicación no pertenece a la comuna declarada. Elige un punto compatible o indica expresamente que deseas retirar la ubicación"],
  inversion_ubicacion_formato: ["latitud", "Ingresa coordenadas WGS 84 y un enlace válido si informas una fuente"],
  inversion_zona: ["zona_id", "Selecciona una zona disponible para esta comuna"],
  proyecto_orden_fechas: ["fechaTermino", "Debe ser igual o posterior a la fecha de inicio"],
};

function mapError(error) {
  if (error.constraint === "inversion_sin_cambios") {
    return new HttpError(422, "NO_EFFECTIVE_CHANGES", "La solicitud no contiene cambios efectivos");
  }
  if (error.constraint === "inversion_fecha_propuesta" || error.constraint === "inversion_fecha_obligatoria") {
    const field = ["fechaAsignacion", "fecha_asignacion"].includes(error.column) ? "fechaAsignacion" : "fechaPresupuestaria";
    const issue = "Conserva la fecha financiera o indica otra del año de inversión.";
    return new HttpError(422, "INVALID_RECORD_FIELD", issue, [{ field, issue }]);
  }
  const invalidField = fieldConstraints[error.constraint];
  if (invalidField) {
    const [field, issue] = invalidField;
    return new HttpError(422, "INVALID_RECORD_FIELD", issue, [{ field, issue }]);
  }
  if (errors[error.code]) return new HttpError(...errors[error.code]);
  if (error.code?.startsWith("08") || ["ECONNREFUSED", "ENOENT", "57P01"].includes(error.code)) {
    return new HttpError(503, "DATABASE_UNAVAILABLE", "La base de datos no está disponible");
  }
  return error;
}

const areaCatalog = `SELECT coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object(
  'subareas',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.orden) FROM sigat_api.subareas s
    WHERE s.area_id=a.id),'[]')) ORDER BY a.orden),'[]') FROM sigat_api.areas a`;

function createInvestmentsRepository(pool) {
  if (!pool) return null;
  const query = async (sql, args = []) => {
    try { return (await pool.query(sql, args)).rows; }
    catch (error) { throw mapError(error); }
  };
  const call = async (sql, args) => (await query(sql, args))[0].data;
  return {
    hasSubarea: (area, subarea) => call(
      "SELECT EXISTS (SELECT FROM sigat_api.subareas WHERE area_id=$1 AND id=$2) AS data", [area, subarea]),
    readAreas: (active) => call(`SELECT (${areaCatalog} WHERE $1::boolean IS NULL OR a.activa=$1) AS data`, [active]),
    readPublicInvestment: (kind, id) => call(kind === "recursos"
      ? "SELECT (SELECT to_jsonb(r) FROM sigat_api.recursos r WHERE r.id=$1 AND r.estado='Activo') AS data"
      : "SELECT (SELECT to_jsonb(p) FROM sigat_api.proyectos p WHERE p.id=$1 AND p.estado<>'Cancelado') AS data", [id]),
    proposedLocation: (session, kind, id) => call(
      "SELECT sigat_api.ubicacion_propuesta($1,$2,$3) AS data", [session,kind,id]),
    verifyLocation: (session, kind, id, { version, fuente }) => query(
      "SELECT sigat_api.verificar_ubicacion($1,$2,$3,$4,$5)", [session,kind,id,version,fuente]),
    readPeriod: (args) => call(periodSql, args),
    readPortfolio: (includeGeometry = true) => call(`SELECT jsonb_build_object(
      'revisionCartera', ${portfolioRevisionSql},
      'recursos', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM sigat_api.recursos r),'[]'),
      'proyectos', coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM sigat_api.proyectos p),'[]'),
      'vinculosFinanciamiento', coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v."proyectoId",v."recursoId")
        FROM sigat_api.proyecto_recursos v),'[]'),
      'areas', (${areaCatalog}),
      'zonas', coalesce((SELECT jsonb_agg(to_jsonb(z) ORDER BY z.id) FROM
        (SELECT id,nombre,tipo,"comunaId",activa${includeGeometry ? ",geometry" : ""} FROM sigat_api.zonas_referencia) z),'[]'),
      'totalesAnuales', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.grupo)
        FROM sigat_api.resumen(NULL,NULL,NULL,NULL,'anual') t),'[]')
    ) AS data`),
    create: (session, key, kind, input) => call(
      "SELECT sigat_api.alta_inversion($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb) AS data",
      [session,key,kind,input.nombre,input.descripcion ?? "",input.comunaId,input.categoria_id,input.subareaId,input.anio,
        input.prioridad,input.monto_asignado ?? input.presupuesto,input.zona_id ?? null,input.estado ?? null,
        kind === "proyectos"
          ? { fechaPresupuestaria: input.fechaPresupuestaria, fechaInicio: input.fechaInicio ?? null, fechaTermino: input.fechaTermino ?? null }
          : { fechaAsignacion: input.fechaAsignacion },
        input.ubicacion ?? null]),
    saveFunding: (session,key,id,alta,agregar,retirar) => call(
      "SELECT sigat_api.guardar_financiamiento($1,$2,$3,$4::jsonb,$5::bigint[],$6::bigint[]) AS data",
      [session,key,id,alta,agregar,retirar]),
    readRequests: async (session) => (await query("SELECT * FROM sigat_api.leer_solicitudes_inversion($1) AS data", [session])).map((row) => row.data),
    createRequest: (session, key, input) => call("SELECT sigat_api.enviar_solicitud_inversion($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS data",
      [session,key,input.kind,input.registroId,input.tipo,input.version,input.justificacion,input.campos ?? null,input.correccionSugerida ?? null,input.revisionOrigenId ?? null]),
    resolve: (session,id,input) => query("SELECT sigat_api.resolver_solicitud_inversion($1,$2,$3,$4)", [session,id,input.aprobada,input.resolucion]),
    prioritize: (session,id,priority) => query("SELECT sigat_api.priorizar_solicitud($1,$2,$3)", [session,id,priority]),
    markRead: (session,id) => query("SELECT sigat_api.marcar_solicitud_leida($1,$2)", [session,id]),
    setAreaActive: (session,id,active) => query("SELECT sigat_api.cambiar_catalogo($1,$2,NULL,$3)", [session,id,active]),
    readUsers: (session) => query('SELECT id, name AS nombre,email,role,"comunaId",estado FROM sigat_api.listar_usuarios($1)', [session]),
  };
}

module.exports = { createInvestmentsRepository, mapError };
