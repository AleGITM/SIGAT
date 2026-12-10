import test from "node:test";
import assert from "node:assert/strict";
import { eligibleFundingResources, fundingCoverage, projectFundingRows } from "../src/services/projectFunding.js";

test("el financiamiento exacto excluye asignaciones generales y canceladas", () => {
  const project = { id: 1, comunaId: "06301", categoria_id: 2, anio: 2026, presupuesto: 9007199254740991 };
  const fields = { comunaId: project.comunaId, categoria_id: project.categoria_id, anio: project.anio };
  const recursos = [
    { ...fields, id: 1, estado: "Activo", monto_asignado: 9007199254740991 },
    { ...fields, id: 2, estado: "Activo", monto_asignado: 1 },
    { ...fields, id: 3, estado: "Cancelado", monto_asignado: 10 },
    { ...fields, id: 4, estado: "Activo", monto_asignado: 1000 },
    { ...fields, id: 5, anio: 2025, estado: "Activo", monto_asignado: 1000 },
  ];
  const vinculosFinanciamiento = [1, 2, 3].map((recursoId) => ({ proyectoId: 1, recursoId }));
  const [result] = projectFundingRows([project], { recursos, vinculosFinanciamiento });
  assert.deepEqual(result.asociados.map(({ id }) => id), [1, 2, 3]);
  assert.equal(result.asignado, 9007199254740992n);
  assert.equal(result.pendiente, 0n);
  assert.deepEqual(eligibleFundingResources(project, { recursos, vinculosFinanciamiento }).map(({ id }) => id), [4]);
  assert.equal(fundingCoverage({ presupuesto: 0, asignado: 5 }), "No aplica");
  assert.equal(fundingCoverage({ presupuesto: 6, asignado: 1 }), "16,7 %");
  assert.equal(fundingCoverage({ presupuesto: 2, asignado: 3 }), "150 %");
});
