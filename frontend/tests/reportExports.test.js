import test from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "../src/services/reporting.js";
import { exportReport } from "../src/services/reportExport.js";
import { reportPdf } from "../src/services/reportPdf.js";

const base = { anio: 2027, comunaId: "06301", categoria_id: 2, estado: "Activo", creadoPor: "privado" };
const data = {
  areas: [{ id: 2, nombre: "Educación" }],
  recursos: [
    { ...base, id: 1, nombre: "Árboles; Ñandú", fechaAsignacion: "2027-06-30", monto_asignado: 40 },
    { ...base, id: 2, nombre: "Julio", fechaAsignacion: "2027-07-01", monto_asignado: 80 },
    { ...base, id: 3, nombre: "Anulado", fechaAsignacion: "2027-06-30", monto_asignado: 100, estado: "Cancelado" },
    { ...base, id: 4, nombre: "Otra provincia", fechaAsignacion: "2027-02-01", monto_asignado: 500, comunaId: "06101" },
    { ...base, id: 5, nombre: "Histórico", anio: 2026, monto_asignado: 5 },
  ],
  proyectos: [{ ...base, id: 1, nombre: "Escuela", presupuesto: 100, fechaPresupuestaria: "2027-01-01" }],
  vinculosFinanciamiento: [{ recursoId: 1, proyectoId: 1 }, { recursoId: 2, proyectoId: 1 }],
};
const filters = { provincia: "063", anio: "2027", periodicidad: "semestral", semestre: "1" };
const model = exportReport(data, filters, buildReport(data, filters));

test("el archivo usa el período y la provincia visibles y preserva la cobertura acumulada", () => {
  assert.deepEqual(model.rows.map((r) => r.nombre), ["Árboles; Ñandú", "Escuela"]);
  assert.equal(model.rows[1].cobertura, "120 %");
  assert.equal(model.totals.monto, 40);
  assert.equal(model.totals.presupuesto, 100);
  assert.equal(model.totals.pendiente, 0);
  assert.ok(!JSON.stringify(model, (_, v) => typeof v === "bigint" ? String(v) : v).includes("privado"));
  assert.equal(buildReport(data, { ...filters, tipo: "proyectos" }).current.monto, 0);
  assert.equal(buildReport(data, { ...filters, tipo: "recursos" }).projects.length, 0);
  const empty = { ...filters, anio: "2026" };
  assert.throws(() => exportReport(data, empty, buildReport(data, empty)), /No hay inversiones/);
});

test("el PDF pagina detalles extensos y rechaza un conjunto espacial incompleto", () => {
  const rows = Array.from({ length: 105 }, (_, id) => ({ ...model.rows[0], id }));
  const doc = reportPdf({ ...model, rows });
  assert.ok(doc.getNumberOfPages() > 2);
  assert.match(doc.output(), /^%PDF-/);
  const result = { financiamiento: { recursos: 105, proyectos: 0, presupuesto: "0", independientes: "4200", asociadosEnSeleccion: "0" } };
  assert.throws(() => exportReport(data, filters, null, { zones: [], result, detail: { registros: [] } }), /Actualiza/);
});
