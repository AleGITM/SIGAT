import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { MemoryRouter } from "react-router-dom";
import { hasPermission, ROLES } from "../src/config/permissions.js";

test("rutas públicas, login, navegación y rutas privadas por perfil", async () => {
  const server = await createServer({
    server: { middlewareMode: true, ws: false },
    appType: "custom",
    plugins: [{
      name: "stub-browser-maps-in-ssr",
      load(id, options) {
        if (options?.ssr && /\/(RegionalMap|ZonaMapa)\.jsx$/.test(id)) {
          return "export default function BrowserMap() { return null; }";
        }
      },
    }],
  });
  try {
    const { default: App } = await server.ssrLoadModule("/src/App.jsx");
    const { default: Zonas } = await server.ssrLoadModule("/src/pages/Zonas.jsx");
    const { AuthContext } = await server.ssrLoadModule("/src/context/authState.js");
    const { PortfolioContext } = await server.ssrLoadModule("/src/context/portfolioState.js");
    const { demoData } = await server.ssrLoadModule("/tests/fixtures/demoData.js");
    const portfolio = { ...demoData, solicitudes: [], portfolioLoading: false, requestsLoading: false };
    function routeTree(path, user, component, loading, data = portfolio) {
      const value = { user, loading, hasPermission: (permission) => hasPermission(user, permission) };
      return React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(AuthContext.Provider, { value }, React.createElement(PortfolioContext.Provider, { value: data }, React.createElement(component))));
    }
    async function render(path, user, component = App, loading = false, data = portfolio) {
      const tree = routeTree(path, user, component, loading, data);
      if (component !== App) return renderToStaticMarkup(tree);
      const { prelude } = await prerender(tree);
      return new Response(prelude).text();
    }
    const { default: RecordDetails } = await server.ssrLoadModule("/src/components/registros/RecordDetails.jsx");
    for (const [kind, label] of [["recursos", "Fecha de asignación"], ["proyectos", "Fecha presupuestaria"]]) {
      const historical = await render("/recursos", null, () => React.createElement(RecordDetails, {
        kind, item: portfolio[kind][0], areas: portfolio.areas, zonas: portfolio.zonas,
      }));
      assert.ok(historical.includes(`<dt>${label}</dt><dd>Sin fecha registrada</dd>`));
    }
    const lector = { role: ROLES.CONSULTOR, name: "Cuenta de prueba", comunaId: "06301", comunaNombre: "San Fernando" };
    const pendingPage = renderToStaticMarkup(routeTree("/", lector, App, false));
    assert.match(pendingPage, /<p[^>]*role="status">Cargando página…<\/p>/);
    assert.ok(pendingPage.includes('aria-label="Navegación principal"'));
    assert.ok(!pendingPage.includes("Inversión por área"));
    for (const path of ["/", "/dashboard", "/mapa", "/recursos", "/zonas", "/reportes", "/gestion/solicitudes"]) {
      const html = await render(path, null);
      assert.ok(!html.includes('aria-label="Navegación principal"'));
      assert.ok(!/<h1/.test(html));
    }
    for (const [path, title] of [["/acerca-de", "Acerca de SIGAT"], ["/nosotros", "El equipo detrás de SIGAT"], ["/contacto", "Escríbenos"]]) {
      const html = await render(path, null);
      assert.ok(new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
      assert.ok(html.includes("Iniciar sesión"));
      assert.ok(!html.includes('aria-label="Navegación principal"'));
      for (const enlace of ["/acerca-de", "/nosotros", "/contacto"]) assert.ok(html.includes(`href="${enlace}"`));
    }
    for (const role of [ROLES.ADMIN, ROLES.FUNCIONARIO, ROLES.CONSULTOR]) {
      const user = { role, name: "Cuenta de prueba", comunaId: "06301", comunaNombre: "San Fernando" };
      for (const [path, title] of [["/", "Bienvenido a SIGAT"], ["/dashboard", "Dashboard"], ["/mapa", "Mapa territorial"], ["/recursos", "Recursos y proyectos"], ["/zonas", "Zonas Territoriales"]]) {
        const html = await render(path, user);
        assert.ok(new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
        assert.ok(html.includes("Cerrar sesión"));
        assert.ok(html.includes('href="/mapa"'));
        assert.ok(!html.includes('href="/areas-inversion"'));
        assert.ok(!html.includes('href="/zonas-preview.html"'));
      }
      for (const [path, title, allowed] of [
        ["/reportes", "Reportes", true],
        ["/gestion/recursos", "Gestión de recursos", [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)],
        ["/gestion/proyectos", "Gestión de proyectos", [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)],
        ["/gestion/solicitudes", "Solicitudes", Boolean(role)],
        ["/gestion/historial", "Historial de cambios", [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)],
        ["/gestion/zonas", "Catálogo de distritos", role === ROLES.ADMIN],
        ["/gestion/categorias", "Áreas y subáreas", role === ROLES.ADMIN],
        ["/gestion/usuarios", "Usuarios y permisos", role === ROLES.ADMIN],
      ]) {
        const html = await render(path, user);
        if (allowed) assert.ok(new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
        else if (role) assert.ok(html.includes("Acceso denegado"));
        else assert.ok(!new RegExp(`<h1[^>]*>${title}</h1>`).test(html));
      }
      const zonas = await render("/zonas-preview.html", user, Zonas);
      assert.ok(zonas.includes("INE · Censo 2024"));
      assert.ok(zonas.includes("Cargando distritos censales"));
      const menu = await render("/", user);
      assert.ok(menu.indexOf(">Inicio</span>") >= 0 && menu.indexOf(">Inicio</span>") < menu.indexOf(">Dashboard</span>"));
      assert.ok(menu.includes('href="/dashboard"'));
      assert.ok(menu.includes("Bienvenido a SIGAT"));
      assert.ok(menu.includes("Herramienta de gestión y análisis territorial de la Región de O’Higgins."));
      assert.ok(menu.includes("Consulta, visualiza y analiza recursos y proyectos de inversión municipal."));
      assert.ok(!menu.includes('aria-label="Accesos directos"'));
      assert.doesNotMatch(menu, /home-numbers|home-about|Créditos fotográficos|Inversión pública en la región|Cobertura territorial/);
      assert.ok(menu.includes('aria-label="Autoría y licencias de las fotografías"'));
      assert.ok(!menu.includes("home-pause"));
      assert.ok(menu.includes('src="/inicio/sewell.webp"'));
      assert.equal(menu.includes('href="/gestion/usuarios"'), role === ROLES.ADMIN);
      assert.ok(!menu.includes('href="/gestion/recursos"'));
      assert.equal(menu.includes("Registro y gestión"), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      assert.equal(menu.includes('href="/gestion/proyectos"'), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      for (const path of ["zonas", "categorias"]) assert.equal(menu.includes(`href="/gestion/${path}"`), role === ROLES.ADMIN);
      assert.equal(menu.includes('href="/reportes"'), true);
      assert.equal(menu.includes('href="/gestion/solicitudes"'), Boolean(role));
      assert.equal(menu.includes("/gestion/historial"), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      assert.equal(menu.includes("Notificaciones no leídas: 0"), [ROLES.FUNCIONARIO, ROLES.CONSULTOR].includes(role));
      assert.equal(menu.includes("Solicitudes pendientes: 0"), role === ROLES.ADMIN);
      const recursos = await render("/recursos?buscar=plaza&zona=1&categoria=2", user);
      assert.ok(recursos.includes("Mejoramiento de plaza"));
      assert.ok(!recursos.includes("Equipamiento comunitario"));
      assert.ok(!recursos.includes("Cargando recursos"));
      assert.ok(!recursos.includes("Sección en desarrollo"));
      assert.ok(menu.includes('class="page-content"'));
      assert.ok(!menu.includes('class="page-transition"'));
      assert.ok(menu.includes('aria-label="Consulta"'));
      assert.equal(menu.includes('aria-label="Gestión municipal"'), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      assert.equal(menu.includes('aria-label="Administración"'), role === ROLES.ADMIN);
      const consultation = menu.match(/<section[^>]+aria-label="Consulta"[^>]*>(.*?)<\/section>/)?.[1];
      const managementMenu = menu.match(/<section[^>]+aria-label="Gestión municipal"[^>]*>(.*?)<\/section>/)?.[1];
      assert.equal(Boolean(consultation?.includes('href="/gestion/solicitudes"')), role === ROLES.CONSULTOR);
      assert.equal(Boolean(managementMenu?.includes('href="/gestion/solicitudes"')), [ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role));
      assert.ok((await render("/dashboard", user)).includes('selected="">2027</option>'));
      assert.ok((await render("/dashboard?anio=2026", user)).includes("Inversión por área"));
      assert.ok((await render("/dashboard?anio=todos", user)).includes("Inversión por área"));
      const projects = await render("/recursos?vista=proyectos&buscar=sedes", user);
      assert.ok(projects.includes("Red de sedes comunitarias"));
      assert.ok(!projects.includes("Entornos peatonales"));
      if (role) {
        assert.ok((await render("/reportes", user)).includes('selected="">2027</option>'));
        const reports = await render("/reportes?comuna=06301&area=1&anio=2026&comparar=2025", user);
        const historical = await render("/reportes?anio=2026&periodicidad=mensual&mes=2", user);
        assert.ok(historical.includes("sin fecha financiera"));
        assert.ok(historical.includes("No hay inversiones para Febrero de 2026"));
        assert.ok(!historical.includes("Detalle anual"));
        assert.ok(reports.includes("Evolución anual"));
        assert.ok(reports.includes("Detalle anual"));
        assert.equal((reports.match(/class="report-chart-panel"/g) ?? []).length, 2);
        assert.ok(reports.includes("PDF</button>"));
        assert.ok(reports.includes("CSV</button>"));
        assert.ok(!reports.includes("Exportación PDF y CSV no disponible"));
        assert.ok(!reports.includes("Sección preparada"));
      }
      if ([ROLES.ADMIN, ROLES.FUNCIONARIO].includes(role)) {
        const management = await render("/gestion/recursos", user);
        assert.ok(management.includes("/gestion/solicitudes"));
        assert.ok(management.includes('aria-label="Solicitar modificación de Mejoramiento de plaza"'));
        assert.equal(management.includes('aria-label="Solicitar modificación de Conectividad de barrio"'), role === ROLES.ADMIN);
        assert.equal(management.includes('aria-label="Solicitar cancelación de Conectividad de barrio"'), role === ROLES.ADMIN);
        const projectManagement = await render("/gestion/proyectos", user);
        assert.ok(projectManagement.includes("Registrar proyecto"));
        assert.ok(projectManagement.includes('aria-label="Solicitar modificación de Red de sedes comunitarias"'));
        assert.equal(projectManagement.includes('aria-label="Solicitar modificación de Entornos peatonales"'), role === ROLES.ADMIN);
        assert.ok(!projectManagement.includes("Solicitudes de cancelación"));
      }
    }
    const login = await render("/login?next=%2Freportes", null);
    for (const texto of ["Correo electrónico", "Contraseña", "Solicitar cuenta", "Iniciar sesión"]) assert.ok(login.includes(texto));
    assert.ok(!login.includes("<select"));
    assert.equal((login.match(/class="login-logo"/g) ?? []).length, 1);
    assert.ok(!login.includes("Continuar como invitado"));
    for (const enlace of ["/acerca-de", "/nosotros", "/contacto"]) assert.ok(login.includes(`href="${enlace}"`));
    const checkingSession = await render("/reportes", null, App, true);
    assert.ok(checkingSession.includes("Comprobando sesión"));
    assert.ok(!checkingSession.includes("<h1>Reportes</h1>"));
    assert.ok(!checkingSession.includes('href="/gestion/usuarios"'));
    assert.ok((await render("/zonas?anio=2017", lector)).includes("Archivo INE · Censo 2017"));
    const district = await render("/zonas?distrito=630107", null, Zonas);
    assert.ok(district.includes("Cargando distritos censales"));
    const { default: FichaDistrito } = await server.ssrLoadModule("/src/components/zonas/FichaDistrito.jsx");
    const ficha = await prerender(React.createElement(FichaDistrito, {
      distrito: { anioCensal: 2024, numero: "01", codigo: "620101", nombre: "Prueba", comuna: "Pichilemu",
        provincia: "Cardenal Caro", tipo: "MIXTO", comunaId: "06201", poblacion: null, viviendas: null,
        area: 3, fuenteNombre: "https://censo2024.ine.gob.cl/resultados/" },
    }));
    const fichaHtml = await new Response(ficha.prelude).text();
    assert.ok(fichaHtml.includes("Ficha territorial"));
    assert.equal((fichaHtml.match(/Sin dato disponible/g) ?? []).length, 2);
    assert.ok(!district.includes("Recursos asociados · Demostración"));
    assert.ok(!district.includes("$0"));
    const districtWithRecords = await render("/zonas?distrito=630101", null, Zonas);
    assert.ok(!districtWithRecords.includes("Recursos asociados · Demostración"));
    assert.ok(!Object.hasOwn((await server.ssrLoadModule("/src/data/districts.js")).districts[0], "recursos"));
    const region = await render("/mapa", lector);
    assert.ok(region.includes('href="/zonas"'));
    assert.ok(region.includes("Cargando municipalidades"));
    assert.ok(!region.includes("Municipalidad de San Fernando"));
    const municipal = await render("/mapa?municipio=06301&pestana=contacto", lector);
    assert.ok(municipal.includes("Cargando ficha municipal"));
    assert.ok(!municipal.includes("Carampangue"));
    const { municipalities } = await server.ssrLoadModule("/src/data/territory.js");
    const { default: MunicipalityCard } = await server.ssrLoadModule("/src/components/territory/MunicipalityCard.jsx");
    const emptyData = { ...demoData, recursos: [], proyectos: [] };
    const emptyMunicipality = municipalities.find((item) => !item.fotografia);
    const renderCard = (municipality, params, data = emptyData) => render("/mapa", null, () => React.createElement(MunicipalityCard, { municipality, data, params: new URLSearchParams(params), setFilter: () => {}, onClearFilters: () => {}, onLocateBuilding: () => {}, onLocateRecord: () => {} }));
    const selected = municipalities.find((item) => item.id === "06301");
    const records = await renderCard(selected, "pestana=registros&area=2&anio=2026&estado=Activo", demoData);
    assert.ok(records.includes("Mejoramiento de plaza"));
    assert.ok(!records.includes("Registros de demostración."));
    assert.ok((await renderCard(selected, "pestana=resumen", demoData)).includes("Registros asociados"));
    assert.ok(!records.includes("Equipamiento comunitario"));
    assert.ok((await renderCard(selected, "pestana=contacto")).includes("Carampangue"));
    for (const municipality of municipalities) {
      const card = await renderCard(municipality, "pestana=resumen");
      assert.ok(card.includes(`COMUNA ${municipality.id}`));
      assert.ok(card.includes("Analizar comuna en Dashboard"));
    }
    const emptyCard = await renderCard(emptyMunicipality, "pestana=registros");
    for (const fragment of ["municipality-photo", "Fotografía no disponible", "municipality-record-filters", "municipality-record-list", "municipality-summary", "0 recursos", "0 proyectos", "$0", "Sin datos"]) assert.ok(!emptyCard.includes(fragment), fragment);
    assert.equal((emptyCard.match(/role="tab"/g) ?? []).length, 2);
    assert.ok(emptyCard.includes(`comuna=${emptyMunicipality.id}`));
    const contact = await renderCard(emptyMunicipality, "pestana=contacto");
    assert.ok(contact.includes("mailto:"));
    assert.ok(contact.includes(emptyMunicipality.direccion.valor));
    assert.ok(!contact.includes(">Fuente</a>"));
    const missing = { ...emptyMunicipality, edificio: null, direccion: null, telefono: null, correo: null, sitioWeb: null };
    const missingContacts = await renderCard(missing, "pestana=contacto");
    assert.equal((missingContacts.match(/No disponible/g) ?? []).length, 4);
    const { default: TerritorialSources } = await server.ssrLoadModule("/src/components/territory/TerritorialSources.jsx");
    const nullableSources = renderToStaticMarkup(React.createElement(TerritorialSources, { municipality: missing }));
    assert.ok(nullableSources.includes(missing.municipalidad));
    const rancagua = municipalities.find((item) => item.id === "06101");
    const photoWithoutDate = await renderCard({ ...rancagua, fotografia: { ...rancagua.fotografia, date: null } }, "pestana=resumen");
    assert.ok(photoWithoutDate.includes('src="/territory/photos/rancagua.jpg"'));
    const photoCard = await renderCard(municipalities.find((item) => item.id === "06101"), "pestana=resumen");
    assert.ok(photoCard.includes('class="municipality-photo"'));
    assert.ok(photoCard.includes("CC BY-SA 4.0"));
    assert.equal((region.match(/<summary>Fuentes y actualización<\/summary>/g) ?? []).length, 1);
    const analysisMode = await render("/mapa?modo=analizar", lector);
    assert.ok(analysisMode.includes('aria-label="Análisis de zonas temporales"'));
    assert.ok(!analysisMode.includes('class="municipality-summary"'));
    for (const path of ["/dashboard?comuna=06102", "/dashboard?analisis=zona-999"]) {
      const emptyDashboard = await render(path, lector);
      assert.ok(!emptyDashboard.includes('class="dash-summary"'));
      assert.ok(!emptyDashboard.includes("<canvas"));
      assert.ok(!emptyDashboard.includes('class="dash-panel"'));
    }
    const emptyPortfolio = { ...portfolio, recursos: [], proyectos: [] };
    for (const [path, message] of [["/dashboard", "Todavía no hay recursos ni proyectos registrados."],
      ["/recursos", "Todavía no hay recursos registrados."], ["/recursos?vista=proyectos", "Todavía no hay proyectos registrados."]]) {
      assert.ok((await render(path, lector, App, false, emptyPortfolio)).includes(message));
      const failed = await render(path, lector, App, false, { ...emptyPortfolio, portfolioError: "API no disponible" });
      assert.ok(failed.includes("API no disponible"));
      assert.ok(!failed.includes(message));
    }
    assert.ok((await render("/dashboard?comuna=06102", lector)).includes("No hay coincidencias"));
    const reportsWithoutMatches = await render("/reportes?comuna=06102", { role: ROLES.CONSULTOR });
    assert.ok(reportsWithoutMatches.includes("No hay coincidencias"));
    assert.ok(reportsWithoutMatches.includes("Trimestral"));
    for (const fragment of ["$0", "<canvas", "report-indicators", "Detalle anual"]) assert.ok(!reportsWithoutMatches.includes(fragment), fragment);
    const managementWithoutMatches = await render("/gestion/recursos?buscar=sin-coincidencias", { role: ROLES.ADMIN });
    assert.ok(managementWithoutMatches.includes("No hay coincidencias"));
    assert.ok(managementWithoutMatches.includes("/gestion/solicitudes"));
    const queryWithoutMatches = await render("/recursos?buscar=sin-coincidencias", lector);
    assert.ok(queryWithoutMatches.includes("Limpiar filtros"));
    assert.ok(!queryWithoutMatches.includes("$0"));
    const municipalWithoutMatches = await renderCard(selected, "pestana=registros&anio=1900", demoData);
    assert.ok(municipalWithoutMatches.includes("No hay registros que coincidan"));
    assert.ok(municipalWithoutMatches.includes("Limpiar filtros"));
    const recordFixture = structuredClone(demoData);
    recordFixture.recursos[0].ubicacion = { type: "Point", coordinates: municipalities.find((item) => item.id === "06301").edificio.coordinates, verificada: true, fuente: "https://example.org/test-fixture" };
    const fixtureHtml = await render("/mapa", null, () => React.createElement(MunicipalityCard, { municipality: municipalities.find((item) => item.id === "06301"), data: recordFixture, params: new URLSearchParams("pestana=registros"), setFilter: () => {}, onClearFilters: () => {}, onLocateBuilding: () => {}, onLocateRecord: () => {} }));
    assert.ok(fixtureHtml.includes("Ver en mapa"));
    for (const id of ["06106", "06115", "06305"]) {
      const pending = await renderCard(municipalities.find((item) => item.id === id), "pestana=resumen");
      assert.ok(pending.includes("Ubicación del edificio pendiente de verificación"));
      assert.ok(pending.includes("Analizar comuna en Dashboard"));
    }
    const areas = await render("/gestion/categorias", { role: ROLES.ADMIN });
    for (const name of ["Salud", "Educación", "Seguridad pública", "Áreas verdes y espacios públicos", "Deportes y recreación", "Infraestructura y obras públicas", "Desarrollo social", "Medioambiente y servicios municipales"]) assert.ok(areas.includes(name));
    assert.ok(!areas.includes("Crear área"));
    assert.ok(!areas.includes("Color identificador"));
    assert.ok(!areas.includes('type="color"'));
    assert.ok((await render("/no-existe", lector)).includes("Página no encontrada"));
  } finally { await server.close(); }
});
