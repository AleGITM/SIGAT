import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { hasPermission, ROLES } from "../src/config/permissions.js";

test("rutas públicas, login, navegación y rutas privadas por perfil", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { default: App } = await server.ssrLoadModule("/src/App.jsx");
    const { default: Zonas } = await server.ssrLoadModule("/src/pages/Zonas.jsx");
    const { AuthContext } = await server.ssrLoadModule("/src/context/authState.js");
    function render(path, user, component = App) {
      const value = { user, loading: false, hasPermission: (permission) => hasPermission(user, permission) };
      return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(AuthContext.Provider, { value }, React.createElement(component))));
    }
    for (const role of [null, ROLES.ADMIN, ROLES.FUNCIONARIO, ROLES.CONSULTOR]) {
      const user = role ? { role, name: "Cuenta de prueba", comunaId: "06301", comunaNombre: "San Fernando" } : null;
      for (const [path, title] of [["/", "Dashboard"], ["/mapa", "Mapa territorial"], ["/recursos", "Recursos"], ["/zonas", "Zonas"]]) {
        const html = render(path, user);
        assert.ok(new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
        assert.ok(html.includes(user ? "Cerrar sesión" : "Acceso público"));
        assert.ok(html.includes('href="/zonas-preview.html"'));
      }
      for (const [path, title, allowed] of [
        ["/reportes", "Reportes e indicadores", Boolean(role)],
        ["/gestion/recursos", "Gestión de recursos", [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)],
        ["/gestion/proyectos", "Gestión de proyectos", [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)],
        ["/gestion/zonas", "Gestión de zonas", role === ROLES.ADMIN],
        ["/gestion/categorias", "Gestión de categorías", role === ROLES.ADMIN],
        ["/gestion/usuarios", "Gestión de usuarios", role === ROLES.ADMIN],
      ]) {
        const html = render(path, user);
        if (allowed) assert.ok(new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
        else if (role) assert.ok(html.includes("Acceso denegado"));
        else assert.ok(!new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
      }
      const zonas = render("/zonas-preview.html", user, Zonas);
      assert.equal((zonas.match(/class="zt-card"/g) ?? []).length, 13);
      const menu = render("/", user);
      assert.equal(menu.includes('href="/gestion/usuarios"'), role === ROLES.ADMIN);
      assert.equal(menu.includes('href="/gestion/recursos"'), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      assert.equal(menu.includes('href="/reportes"'), Boolean(role));
    }
    const login = render("/login?next=%2Freportes", null);
    for (const texto of ["Correo electrónico", "Contraseña", "Continuar como invitado", "Credenciales ficticias"]) assert.ok(login.includes(texto));
    assert.ok(!login.includes("<select"));
    assert.ok(render("/no-existe", null).includes("Página no encontrada"));
  } finally { await server.close(); }
});
