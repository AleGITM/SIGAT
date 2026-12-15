import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

test("el build inicial difiere los módulos de páginas, cartografía y gráficos", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const { output } = await build({ root, logLevel: "error", build: { write: false } });
  const chunks = new Map(output.filter((item) => item.type === "chunk").map((item) => [item.fileName, item]));
  const modules = (chunk) => Object.keys(chunk.modules).map((id) => id.replaceAll("\\", "/"));

  for (const chunk of chunks.values()) {
    for (const [id, info] of Object.entries(chunk.modules)) {
      if (/(localAccounts\.mjs|LocalDevelopmentAccounts\.jsx)$/.test(id)) assert.equal(info.renderedLength, 0);
    }
    assert.ok(!/SIGAT_LOCAL_ACCOUNTS_FILE|X-SIGAT-Local-Login|__sigat\/cuentas-locales/i.test(chunk.code),
      "el build de producción debe excluir el acceso rápido de desarrollo");
  }

  function staticModules(entry) {
    const visited = new Set();
    const result = [];
    function visit(chunk) {
      if (!chunk || visited.has(chunk.fileName)) return;
      visited.add(chunk.fileName);
      result.push(...modules(chunk));
      chunk.imports.forEach((name) => visit(chunks.get(name)));
    }
    visit(entry);
    return result;
  }

  const entries = [...chunks.values()].filter((chunk) => chunk.isEntry);
  assert.equal(entries.length, 2, "la entrada principal y el enlace anterior a zonas");
  const pages = [
    "Inicio", "Dashboard", "MapaTerritorial", "Recursos", "Zonas", "Reportes",
    "gestion/GestionRecursos", "gestion/GestionProyectos", "gestion/CatalogoDistritos",
    "gestion/Areas", "gestion/Usuarios",
  ];
  for (const page of pages) {
    assert.ok([...chunks.values()].some((chunk) =>
      chunk.isDynamicEntry && modules(chunk).some((id) => id.endsWith(`/src/pages/${page}.jsx`))),
    `Falta la entrada diferida de ${page}`);
  }

  for (const entry of entries) {
    const initial = staticModules(entry);
    assert.ok(initial.some((id) => id.endsWith("/src/pages/Login.jsx")));
    assert.ok(!initial.some((id) => pages.some((page) => id.endsWith(`/src/pages/${page}.jsx`))));
    assert.ok(!initial.some((id) => /\/node_modules\/(chart\.js|leaflet|@geoman-io)\//.test(id)));
  }
});
