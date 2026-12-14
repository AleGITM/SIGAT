import test from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "../src/services/reporting.js";
import { exportReport } from "../src/services/reportExport.js";
import { reportCsv } from "../src/services/reportCsv.js";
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

test("la subárea del proyecto limita el detalle y conserva aportes de otras subáreas", () => {
  const portfolio = { ...data,
    areas: [{ id: 2, nombre: "Áreas verdes y espacios públicos", subareas: [
      { id: "espacios-plazas", nombre: "Plazas y parques" }, { id: "espacios-riego", nombre: "Sistemas de riego" },
    ] }],
    recursos: data.recursos.map((r) => ({ ...r, subareaId: "espacios-plazas" })),
    proyectos: data.proyectos.map((p) => ({ ...p, subareaId: "espacios-riego" })),
  };
  const scope = { ...filters, area: "2", subarea: "espacios-riego" };
  const selection = exportReport(portfolio, scope, buildReport(portfolio, scope));
  assert.match(selection.criteria, /Sistemas de riego/);
  assert.deepEqual(selection.rows.map((row) => row.subarea), ["Sistemas de riego"]);
  assert.equal(selection.totals.monto, 0);
  assert.equal(selection.totals.presupuesto, 100);
  assert.equal(selection.totals.asignado, 120);
  assert.equal(selection.rows[0].cobertura, "120 %");
});

test("el PDF pagina detalles extensos y rechaza un conjunto espacial incompleto", () => {
  const rows = Array.from({ length: 105 }, (_, id) => ({ ...model.rows[0], id }));
  const doc = reportPdf({ ...model, rows });
  assert.ok(doc.getNumberOfPages() > 2);
  assert.match(doc.output(), /^%PDF-/);
  const result = { revisionCartera: "a", financiamiento: { recursos: 105, proyectos: 0, presupuesto: "0", independientes: "4200", asociadosEnSeleccion: "0" } };
  assert.throws(() => exportReport({ ...data, revisionCartera: "a" }, filters, null,
    { zones: [], result, detail: { revisionCartera: "a", registros: [] } }), /Actualiza/);
});

test("el detalle espacial y los gráficos deben compartir la revisión de la cartera aun con importes idénticos", () => {
  const portfolio = { ...data, revisionCartera: "a" };
  const result = { revisionCartera: "a", financiamiento: {
    recursos: 1, proyectos: 0, presupuesto: "0", independientes: "0", asociadosEnSeleccion: "40",
  } };
  const detail = { ...result, registros: [{ tipo: "recursos", id: 1 }] };
  const selection = { result, detail, zones: [] };
  const download = (input, spatial) => exportReport(input, filters, null, spatial);
  assert.equal(download(portfolio, selection).totals.monto, 40);
  assert.throws(() => download(data, selection), /Actualiza/);
  assert.throws(() => download({ ...portfolio, revisionCartera: "b" }, selection), /Actualiza/);
  for (const key of ["result", "detail"]) {
    assert.throws(() => download(portfolio, { ...selection, [key]: { ...selection[key], revisionCartera: "b" } }), /Actualiza/);
  }
});

test("CSV compatible con Excel conserva acentos, columnas monetarias y cobertura numérica", () => {
  const csv = reportCsv(model);
  assert.equal(csv[0], "\uFEFF");
  const [header, resource, project, end] = csv.split("\r\n");
  assert.equal(header.split(";").length, 15);
  assert.ok(resource.includes('"Árboles; Ñandú";"Recurso";"Colchagua";"San Fernando";"Educación";2027;"2027-06-30";40;;;;;'));
  assert.ok(project.includes(';"2027-01-01";;100;120;0;120;'));
  assert.equal(end, "");
  const historical = { ...filters, periodicidad: "anual", anio: "2026" };
  const old = reportCsv(exportReport(data, historical, buildReport(data, historical)));
  assert.ok(old.includes(';2026;"";5;'));
});

test("CSV neutraliza fórmulas, comillas y controles sin perder precisión en los CLP", () => {
  for (const prefix of ["=", "+", "-", "@", "  =", "\t@", "\r\n=", "\uFEFF+", "＝"]) {
    const csv = reportCsv({ rows: [{ ...model.rows[0], nombre: prefix + 'texto";otra', monto: 9007199254740993n }] });
    const lines = csv.split("\r\n");
    assert.equal(lines.length, 3);
    assert.ok(lines[1].startsWith("1;\"'"));
    assert.ok(lines[1].includes('texto"";otra"'));
    assert.ok(lines[1].includes(";9007199254740993;"));
  }
});
