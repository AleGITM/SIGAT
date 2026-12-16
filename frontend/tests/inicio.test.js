import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import photos from "../src/data/inicio.json" with { type: "json" };

test("Inicio muestra una comuna distinta por foto, de las tres provincias, con archivos locales y créditos", async () => {
  assert.ok(photos.length >= 18 && photos[0].src === "/inicio/sewell.webp");
  assert.equal(new Set(photos.map(({ src }) => src)).size, photos.length);
  assert.equal(new Set(photos.map(({ place }) => place)).size, photos.length);
  for (const name of ["Cachapoal", "Colchagua", "Cardenal Caro"]) {
    assert.ok(photos.some(({ province }) => province === name));
  }
  for (const photo of photos) {
    assert.match(photo.src, /^\/inicio\/[a-z-]+\.webp$/);
    const bytes = await readFile(new URL("../public" + photo.src, import.meta.url));
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    assert.ok(photo.author && photo.alt && photo.license);
    assert.equal(new URL(photo.source).hostname, "commons.wikimedia.org");
    assert.equal(new URL(photo.licenseUrl).hostname, "creativecommons.org");
  }
});
