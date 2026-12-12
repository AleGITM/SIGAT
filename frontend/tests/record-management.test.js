import { investmentFields, requestFields } from "../src/services/investments.js";
import assert from "node:assert/strict";
import test from "node:test";
import { recordListing } from "../src/components/registros/recordListing.js";
import { validateRecordDraft } from "../src/components/registros/recordForm.js";

const base = { nombre: "Plaza", descripcion: "Iluminación peatonal", comunaId: "06301", categoria_id: 2,
  subareaId: "espacios-plazas", anio: 2026, prioridad: "Media", estado: "Activo" };
const records = Array.from({ length: 24 }, (_, i) => ({
  ...base, id: i + 1, nombre: `Plaza ${i + 1}`, monto_asignado: i + 1,
  creadoEn: `2026-11-${String(i + 1).padStart(2, "0")}T12:00:00-03:00`,
}));

test("listado combina descripción, clasificación, año y estado y conserva el total al paginar", () => {
  const params = new URLSearchParams("buscar=iluminacion&comuna=06301&categoria=2&subarea=espacios-plazas&anio=2026&estado=Activo&prioridad=Media&orden=monto&pagina=2");
  const result = recordListing([...records, { ...records[0], id: 25, estado: "Cancelado" }, { ...records[0], id: 26, anio: 2025 }], "recursos", params, "categoria");
  assert.equal(result.matching.length, 24);
  assert.equal(result.pages, 2);
  assert.deepEqual(result.rows.map(({ id }) => id), [4, 3, 2, 1]);
  params.set("orden", "fecha");
  assert.equal(recordListing(records, "recursos", params, "categoria").matching[0].id, 24);
  params.set("pagina", "999");
  assert.equal(recordListing(records, "recursos", params, "categoria").page, 2);
});

test("coinciden los seis órdenes de recursos y proyectos en consulta y gestión", () => {
  const entries = [
    [1, "Zulu", "06101", "Baja", 2, 100],
    [2, "Alfa", "06110", "Media", 4, 250],
    [3, "Medio", "06201", "Alta", 1, 500],
    [4, "Beta", "06117", "Alta", 3, 10],
  ];
  const expected = [
    ["", [2, 4, 1, 3]], ["fecha", [2, 4, 1, 3]], ["fecha-asc", [3, 1, 4, 2]],
    ["comuna", [2, 3, 1, 4]], ["prioridad", [4, 3, 2, 1]],
    ["monto", [3, 2, 1, 4]], ["monto-asc", [4, 1, 2, 3]],
    ["nombre", [2, 4, 1, 3]], ["desconocido", [2, 4, 1, 3]],
  ];
  for (const kind of ["recursos", "proyectos"]) {
    const amount = kind === "recursos" ? "monto_asignado" : "presupuesto";
    const rows = entries.map(([id, nombre, comunaId, prioridad, day, value]) => ({
      ...base, id, nombre, comunaId, prioridad, creadoEn: `2026-11-0${day}T12:00:00-03:00`, [amount]: value,
    }));
    for (const areaKey of ["area", "categoria"]) {
      for (const [order, ids] of expected) {
        const params = new URLSearchParams({ [areaKey]: "2", anio: "2026" });
        if (order) params.set("orden", order);
        assert.deepEqual(recordListing(rows, kind, params, areaKey).rows.map(({ id }) => id), ids);
      }
    }
  }
});

test("las fechas ausentes quedan al final en ambos sentidos y los empates tienen un orden estable", () => {
  const tied = [records[2], { ...records[1], creadoEn: null }, { ...records[0], creadoEn: records[2].creadoEn }];
  const ids = (order) => recordListing(tied, "recursos", new URLSearchParams({ orden: order }), "area")
    .rows.map(({ id }) => id);
  assert.deepEqual(ids("fecha"), [1, 3, 2]);
  assert.deepEqual(ids("fecha-asc"), [1, 3, 2]);
});

test("formulario permite fechas opcionales y detecta montos y calendarios inválidos", () => {
  const options = { resource: false, subareas: [{ id: base.subareaId }], form: { elements: [] } };
  const draft = { ...base, anio: 2027, presupuesto: "0", fechaPresupuestaria: "2027-05-01", fechaInicio: "2028-02-29", fechaTermino: "" };
  assert.deepEqual(validateRecordDraft(draft, options), {});
  for (const value of ["", "-1", "4.5", "9007199254740992"]) {
    assert.ok(validateRecordDraft({ ...draft, presupuesto: value }, options).presupuesto);
  }
  assert.ok(validateRecordDraft({ ...draft, fechaInicio: "2027-02-29" }, options).fechaInicio);
  assert.ok(validateRecordDraft({ ...draft, fechaTermino: "2028-02-28" }, options).fechaTermino);
});

test("alta y modificación comparten coordenadas opcionales sin una marca de verificación", () => {
  const draft = { comunaId: "06301", categoria_id: "2", zona_id: "1", anio: "2026", monto_asignado: "10",
    cambiarUbicacion: false, latitud: "-34.586", longitud: "-70.99", fuenteUbicacion: "" };
  assert.equal(investmentFields("recursos", draft).ubicacion, undefined);
  const pending = { ...draft, cambiarUbicacion: true };
  const location = investmentFields("recursos", pending).ubicacion;
  assert.deepEqual(location, { tipo: "propuesta", latitud: -34.586, longitud: -70.99 });
  assert.deepEqual(requestFields("recursos", { id: 12, version: 1 }, "modificacion", "Ajustar punto", pending).campos.ubicacion, location);
});

test("la edición diferencia omitir la ubicación y retirarla explícitamente", () => {
  const draft = { ...base, zona_id: 1, monto_asignado: 500 };
  const original = { id: 12, version: 2 };
  assert.equal(Object.hasOwn(requestFields("recursos", original, "modificacion", "Sin cambios de ubicación", draft).campos, "ubicacion"), false);
  const removal = { ...draft, retirarUbicacion: true };
  assert.equal(requestFields("recursos", original, "modificacion", "Retirar ubicación", removal).campos.ubicacion, null);
  assert.equal(Object.hasOwn(investmentFields("recursos", removal), "ubicacion"), false);
});

test("el listado separa recursos con zona, sin zona y el total de la cartera", () => {
  const records = [{ id: 1, nombre: "A", zona_id: 2 }, { id: 2, nombre: "B", zona_id: null }];
  const listing = (zone) => recordListing(records, "recursos", new URLSearchParams(zone), "categoria").matching.map(({ id }) => id);
  assert.deepEqual(listing(""), [1, 2]);
  assert.deepEqual(listing("zona=2"), [1]);
  assert.deepEqual(listing("zona=sin-zona"), [2]);
});

test("el año de inversión admite 2027–2100 y conserva solo el histórico original", () => {
  for (const resource of [true, false]) {
    const options = { resource, subareas: [{ id: base.subareaId }], form: { elements: [] }, reason: "Editar" };
    const check = (anio, original) => validateRecordDraft(
      { ...base, anio, presupuesto: 1, monto_asignado: 1 }, { ...options, original },
    ).anio;
    for (const year of [2026, 2101]) assert.ok(check(year));
    for (const year of [2027, 2028, 2100]) assert.equal(check(String(year)), undefined);
    assert.equal(check("2025", { anio: 2025 }), undefined);
    assert.ok(check("2026", { anio: 2025 }));
  }
});

test("fechas financieras de altas, históricos y modificaciones", () => {
  for (const [kind, field] of [["recursos", "fechaAsignacion"], ["proyectos", "fechaPresupuestaria"]]) {
    const draft = { ...base, anio: 2028, presupuesto: 100, monto_asignado: 100, [field]: "2028-02-29" };
    const options = { resource: kind === "recursos", subareas: [{ id: base.subareaId }], form: { elements: [] }, reason: "Cambio" };
    const check = (value, original) => validateRecordDraft({ ...draft, [field]: value }, { ...options, original })[field];
    assert.equal(check(draft[field]), undefined);
    for (const invalid of ["", "2028-02-30", "2027-12-31", "2029-01-01"]) assert.ok(check(invalid));
    assert.ok(check("", draft));
    assert.equal(investmentFields(kind, draft)[field], draft[field]);
    const historical = { ...draft, anio: 2026, [field]: null };
    assert.deepEqual(validateRecordDraft({ ...historical, [field]: "" }, { ...options, original: historical }), {});
    const proposal = (original, value) => requestFields(kind, original, "modificacion", "Cambio", { ...original, [field]: value }).campos;
    assert.equal(Object.hasOwn(proposal(historical, ""), field), false);
    assert.equal(Object.hasOwn(proposal(draft, draft[field]), field), false);
    assert.equal(proposal(historical, "2026-12-31")[field], "2026-12-31");
    assert.equal(proposal(draft, "2028-03-01")[field], "2028-03-01");
  }
});

test("cada recurso nuevo del proyecto requiere una fecha propia del año seleccionado", () => {
  const draft = { ...base, anio: 2027, presupuesto: 100, fechaPresupuestaria: "2027-03-01",
    financiamiento: { nuevos: [{ fechaAsignacion: "2027-12-31" }, { fechaAsignacion: "2026-12-31" }, { fechaAsignacion: "" }] } };
  const errors = validateRecordDraft(draft, { resource: false, subareas: [{ id: base.subareaId }], form: { elements: [] } });
  assert.deepEqual(Object.keys(errors), ["recurso-fecha-1", "recurso-fecha-2"]);
});
