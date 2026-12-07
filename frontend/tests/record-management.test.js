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
