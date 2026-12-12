import test from "node:test";
import assert from "node:assert/strict";
import { communeOptions, districtOptions, matchingTerritories, municipalityOptions } from "../src/services/territorialOptions.js";

test("la búsqueda territorial combina nombre, alias y CUT sin distinguir tildes ni mayúsculas", () => {
  assert.equal(communeOptions.length, 33);
  assert.deepEqual(matchingTerritories(communeOptions, "  MallOA  061 "), [communeOptions.find(({ value }) => value === "06109")]);
  const city = municipalityOptions([{ id: "06204", nombre: "Marchigüe", municipalidad: "Municipalidad de Marchihue", aliases: ["Marchihue"] }]);
  assert.equal(matchingTerritories(city, "MARCHIHUE")[0].value, "06204");
  assert.deepEqual(matchingTerritories(city, "inexistente"), []);
  assert.equal(matchingTerritories(city, " "), city);
});

test("los distritos siguen distinguiéndose por código y conservan el formato de consulta", () => {
  const options = districtOptions([
    { codigo: "630101", nombre: "Estación", numero: 1 },
    { codigo: "630102", nombre: "Estación", numero: 2 },
  ]);
  assert.equal(matchingTerritories(options, "ESTACION").length, 2);
  assert.equal(matchingTerritories(options, "0630102")[0].value, "630102");
});
