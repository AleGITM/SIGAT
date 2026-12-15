import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import photos from "../src/data/inicio.json" with { type: "json" };

test("Inicio alterna las tres provincias, incluso al reiniciar, con archivos locales y créditos", async () => {
  assert.ok(photos.length >= 18 && photos.some(({ place }) => place === "Sewell"));
  assert.equal(new Set(photos.map(({ src }) => src)).size, photos.length);
  for (const name of ["Cachapoal", "Colchagua", "Cardenal Caro"]) {
    assert.equal(photos.filter(({ province }) => province === name).length, photos.length / 3);
  }
  for (const [index, photo] of photos.entries()) {
    assert.notEqual(photo.province, photos.at(index - 1).province);
    assert.match(photo.src, /^\/inicio\/[a-z-]+\.webp$/);
    const bytes = await readFile(new URL("../public" + photo.src, import.meta.url));
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    assert.ok(photo.author && photo.alt && photo.license);
    assert.equal(new URL(photo.source).hostname, "commons.wikimedia.org");
    assert.equal(new URL(photo.licenseUrl).hostname, "creativecommons.org");
  }
});
