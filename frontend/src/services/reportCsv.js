// Excel en español utiliza punto y coma como separador y coma decimal.
const headers = ["ID", "Nombre", "Tipo de inversión", "Provincia", "Comuna", "Área de inversión",
  "Año", "Fecha financiera", "Monto asignado (CLP)", "Presupuesto (CLP)",
  "Financiamiento asociado acumulado (CLP)", "Financiamiento pendiente (CLP)", "Cobertura (%)", "Estado", "Subárea"];

function textCell(value) {
  const text = String(value ?? "").replace(/\p{Cc}/gu, " ");
  // Las comillas CSV no evitan que Excel evalúe el contenido de una celda.
  const safe = /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function integer(value) {
  return value == null ? "" : String(BigInt(value));
}

export function reportCsv({ rows }) {
  const lines = rows.map((r) => [
    integer(r.id), textCell(r.nombre), textCell(r.tipo), textCell(r.provincia), textCell(r.comuna),
    textCell(r.area), integer(r.anio), textCell(r.fecha), integer(r.monto), integer(r.presupuesto),
    integer(r.asignado), integer(r.pendiente),
    r.cobertura && r.cobertura !== "No aplica" ? r.cobertura.replaceAll(".", "").replace(" %", "") : "",
    textCell(r.estado), textCell(r.subarea),
  ].join(";"));
  return "\uFEFF" + [headers.join(";"), ...lines, ""].join("\r\n");
}
