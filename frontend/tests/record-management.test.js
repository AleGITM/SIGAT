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

test("formulario permite fechas opcionales y detecta montos y calendarios inválidos", () => {
  const options = { resource: false, subareas: [{ id: base.subareaId }], form: { elements: [] } };
  const draft = { ...base, presupuesto: "0", fechaInicio: "2028-02-29", fechaTermino: "" };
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
