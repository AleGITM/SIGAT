import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { before } from "node:test";
import { setTimeout as pause } from "node:timers/promises";

import { records, startBrowserEnvironment } from "./environment.mjs";

let environment;
let origin;
let chromeBin;
before(async (t) => {
  const defaultChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  chromeBin = process.env.CHROME_BIN ?? (process.platform === "darwin" ? defaultChrome : "google-chrome");
  if (chromeBin.includes("/")) await access(chromeBin);
  environment = await entorno(t);
  origin = environment.origin;
}, { timeout: 180_000 });
const catalog = "/api/municipalidades";
const detail = (cut) => `${catalog}/${cut}`;

async function waitFor(check, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await pause(100);
  }
  assert.fail(description);
}

async function openChrome(t) {
  const profile = await mkdtemp(join(tmpdir(), "sigat-chrome-"));
  const chrome = spawn(chromeBin, [
    "--headless", "--no-first-run", "--disable-background-networking",
    "--no-proxy-server", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  const exited = once(chrome, "exit");
  // Anota errores de arranque y evita un rechazo sin consumidor durante las esperas.
  let startError;
  exited.catch((error) => { startError = error; });
  let socket;
  t.after(async () => {
    socket?.close();
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
    await exited.catch(() => {});
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  const port = await waitFor(async () => {
    if (startError) throw startError;
    assert.equal(chrome.exitCode, null, "Chrome terminó antes de abrir el puerto de control");
    return readFile(join(profile, "DevToolsActivePort"), "utf8")
      .then((value) => value.split("\n")[0], (error) => {
        if (error.code !== "ENOENT") throw error;
      });
  }, "Chrome no abrió el puerto de control");

  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find(({ type }) => type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const pending = new Map();
  const paused = new Map();
  const canceled = new Set();
  const exceptions = [];
  let sequence = 0;
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
    if (method === "Runtime.exceptionThrown") exceptions.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Fetch.requestPaused") paused.set(new URL(params.request.url).pathname, params);
    if (method === "Network.loadingFailed" && params.canceled) canceled.add(params.requestId);
    if (id) {
      const handler = pending.get(id);
      pending.delete(id);
      if (error) handler?.reject(new Error(error.message));
      else handler?.resolve(result);
    }
  };
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression, awaitPromise = false) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
    assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
    return result.value;
  }
  async function intercept(...paths) {
    paused.clear();
    await send("Fetch.enable", { patterns: paths.map((path) => ({ urlPattern: new URL(path, origin).href })) });
  }
  async function interceptResponse(path) {
    paused.clear();
    await send("Fetch.enable", { patterns: [{ urlPattern: new URL(path, origin).href, requestStage: "Response" }] });
  }
  async function take(path) {
    const request = await waitFor(() => paused.get(path), `No se interceptó ${path}`);
    paused.delete(path);
    return request;
  }
  async function fail(path) {
    const { requestId } = await take(path);
    await send("Fetch.fulfillRequest", {
      requestId, responseCode: 503, responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify({ status: "ERROR", code: "DATABASE_UNAVAILABLE" })).toString("base64"),
    });
    await send("Fetch.disable");
  }
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.setBlockedURLs", { urls: ["*tile.openstreetmap.org/*"] });

  const browser = {
    send, evaluate, intercept, interceptResponse, take, fail, canceled, exceptions,
    open: (cut) => send("Page.navigate", { url: new URL(`/mapa?municipio=${cut}`, origin).href }),
    waitForText: (text) => waitFor(
      () => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`),
      `No apareció el texto: ${text}`,
    ),
    select: (cut) => chooseTerritory({ evaluate }, ".municipality-picker .territorial-select", cut),
  };
  await enableDrawing(browser, environment);
  return browser;
}

test("el catálogo se puede reintentar desde una ficha operativa", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.intercept(catalog);
  await browser.open("06101");
  await browser.fail(catalog);
  await browser.waitForText("COMUNA 06101");
  await browser.waitForText("No se pudo cargar el catálogo municipal");
  assert.ok(await browser.evaluate('document.querySelector(".municipality-picker [role=combobox]").disabled'));
  await browser.evaluate('document.querySelector(".municipality-picker [role=alert] button").click()');
  await waitFor(() => browser.evaluate(`document.querySelector(".municipality-picker input[name=municipio]")?.value === "06101"
    && document.querySelectorAll(".municipality-picker [role=option]").length === 33
    && !document.querySelector(".municipality-picker [role=combobox]").disabled`), "El selector no se recuperó");
  assert.ok(await browser.evaluate('document.body.innerText.includes("COMUNA 06101")'));
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("municipio")'), "06101");
});

test("A → B → A descarta el error anterior y cancela la consulta de B", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  const a = "06101";
  const b = "06106";
  await browser.intercept(detail(a));
  await browser.open(a);
  await browser.fail(detail(a));
  await browser.waitForText("No se pudo cargar la ficha municipal");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".municipality-picker [role=option]").length === 33'), "No se cargó el catálogo");

  await browser.intercept(detail(a), detail(b));
  await browser.select(b);
  const abandoned = await browser.take(detail(b));
  await browser.waitForText("Cargando ficha municipal");
  await browser.select(a);
  const active = await browser.take(detail(a));
  await browser.waitForText("Cargando ficha municipal");
  assert.ok(!await browser.evaluate('document.body.innerText.includes("No se pudo cargar la ficha municipal")'));
  await waitFor(() => browser.canceled.has(abandoned.networkId), "El navegador no canceló la petición de B");

  await browser.send("Fetch.continueRequest", { requestId: active.requestId });
  await browser.send("Fetch.disable");
  await browser.waitForText("COMUNA 06101");
  assert.ok(!await browser.evaluate('document.body.innerText.includes("COMUNA 06106")'));
});

async function mapPosition(browser) {
  return browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    const markers = ["Municipalidad de Rancagua", "Municipalidad de San Fernando"].map(
      (name) => map?.querySelector('.municipal-marker[title="' + name + '"]')
    );
    if (markers.some((marker) => !marker)) return null;
    const { x, y } = map.getBoundingClientRect();
    return markers.flatMap((marker) => {
      const position = marker.getBoundingClientRect();
      return [Math.round(position.x - x), Math.round(position.y - y)];
    });
  })()`);
}

async function changeMapPosition(browser) {
  const initial = await waitFor(() => mapPosition(browser), "No se cargaron los marcadores");
  await browser.evaluate('document.querySelector(".leaflet-control-zoom-in").click()');
  const zoomed = await waitFor(async () => {
    const position = await mapPosition(browser);
    return position && position[2] - position[0] !== initial[2] - initial[0] && position;
  }, "El zoom no cambió");
  const { x, y } = await browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    map.scrollIntoView({ block: "center" });
    const bounds = map.getBoundingClientRect();
    return { x: Math.round(bounds.left + bounds.width / 2), y: Math.round(bounds.top + bounds.height / 2) };
  })()`);
  await browser.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", x, y, clickCount: 1 });
  for (const distance of [15, 30, 45, 60]) {
    await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", buttons: 1, x: x + distance, y });
  }
  await browser.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", x: x + 60, y, clickCount: 1 });
  return waitFor(async () => {
    const position = await mapPosition(browser);
    const settled = await browser.evaluate('!document.querySelector(".leaflet-pan-anim")');
    return settled && position && position[0] !== zoomed[0] && position;
  }, "El mapa no se desplazó");
}

async function assertMapPosition(browser, expected) {
  await waitFor(async () => {
    const position = await mapPosition(browser);
    return position?.every((value, index) => Math.abs(value - expected[index]) <= 2);
  }, "No se restauraron el centro y el zoom anteriores");
}

test("Atrás y Adelante conservan el encuadre ajustado después de elegir comuna", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await browser.send("Page.navigate", { url: new URL("/mapa", origin).href });
  await browser.waitForText("33 de 33 comunas");
  await browser.select("06101");
  await browser.waitForText("COMUNA 06101");
  const position = await changeMapPosition(browser);
  await browser.evaluate("history.back()");
  await browser.waitForText("33 de 33 comunas");
  await browser.evaluate("history.forward()");
  await browser.waitForText("COMUNA 06101");
  await assertMapPosition(browser, position);
});

test("Inicio avanza con un intervalo, precarga sus vecinas y conserva la foto durante la espera", { timeout: 35000 }, async (t) => {
  const browser = await openChrome(t);
  const read = browser.evaluate;
  const photo = () => read('document.querySelector(".home-current img")?.getAttribute("src")');
  const next = () => read('document.querySelector(".home-next").click()');
  const pending = "/inicio/punta-de-lobos.webp";
  await browser.intercept(pending);
  await navigate(browser, "/");
  await browser.waitForText("Bienvenido a SIGAT");
  const { requestId } = await browser.take(pending);
  assert.equal(await read('document.querySelectorAll(".home-panorama button").length'), 2);
  assert.equal(await read('document.querySelectorAll(".home-slide img").length'), 3);
  const height = await read('document.querySelector(".home-panorama").offsetHeight');
  await next();
  await pause(900);
  assert.equal(await photo(), "/inicio/sewell.webp");
  assert.equal(await read('document.querySelector(".home-incoming") === null'), true);
  await browser.send("Fetch.continueRequest", { requestId });
  await browser.send("Fetch.disable");
  await waitFor(async () => await photo() === pending, "No se completó el fundido");
  await read('document.querySelector(".home-previous").click()');
  await pause(120);
  await read('document.querySelector(".home-previous").click()');
  await waitFor(async () => await photo() === "/inicio/san-fernando.webp", "No se conservó el destino circular");
  assert.equal(await read('document.querySelector(".home-panorama").offsetHeight'), height);
  await pause(3000);
  assert.equal(await photo(), "/inicio/san-fernando.webp", "No debe avanzar antes del intervalo");
  assert.ok(await read('document.querySelector(".home-panorama").getAnimations({ subtree: true }).length > 0'));
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await read('document.querySelector(".home-next").focus()');
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight" });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight" });
  await waitFor(async () => await photo() === "/inicio/sewell.webp", "No se pudo avanzar con movimiento reducido");
  assert.ok(await read('document.documentElement.scrollWidth <= innerWidth'));
  assert.equal(await read('document.querySelector(".home-panorama").getAnimations({ subtree: true }).length'), 0);
  await read('document.querySelector(".home-photo-info").focus()');
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(() => read('Boolean(document.querySelector("dialog[open] .home-credits"))'), "Faltan las atribuciones");
  assert.equal(await read('document.querySelectorAll(".home-credits li").length'), 20);
  assert.equal(await read('document.querySelectorAll(".home-credits li a").length'), 40);
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(() => read('document.activeElement.matches(".home-photo-info")'), "No se recuperó el foco");
  assert.equal(await photo(), "/inicio/sewell.webp");
  assert.deepEqual(browser.exceptions, []);
});

test("Volver al mapa desde el Dashboard abierto por el menú restaura la ficha y el encuadre", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const path = "/mapa?municipio=06101&pestana=contacto";
  await browser.send("Page.navigate", { url: new URL(path, origin).href });
  await browser.waitForText("COMUNA 06101");
  const position = await changeMapPosition(browser);
  await browser.evaluate('document.querySelector(".site-nav a[href=\'/dashboard\']").click()');
  await browser.waitForText("Volver al mapa");
  await browser.evaluate('Array.from(document.links).find((link) => link.textContent === "Volver al mapa").click()');
  await browser.waitForText("Mapa territorial");
  assert.equal(await browser.evaluate("location.pathname + location.search"), path);
  await assertMapPosition(browser, position);
});

test("el funcionario solo edita su comuna desde el detalle y su borrador se protege al salir", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  const path = "/gestion/recursos";
  await browser.send("Network.clearBrowserCookies");
  await browser.send("Page.navigate", { url: new URL(path, origin).href });
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-email"))'), "El formulario de inicio de sesión no apareció");
  await browser.evaluate(`(() => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const [selector, value] of Object.entries({
      "#login-email": "funcionario@fixtures.invalid",
      "#login-password": ${JSON.stringify(environment.password)},
    })) {
      const input = document.querySelector(selector);
      setValue.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  })()`);
  await browser.evaluate('document.querySelector("button.login-submit").click()');
  await browser.waitForText("Gestión de recursos");
  await browser.waitForText(records.outside);
  await browser.waitForText(records.local);

  await browser.evaluate('document.querySelector(\'[aria-label="Detalle de Conectividad de barrio"]\').click()');
  await browser.waitForText("Detalle del registro");
  assert.ok(!await browser.evaluate('document.querySelector("dialog").innerText.includes("Solicitar modificación")'));
  await browser.evaluate('Array.from(document.querySelectorAll("dialog button")).find((button) => button.textContent === "Cerrar detalle").click()');

  await browser.evaluate('document.querySelector(\'[aria-label="Detalle de Mejoramiento de plaza"]\').click()');
  await browser.waitForText("Solicitar modificación");
  await browser.evaluate('Array.from(document.querySelectorAll("dialog button")).find((button) => button.textContent === "Solicitar modificación").click()');
  await browser.waitForText("Solicitar modificación de recurso");
  assert.ok(await browser.evaluate('document.querySelector("dialog .territorial-select [role=combobox]").disabled'));
  const nameInput = "document.querySelector('dialog input[maxlength]')";
  const originalName = await browser.evaluate(`${nameInput}.value`);
  const changeName = async (text) => {
    await browser.evaluate(`${nameInput}.focus(); ${nameInput}.select();`);
    await browser.send("Input.insertText", { text });
    assert.equal(await browser.evaluate(`${nameInput}.value`), text);
  };
  const closeForm = () => browser.evaluate('Array.from(document.querySelectorAll("dialog button")).find((button) => button.textContent === "Volver").click()');
  await changeName("Borrador de prueba");
  await closeForm();
  await browser.waitForText("¿Descartar los cambios sin guardar?");
  await browser.evaluate('Array.from(document.querySelectorAll("dialog button")).find((button) => button.textContent === "Seguir editando").click()');
  assert.equal(await browser.evaluate(`${nameInput}.value`), "Borrador de prueba");
  await changeName(originalName);
  await closeForm();
  await waitFor(() => browser.evaluate('!document.querySelector("dialog[open]")'), "El formulario intacto no se cerró");
});

const rutasPublicas = /^\/(?:login|acerca-de|nosotros|contacto)(?:[/?#]|$)/;
const sitios = new Map();
const conSesion = new WeakSet();
async function entorno(t, options) {
  const site = await startBrowserEnvironment(t, options);
  sitios.set(site.origin, site);
  return site;
}
async function navigate(browser, path, site = origin) {
  if (path.startsWith("/login") && !conSesion.has(browser)) {
    conSesion.add(browser);
    await browser.send("Network.clearBrowserCookies");
  } else if (!conSesion.has(browser) && !rutasPublicas.test(path)) {
    conSesion.add(browser);
    await enableDrawing(browser, sitios.get(site));
  }
  return browser.send("Page.navigate", { url: new URL(path, site).href });
}
const clickText = (browser, selector, text) => browser.evaluate(
  `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find((item) => item.textContent.trim() === ${JSON.stringify(text)}).click()`,
);
const setField = (browser, selector, text) => browser.evaluate(`(() => {
  const field = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(text)});
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
})()`);
async function chooseTerritory(browser, selector, code) {
  const input = `${selector} [role="combobox"]`;
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector(${JSON.stringify(input)})?.matches(":enabled"))`),
    `El selector territorial ${selector} no está disponible`);
  await browser.evaluate(`document.querySelector(${JSON.stringify(input)}).click()`);
  await setField(browser, input, code);
  await waitFor(() => browser.evaluate(`(() => {
    const options = document.querySelectorAll(${JSON.stringify(`${selector} [role="option"]`)});
    const option = [...options].find((item) => item.querySelector("small")?.textContent === ${JSON.stringify(code)});
    if (!option || !option.checkVisibility()) return false;
    option.click();
    return true;
  })()`), `No se encontró el código territorial ${code}`);
}
async function logIn(browser, account, next, site = environment) {
  conSesion.add(browser);
  await browser.send("Network.clearBrowserCookies");
  await navigate(browser, `/login?next=${encodeURIComponent(next)}`, site.origin);
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-email"))'), "El formulario de inicio de sesión no apareció");
  await setField(browser, "#login-email", `${account}@fixtures.invalid`);
  await setField(browser, "#login-password", site.password);
  await clickText(browser, "button.login-submit", "Iniciar sesión");
}

test("solicitar cuenta espera el resultado del inicio de sesión", { timeout: 45_000 }, async (t) => {
  for (const valid of [true, false]) {
    const browser = await openChrome(t);
    await navigate(browser, "/login?next=%2Freportes");
    await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-email"))'), "El formulario de inicio de sesión no apareció");
    await browser.interceptResponse("/api/auth/login");
    await setField(browser, "#login-email", "consultor@fixtures.invalid");
    await setField(browser, "#login-password", valid ? environment.password : `${environment.password}-incorrecta`);
    await clickText(browser, "button.login-submit", "Iniciar sesión");
    const { requestId, responseStatusCode } = await browser.take("/api/auth/login");

    assert.equal(responseStatusCode, valid ? 200 : 401);
    assert.equal(await browser.evaluate('document.querySelector(".login-guest").disabled'), true);
    assert.equal(await browser.evaluate('document.body.innerText.includes("Continuar como invitado")'), false);
    assert.equal(await browser.evaluate("location.pathname"), "/login");

    await browser.send("Fetch.continueResponse", { requestId });
    await browser.send("Fetch.disable");
    if (valid) {
      await browser.waitForText("Cerrar sesión");
      assert.equal(await browser.evaluate("location.pathname"), "/reportes");
    } else {
      await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-error"))'), "No apareció el rechazo de autenticación");
      assert.equal(await browser.evaluate('document.querySelector(".login-guest").disabled'), false);
      await navigate(browser, "/reportes");
      await waitFor(() => browser.evaluate('location.pathname === "/login" && Boolean(document.querySelector("#login-email"))'), "Sin sesión debe pedirse el inicio de sesión");
      assert.equal(await browser.evaluate('Boolean(document.querySelector(".site-nav"))'), false);
    }
  }
});

test("las solicitudes, el historial y la lectura se conservan entre sesiones del navegador", { timeout: 60_000 }, async (t) => {
  const staff = await openChrome(t);
  const admin = await openChrome(t);
  const resource = records.workflow;
  const revised = "Flujo de solicitudes aprobado";
  const submitLabel = "Enviar solicitud";

  await logIn(staff, "funcionario", "/gestion/recursos");
  await staff.waitForText(resource);
  await staff.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Solicitar modificación de ${resource}"]`)}).click()`);
  await staff.waitForText("Solicitar modificación de recurso");
  await setField(staff, "dialog textarea[maxlength='4000']", "Corregir el nombre del recurso.");
  await clickText(staff, "dialog button", submitLabel);
  await staff.waitForText("La solicitud no contiene cambios efectivos");
  assert.equal(await staff.evaluate('document.querySelector("dialog textarea[maxlength=\'4000\']").value'), "Corregir el nombre del recurso.");
  await setField(staff, 'dialog [name="fechaAsignacion"]', "");
  await clickText(staff, "dialog button", submitLabel);
  await staff.waitForText("No puedes eliminar una fecha financiera registrada.");
  await setField(staff, 'dialog [name="fechaAsignacion"]', "2027-02-15");
  await setField(staff, "dialog input[maxlength='160']", revised);
  await clickText(staff, "dialog button", submitLabel);
  await staff.waitForText("Solicitud enviada a revisión administrativa.");
  await navigate(staff, "/gestion/solicitudes");
  await staff.waitForText(resource);
  assert.deepEqual(await staff.evaluate(`Array.from(document.querySelectorAll(".ws-filters details label"))
    .map((label) => label.firstChild.textContent)`), ["Área", "Subárea", "Tipo", "Desde", "Hasta"]);
  const requestId = await staff.evaluate(`Array.from(document.querySelectorAll("tr"))
    .find((row) => row.querySelector("strong")?.textContent === ${JSON.stringify(resource)})
    .querySelector('button[id^="open-request-"]').id.split("-").at(-1)`);
  await logIn(admin, "admin", `/gestion/solicitudes?detalle=${requestId}`);
  await admin.waitForText(`Solicitud #${requestId}`);
  await admin.waitForText(revised);
  await admin.waitForText("Fecha de asignación");
  await waitFor(() => admin.evaluate('Array.from(document.querySelectorAll("button")).some((button) => button.textContent === "Aprobar" && !button.disabled)'), "La aprobación no quedó disponible");
  await clickText(admin, "button", "Aprobar");
  await admin.waitForText("Motivo de la resolución");
  await setField(admin, "dialog textarea", "Verificación del flujo.");
  await clickText(admin, "dialog button", "Confirmar aprobación");
  await admin.waitForText("Solicitud aprobada y cambio aplicado.");

  await navigate(staff, "/gestion/recursos");
  await staff.waitForText(revised);
  await waitFor(() => staff.evaluate('Boolean(document.querySelector(\'[aria-label="Notificaciones no leídas: 1"]\'))'), "El contador no se actualizó");
  await navigate(staff, `/gestion/solicitudes?detalle=${requestId}`);
  await staff.waitForText("Verificación del flujo.");
  await staff.waitForText("Fecha de resolución");
  await waitFor(() => staff.evaluate('Boolean(document.querySelector(\'[aria-label="Notificaciones no leídas: 0"]\'))'), "La lectura no se actualizó");
  await navigate(staff, `/gestion/historial?area=2&subarea=espacios-plazas&detalle=${requestId}`);
  await staff.waitForText("Valor aplicado");
  await staff.waitForText("Plazas y parques");
  assert.equal(await staff.evaluate('document.querySelector(".ws-filters select[name=subarea]").value'), "espacios-plazas");
  await staff.waitForText(revised);
  assert.ok(await staff.evaluate('document.querySelector(".ws-filters input[type=date]")?.checkVisibility()'));
  assert.ok(await staff.evaluate('document.querySelector(\'[aria-label="Notificaciones no leídas: 0"]\') !== null'));
});

test("Solicitudes conserva los filtros principales y despliega los avanzados en escritorio y móvil", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "admin", "/gestion/solicitudes");
  await browser.waitForText("Consulta y seguimiento de solicitudes");
  const seeded = await browser.evaluate(`(async () => {
    const { data } = await (await fetch("/api/inversiones")).json();
    const record = data.recursos.find((item) => item.nombre === ${JSON.stringify(records.local)});
    const response = await fetch("/api/solicitudes", {
      method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ kind: "recursos", registroId: record.id, version: record.version,
        tipo: "revision", justificacion: "Comprobación de los filtros de solicitudes." }),
    });
    return response.status;
  })()`, true);
  assert.equal(seeded, 201);
  const advanced = ".ws-filters details";
  const labels = (selector) => browser.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
    .filter((label) => label.querySelector("input, select").checkVisibility())
    .map((label) => label.firstChild.textContent)`);
  const primaryLabels = ["Buscar nombre, usuario o identificador", "Comuna", "Estado", "Prioridad", "Orden"];
  for (const [width, mobile] of [[1280, false], [390, true], [320, true]]) {
    await browser.send("Emulation.setDeviceMetricsOverride", { width, height: 850, deviceScaleFactor: 1, mobile });
    await navigate(browser, "/gestion/solicitudes?tipo=revision");
    await waitFor(() => browser.evaluate(`document.querySelector("${advanced} summary")?.textContent === "Filtros avanzados (1)"`),
      "No se mostró el filtro activo");
    assert.equal(await browser.evaluate(`document.querySelector("${advanced}").open`), false);
    assert.deepEqual(await labels(".ws-filters label"), primaryLabels);
    await clickText(browser, `${advanced} summary`, "Filtros avanzados (1)");
    assert.deepEqual(await labels(`${advanced} label`), ["Área", "Subárea", "Solicitante", "Rol del solicitante", "Tipo", "Desde", "Hasta"]);
    const clipped = await browser.evaluate(`Array.from(document.querySelectorAll(".ws-filters select")).flatMap((select) => {
      const style = getComputedStyle(select);
      const context = document.createElement("canvas").getContext("2d");
      context.font = style.font;
      const longest = Math.max(...Array.from(select.options, (option) => context.measureText(option.text).width));
      const needed = longest + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 14;
      return needed > select.clientWidth ? [{ label: select.closest("label").firstChild.textContent,
        available: select.clientWidth, needed: Math.ceil(needed) }] : [];
    })`);
    assert.deepEqual(clipped, [], `Selectores con texto cortado a ${width}px`);
    assert.ok(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth'));
  }
  assert.ok(await browser.evaluate('document.querySelector(".ws-filters select[name=subarea]").disabled'));
  await setField(browser, `${advanced} select[name=area]`, "2");
  await waitFor(() => browser.evaluate('new URLSearchParams(location.search).get("area") === "2"'), "El filtro de área no se aplicó");
  const subarea = `${advanced} select:has(option[value="espacios-plazas"])`;
  await waitFor(() => browser.evaluate(`document.querySelector(${JSON.stringify(subarea)})?.options.length === 7`),
    "Faltan las seis subáreas del área seleccionada");
  await setField(browser, subarea, "espacios-plazas");
  await waitFor(() => browser.evaluate(`new URLSearchParams(location.search).get("subarea") === "espacios-plazas"
    && document.querySelector("${advanced} summary")?.textContent === "Filtros avanzados (3)"`),
    "El filtro de subárea no se aplicó");
  await setField(browser, `${advanced} input[type=date]`, "2020-01-01");
  await waitFor(() => browser.evaluate('new URLSearchParams(location.search).get("desde") === "2020-01-01"'), "El filtro de fecha no se aplicó");
  await browser.waitForText(records.local);
  await waitFor(() => browser.evaluate(`document.querySelector("${advanced} summary")?.textContent === "Filtros avanzados (4)"`),
    "No se actualizaron los filtros avanzados");
  await clickText(browser, `${advanced} summary`, "Filtros avanzados (4)");
  assert.deepEqual(await labels(".ws-filters label"), primaryLabels);
  assert.ok(await browser.evaluate('location.search.includes("tipo=revision") && location.search.includes("desde=2020-01-01")'));
  await clickText(browser, ".ws-filters button", "Limpiar filtros");
  await waitFor(() => browser.evaluate("!location.search"), "Limpiar filtros no retiró los filtros avanzados");
});

test("el formulario registra un proyecto con fechas y la consulta conserva sus filtros", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  const name = "Proyecto de prueba con fechas";
  await logIn(browser, "funcionario", "/gestion/proyectos");
  await browser.waitForText("Gestión de proyectos");
  await waitFor(() => browser.evaluate('Array.from(document.querySelectorAll("button")).some((button) => button.textContent === "Registrar proyecto" && !button.disabled)'), "El alta no quedó disponible");
  await clickText(browser, "button", "Registrar proyecto");
  await setField(browser, 'dialog [name="nombre"]', name);
  await setField(browser, 'dialog [name="descripcion"]', "Calendario peatonal de verificación");
  await setField(browser, 'dialog [name="categoria_id"]', "2");
  await setField(browser, 'dialog [name="subareaId"]', "espacios-plazas");
  const selectedArea = await browser.evaluate(`(() => {
    const selector = document.querySelector('dialog select[name="categoria_id"]');
    const icon = selector.previousElementSibling;
    return [icon.querySelector("svg").classList.contains("lucide-trees"),
      icon.style.getPropertyValue("--area-color"), document.querySelector("dialog details").open];
  })()`);
  assert.deepEqual(selectedArea, [true, "#3B9965", false]);
  await clickText(browser, "dialog summary", "Acerca del área seleccionada");
  await browser.waitForText("Comprende la construcción, recuperación y mantenimiento");
  assert.equal(await browser.evaluate(`document.querySelector('dialog [name="nombre"]').value`), name);
  assert.equal(await browser.evaluate(`document.querySelector('dialog [name="subareaId"]').value`), "espacios-plazas");
  await clickText(browser, "dialog summary", "Acerca del área seleccionada");
  await setField(browser, 'dialog [name="anio"]', "2027");
  await setField(browser, 'dialog [name="presupuesto"]', "-1");
  await setField(browser, 'dialog [name="fechaInicio"]', "2026-08-01");
  await setField(browser, 'dialog [name="fechaTermino"]', "2026-07-01");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Ingresa un monto entero");
  await browser.waitForText("Debe ser igual o posterior a la fecha de inicio.");
  assert.equal(await browser.evaluate('document.querySelector(\'dialog [name="nombre"]\').value'), name);
  await browser.waitForText("Ingresa la fecha presupuestaria.");
  await setField(browser, 'dialog [name="fechaPresupuestaria"]', "2027-03-01");
  await setField(browser, 'dialog [name="presupuesto"]', "250000");
  await setField(browser, 'dialog [name="fechaTermino"]', "2026-09-01");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Confirma el alta");
  await clickText(browser, "dialog button", "Confirmar alta");
  await browser.waitForText("Registro guardado.");
  await navigate(browser, "/recursos?vista=proyectos&buscar=peatonal&categoria=2&subarea=espacios-plazas&orden=fecha");
  await browser.waitForText(name);
  await browser.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Ver detalle de ${name}"]`)}).click()`);
  await browser.waitForText("Fecha presupuestaria");
  await browser.waitForText("Fecha de término");
  assert.ok(await browser.evaluate('document.querySelector("dialog").innerText.includes("01-09-26") || document.querySelector("dialog").innerText.includes("01-09-2026") || /1[-/]0?9[-/](?:20)?26/.test(document.querySelector("dialog").innerText)'));
  await clickText(browser, "dialog button", "Cerrar detalle");
  await clickText(browser, "button", "Quitar subárea");
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).has("subarea")'), false);
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("buscar")'), "peatonal");
  await navigate(browser, "/?indicador=presupuesto&anio=2027");
  await browser.waitForText("$250.000");
});

test("un alta guardada se distingue de una recarga fallida y reintenta solo la lectura", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  const name = "Alta con actualización interrumpida";
  await logIn(browser, "funcionario", "/gestion/recursos");
  await browser.waitForText(records.local);
  await clickText(browser, "button", "Registrar recurso");
  for (const [field, value] of Object.entries({
    nombre: name, categoria_id: "2", subareaId: "espacios-plazas", zona_id: "1", monto_asignado: "250", fechaAsignacion: "2027-03-31",
  })) await setField(browser, `dialog [name="${field}"]`, value);
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Confirma el alta");
  await browser.intercept("/api/inversiones?geometria=false");
  await clickText(browser, "dialog button", "Confirmar alta");
  await browser.fail("/api/inversiones");
  await browser.waitForText("Registro guardado.");
  await browser.waitForText("El listado todavía no está actualizado.");
  assert.equal(await browser.evaluate('Boolean(document.querySelector("dialog[open]"))'), false);
  await clickText(browser, "button", "Reintentar actualización");
  await browser.waitForText(name);
  assert.equal(await browser.evaluate(`[...document.querySelectorAll("tbody strong")].filter((item) => item.textContent === ${JSON.stringify(name)}).length`), 1);
  assert.equal(await browser.evaluate('document.body.innerText.includes("El listado todavía no está actualizado.")'), false);
});

test("una sesión revocada en el servidor retira la interfaz privada", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "admin", "/gestion/usuarios");
  await browser.waitForText("Usuarios y permisos");
  const { cookies } = await browser.send("Network.getCookies", { urls: [new URL("/api/auth/session", origin).href] });
  const session = cookies.find((entry) => entry.name === "sigat_session");
  assert.ok(session?.httpOnly);
  const revoked = await fetch(new URL("/api/auth/logout", origin), {
    method: "POST", headers: { Cookie: `${session.name}=${session.value}` },
  });
  assert.equal(revoked.status, 200);
  await browser.evaluate('window.dispatchEvent(new Event("focus"))');
  await browser.waitForText("La sesión terminó.");
  assert.equal(await browser.evaluate('document.body.innerText.includes("Usuarios y permisos")'), false);
});

test("un total fuera del rango entero de JavaScript se muestra igual en consultas e indicadores", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "admin", "/gestion/recursos");
  await browser.waitForText("Gestión de recursos");
  const { cookies } = await browser.send("Network.getCookies", { urls: [new URL("/api/auth/session", origin).href] });
  const session = cookies.find((entry) => entry.name === "sigat_session");
  for (const monto_asignado of [Number.MAX_SAFE_INTEGER, 2]) {
    const response = await fetch(new URL("/api/recursos", origin), {
      method: "POST",
      headers: { Cookie: `${session.name}=${session.value}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({ nombre: "Monto de prueba exacto", comunaId: "06301", categoria_id: 2,
        subareaId: "espacios-plazas", zona_id: 1, anio: 2099, fechaAsignacion: "2099-12-31", prioridad: "Media", monto_asignado }),
    });
    assert.equal(response.status, 201);
  }
  const total = "$9.007.199.254.740.993";
  for (const path of ["/?anio=2099", "/reportes?anio=2099", "/recursos?anio=2099", "/mapa?municipio=06301&anio=2099"]) {
    await navigate(browser, path);
    await browser.waitForText(total);
    if (path.startsWith("/reportes")) {
      await browser.waitForText("Detalle de comparación por área");
      assert.equal(await browser.evaluate(`Boolean(document.querySelector('.report-charts .area-legend'))`), false);
      assert.equal(await browser.evaluate(`Boolean(document.querySelector('[aria-label="Montos por área y período de comparación"] .lucide-trees'))`), true);
    }
  }
});

test("las solicitudes con identidades restringidas conservan la bandeja y la gestión municipal", { timeout: 60_000 }, async (t) => {
  const reader = await openChrome(t);
  const staff = await openChrome(t);
  await logIn(reader, "consultor", "/recursos");
  await reader.waitForText(records.contract);
  const created = await reader.evaluate(`(async () => {
    const portfolio = (await (await fetch("/api/inversiones")).json()).data;
    const record = portfolio.recursos.find(({ nombre }) => nombre === ${JSON.stringify(records.contract)});
    const response = await fetch("/api/solicitudes", {
      method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ kind: "recursos", tipo: "revision", registroId: record.id, version: record.version,
        justificacion: "Antecedentes reservados de la prueba de contrato" })
    });
    if (response.status !== 201) throw new Error(await response.text());
    return (await response.json()).data.id;
  })()`, true);
  await logIn(staff, "funcionario", `/gestion/solicitudes?detalle=${created}`);
  await staff.waitForText("Vista comunal");
  assert.equal(await staff.evaluate('document.body.innerText.includes("Antecedentes reservados de la prueba de contrato")'), false);
  await waitFor(() => staff.evaluate(`Boolean(document.querySelector('[aria-label="Notificaciones no leídas: 0"]'))`), "La bandeja municipal no se mostró");
  await navigate(staff, "/gestion/recursos");
  await staff.waitForText(records.contract);
  await staff.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Detalle de ${records.contract}"]`)}).click()`);
  await staff.waitForText("Solicitar modificación");
  assert.equal(await staff.evaluate('document.querySelector("dialog").innerText.includes("Hay una solicitud pendiente")'), false);
});

test("consultor reporta, funcionario ve un resumen comunal y administración resuelve", { timeout: 70_000 }, async (t) => {
  const reader = await openChrome(t);
  const staff = await openChrome(t);
  const admin = await openChrome(t);
  await logIn(reader, "consultor", "/recursos");
  await reader.waitForText(records.local);
  assert.equal(await reader.evaluate('Boolean(document.querySelector(\'a[href="/gestion/usuarios"]\'))'), false);
  await reader.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Ver detalle de ${records.local}"]`)}).click()`);
  await reader.waitForText("Reportar inconsistencia");
  await clickText(reader, "dialog a", "Reportar inconsistencia");
  await reader.waitForText("Descripción de la inconsistencia");
  await setField(reader, 'dialog textarea[name="inconsistencia"]', "Antecedente reservado del consultor.");
  await setField(reader, 'dialog textarea:not([name])', "Sugerencia de corrección de prueba.");
  await clickText(reader, "dialog button", "Enviar revisión");
  await reader.waitForText("Revisión enviada a administración.");
  const id = await waitFor(() => reader.evaluate('new URLSearchParams(location.search).get("detalle")'), "El detalle de revisión no se abrió");
  assert.ok(id);

  await logIn(staff, "funcionario", `/gestion/solicitudes?detalle=${id}`);
  await staff.waitForText("Vista comunal");
  assert.equal(await staff.evaluate('document.body.innerText.includes("Antecedente reservado")'), false);
  assert.equal(await staff.evaluate('document.body.innerText.includes("Confirmar aprobación")'), false);
  await navigate(staff, "/gestion/usuarios");
  await staff.waitForText("Acceso denegado");

  await logIn(admin, "admin", `/gestion/solicitudes?detalle=${id}`);
  await admin.waitForText("Antecedente reservado del consultor.");
  await clickText(admin, ".ws-advanced-filters summary", "Filtros avanzados");
  await admin.waitForText("Rol del solicitante");
  await clickText(admin, "button", "Aprobar");
  await setField(admin, "dialog textarea", "Revisión confirmada con los antecedentes de prueba.");
  await clickText(admin, "dialog button", "Confirmar aprobación");
  await admin.waitForText("Revisión aceptada.");
  await admin.waitForText("Preparar modificación vinculada");
  await clickText(admin, "a", "Preparar modificación vinculada");
  await admin.waitForText("La modificación se vinculará");
  await clickText(admin, "dialog button", "Solicitar modificación");
  await setField(admin, 'dialog input[name="nombre"]', "Plaza corregida a partir de una revisión");
  await setField(admin, 'dialog textarea[name="justificacion"]', "Corrección vinculada de prueba.");
  await clickText(admin, "dialog button", "Enviar solicitud");
  await admin.waitForText("Solicitud enviada a revisión administrativa.");
  await waitFor(() => admin.evaluate('!document.querySelector("dialog[open]")'), "El formulario vinculado no se cerró");

  await navigate(reader, `/gestion/solicitudes?detalle=${id}`);
  await reader.waitForText("Revisión confirmada con los antecedentes de prueba.");
  await waitFor(() => reader.evaluate('Boolean(document.querySelector(\'[aria-label="Notificaciones no leídas: 0"]\'))'), "La lectura de la revisión no se actualizó");
  assert.equal(await reader.evaluate('document.body.innerText.includes("Ver cambio aplicado")'), false);
  await navigate(reader, "/gestion/usuarios");
  await reader.waitForText("Acceso denegado");
});

async function loseRequestResponse(browser, submitLabel) {
  await browser.interceptResponse("/api/solicitudes");
  await clickText(browser, "dialog button", submitLabel);
  let response = await browser.take("/api/solicitudes");
  while (response.request.method !== "POST") {
    await browser.send("Fetch.continueResponse", { requestId: response.requestId });
    response = await browser.take("/api/solicitudes");
  }
  assert.equal(response.responseStatusCode, 201);
  const saved = await browser.send("Fetch.getResponseBody", { requestId: response.requestId });
  const payload = JSON.parse(saved.base64Encoded ? Buffer.from(saved.body, "base64").toString() : saved.body);
  await browser.send("Fetch.failRequest", { requestId: response.requestId, errorReason: "ConnectionReset" });
  await browser.send("Fetch.disable");
  return payload.data.id;
}

test("la revisión recupera su identificador después de perder la respuesta de PostgreSQL", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "consultor", "/recursos");
  await browser.waitForText(records.outside);
  await browser.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Ver detalle de ${records.outside}"]`)}).click()`);
  await clickText(browser, "dialog a", "Reportar inconsistencia");
  await browser.waitForText("Descripción de la inconsistencia");
  const reason = "Envío de prueba con respuesta perdida.";
  await setField(browser, "dialog textarea[name=inconsistencia]", reason);
  const id = await loseRequestResponse(browser, "Enviar revisión");
  await browser.waitForText("Todavía no se pudo confirmar si la solicitud se guardó.");
  assert.deepEqual(await browser.evaluate('(() => { const field = document.querySelector("dialog textarea"); return [field.value, field.disabled]; })()'), [reason, true]);
  await clickText(browser, "dialog button", "Recuperar confirmación");
  await browser.waitForText(`Solicitud #${id}`);
  const copies = await browser.evaluate(`(async () => (await (await fetch("/api/solicitudes")).json()).data.filter(
    (row) => row.justificacion === ${JSON.stringify(reason)}).map((row) => row.id))()`, true);
  assert.deepEqual(copies, [id]);
});

test("modificación y cancelación recuperan su folio sin repetir la escritura", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "funcionario", "/gestion/recursos");
  await browser.waitForText(records.contract);
  await browser.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Solicitar modificación de ${records.contract}"]`)}).click()`);
  await browser.waitForText("Solicitar modificación de recurso");
  await setField(browser, 'dialog input[name="nombre"]', "Propuesta municipal recuperada");
  const reasons = ["Confirmación de modificación recuperada.", "Confirmación de cancelación recuperada."];
  await setField(browser, 'dialog textarea[name="justificacion"]', reasons[0]);
  const modification = await loseRequestResponse(browser, "Enviar solicitud");
  await browser.waitForText("Todavía no se pudo confirmar si la solicitud se guardó.");
  await clickText(browser, "dialog button", "Recuperar confirmación");
  await browser.waitForText(`Folio #${modification}.`);

  await browser.evaluate(`Array.from(document.querySelectorAll('button[aria-label^="Detalle de"]')).find(
    (button) => button.getAttribute("aria-label") === "Detalle de Flujo de solicitudes aprobado"
      || button.getAttribute("aria-label") === ${JSON.stringify(`Detalle de ${records.workflow}`)}).click()`);
  await clickText(browser, "dialog button", "Solicitar cancelación");
  await browser.waitForText("Justificación de la cancelación");
  await setField(browser, 'dialog textarea[name="justificacion"]', reasons[1]);
  const cancellation = await loseRequestResponse(browser, "Enviar solicitud");
  await browser.waitForText("Todavía no se pudo confirmar si la solicitud se guardó.");
  await clickText(browser, "dialog button", "Recuperar confirmación");
  await browser.waitForText(`Folio #${cancellation}.`);
  const copies = await browser.evaluate(`(async () => (await (await fetch("/api/solicitudes")).json()).data.filter(
    (row) => ${JSON.stringify(reasons)}.includes(row.justificacion)).map((row) => row.id))()`, true);
  assert.deepEqual(copies.sort(), [modification, cancellation].sort());
});

test("la sesión conserva el acceso ante un corte breve y oculta las vistas privadas al vencer", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  const network = (offline) => browser.send("Network.emulateNetworkConditions", { offline, latency: 0,
    downloadThroughput: offline ? 0 : -1, uploadThroughput: offline ? 0 : -1 });
  await logIn(browser, "admin", "/gestion/usuarios");
  await browser.waitForText("Usuarios y permisos");
  await browser.waitForText("funcionario@fixtures.invalid");
  const { cookies } = await browser.send("Network.getCookies", { urls: [new URL("/api/auth/session", origin).href] });
  const session = cookies.find(({ name }) => name === "sigat_session");
  const token = await environment.shortenSession(session.value, 6);
  await browser.send("Network.setCookie", { name: session.name, value: token, url: origin.href, path: "/api", httpOnly: true, sameSite: "Strict" });
  await browser.evaluate('performance.clearResourceTimings();window.dispatchEvent(new Event("focus"))');
  await waitFor(() => browser.evaluate(`performance.getEntriesByType("resource").some(
    (entry) => new URL(entry.name).pathname === "/api/auth/session" && entry.responseStatus === 200)`), "Chrome no verificó la vigencia de prueba");
  await network(true);
  await browser.evaluate('window.dispatchEvent(new Event("offline"))');
  await browser.waitForText("No se pudo comprobar la sesión.");
  assert.ok(await browser.evaluate('document.body.innerText.includes("funcionario@fixtures.invalid")'));
  await network(false);
  await browser.evaluate('window.dispatchEvent(new Event("online"))');
  await waitFor(() => browser.evaluate('!document.body.innerText.includes("No se pudo comprobar la sesión.")'), "La conexión recuperada no revalidó la sesión");
  await network(true);
  await browser.waitForText("La vigencia de la sesión terminó.");
  assert.equal(await browser.evaluate('document.body.innerText.includes("funcionario@fixtures.invalid")'), false);
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".request-inbox-trigger"))'), false);
  await network(false);
  await browser.evaluate('window.dispatchEvent(new Event("online"))');
  await browser.waitForText("La sesión terminó.");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-email"))'), "El formulario de inicio de sesión no apareció");
});

test("recupera una sesión existente si falla su primera verificación", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "admin", "/gestion/usuarios");
  await browser.waitForText("funcionario@fixtures.invalid");
  await browser.intercept("/api/auth/session");
  await navigate(browser, "/gestion/usuarios");
  await browser.fail("/api/auth/session");
  await browser.waitForText("No se pudo comprobar la sesión.");
  assert.equal(await browser.evaluate('location.pathname'), "/gestion/usuarios");
  assert.equal(await browser.evaluate('document.body.innerText.includes("funcionario@fixtures.invalid")'), false);
  await browser.evaluate('window.dispatchEvent(new Event("online"))');
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".request-inbox-trigger"))'),
    "La aplicación no revalidó la cookie vigente al reconectar");
  await browser.waitForText("funcionario@fixtures.invalid");
});

test("foco y campana comparten la lectura sin conservar datos al cambiar de cuenta", { timeout: 60_000 }, async (t) => {
  const browser = await openChrome(t);
  await logIn(browser, "admin", "/gestion/solicitudes");
  await browser.waitForText("Consulta y seguimiento de solicitudes");
  const adminOnly = "Antecedente reservado de prueba de caché";
  const seeded = await browser.evaluate(`(async () => {
    const portfolio = (await (await fetch("/api/inversiones")).json()).data;
    const resource = portfolio.recursos.find((row) => row.nombre === ${JSON.stringify(records.workflow)}
      || row.nombre === "Flujo de solicitudes aprobado");
    const sent = await fetch("/api/solicitudes", { method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ kind: "recursos", registroId: resource.id, version: resource.version, tipo: "revision", justificacion: ${JSON.stringify(adminOnly)} })
    });
    return { status: sent.status, data: (await sent.json()).data };
  })()`, true);
  assert.equal(seeded.status, 201);
  await pause(5100);
  await browser.evaluate('performance.clearResourceTimings()');
  await browser.intercept("/api/solicitudes");
  await browser.evaluate('window.dispatchEvent(new Event("focus"))');
  const request = await browser.take("/api/solicitudes");
  await browser.evaluate('document.querySelector(".request-inbox-trigger").click()');
  await browser.waitForText("Bandeja de solicitudes");
  await browser.send("Fetch.continueRequest", { requestId: request.requestId });
  await browser.send("Fetch.disable");
  const requestCount = () => browser.evaluate(`performance.getEntriesByType("resource").filter(
    (entry) => new URL(entry.name).pathname === "/api/solicitudes").length`);
  await waitFor(async () => await requestCount() === 1, "No llegó la lectura de solicitudes del foco");
  await browser.evaluate('document.querySelector(".request-inbox-trigger").click();document.querySelector(".request-inbox-trigger").click()');
  await pause(300);
  assert.equal(await requestCount(), 1);
  await clickText(browser, "button", "Cerrar sesión");
  await waitFor(() => browser.evaluate(`!document.querySelector(".request-inbox-trigger")
    && (document.body.innerText.includes("Acceso público") || Boolean(document.querySelector("#login-email")))`),
  "El cierre no retiró el contenido autenticado");
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".request-inbox-trigger"))'), false);
  await logIn(browser, "consultor", "/gestion/solicitudes");
  await browser.waitForText("Consulta y seguimiento de solicitudes");
  await waitFor(() => browser.evaluate('document.querySelector("tbody")?.rows.length || document.body.innerText.includes("No hay solicitudes disponibles.")'), "No cargó la bandeja del consultor");
  const authorized = await browser.evaluate(`(async () => (await (await fetch("/api/solicitudes")).json()).data.map((row) => row.id))()`, true);
  assert.ok(!authorized.includes(seeded.data.id));
  assert.equal(await browser.evaluate(`document.querySelector("#open-request-${seeded.data.id}") !== null`), false);
});

test("el catálogo conserva su identidad en administración y la ruta anterior redirige a la consulta", { timeout: 45000 }, async (t) => {
  const guest = await openChrome(t);
  await navigate(guest, "/areas-inversion");
  await guest.waitForText("Recursos y proyectos");
  assert.equal(await guest.evaluate("location.pathname"), "/recursos");
  assert.equal(await guest.evaluate(`Boolean(document.querySelector('.site-nav [href="/areas-inversion"]'))`), false);

  const admin = await openChrome(t);
  await logIn(admin, "admin", "/gestion/categorias");
  await waitFor(() => admin.evaluate('document.querySelectorAll(".ws-table .area-label").length === 8'),
    "El catálogo administrativo no cargó las ocho áreas");
  const catalogue = await admin.evaluate(`(async () => {
    const { data } = await (await fetch("/api/areas")).json();
    const labels = [...document.querySelectorAll(".ws-table .area-label")];
    return { expected: data.map(({ nombre, color }) => [nombre, color]),
      rendered: labels.map((label) => [label.textContent, label.querySelector(".area-icon").style.getPropertyValue("--area-color")]),
      svg: labels.every((label, index) => {
        const icon = data[index].icono.replace(/[A-Z]/g, (letter, offset) => (offset ? "-" : "") + letter.toLowerCase());
        return label.querySelector('svg.lucide-' + icon + '[focusable="false"]')?.closest('[aria-hidden="true"]');
      }) };
  })()`, true);
  assert.deepEqual(catalogue.rendered, catalogue.expected);
  assert.equal(catalogue.svg, true);
});

test("el panel del mapa intercambia exploración, análisis y mediciones sin perder las coordenadas", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await navigate(browser, "/mapa");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".municipality-picker [role=option]").length === 33'),
    "El catálogo municipal no se cargó");
  const panel = (name) => clickText(browser, ".map-modes button", name);
  await panel("Consultas y mediciones");
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".municipality-picker"))'), false);
  const coordinates = ".geo-form .geo-coordinates";
  await setField(browser, `${coordinates} label:nth-of-type(1) input`, "-34.582");
  await setField(browser, `${coordinates} label:nth-of-type(2) input`, "-70.984");
  await clickText(browser, ".geo-form button", "Consultar coordenadas");
  await browser.waitForText("Abrir ficha de San Fernando");
  const markerCount = () => browser.evaluate(`document.querySelectorAll('.leaflet-overlay-pane path[fill="#714418"]').length`);
  await waitFor(async () => await markerCount() === 1, "No apareció el marcador del punto consultado");
  await panel("Consultas y mediciones");
  assert.equal(await markerCount(), 1);
  assert.equal(await browser.evaluate('document.querySelector(".geo-coordinates input").value'), "-34.582");
  await browser.waitForText("Abrir ficha de San Fernando");
  await panel("Explorar comunas");
  assert.equal(await browser.evaluate('document.querySelector(".geo-tools").hidden'), true);
  await panel("Consultas y mediciones");
  assert.equal(await browser.evaluate('document.querySelector(".geo-coordinates input").value'), "-34.582");
  await setField(browser, ".geo-form select", "distancia");
  for (const [row, [lat, lon]] of [[1, ["-34.582", "-70.984"]], [2, ["-34.576", "-70.984"]]]) {
    await setField(browser, `${coordinates}:nth-of-type(${row}) label:nth-of-type(1) input`, lat);
    await setField(browser, `${coordinates}:nth-of-type(${row}) label:nth-of-type(2) input`, lon);
  }
  await clickText(browser, ".geo-form button", "Medir");
  await browser.waitForText("Distancia geodésica");
  await waitFor(async () => await markerCount() === 2, "No aparecieron los extremos de la distancia medida");
  await panel("Consultas y mediciones");
  assert.equal(await markerCount(), 2);
  assert.equal(await browser.evaluate('document.querySelector(".geo-form select").value'), "distancia");
  await browser.waitForText("Distancia geodésica");
  await panel("Analizar zonas");
  await browser.waitForText("Todavía no hay superficies dibujadas.");
  assert.equal(await browser.evaluate('document.querySelector(".geo-tools").hidden'), true);
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("modo")'), "analizar");
});

test("la leyenda del mapa identifica las áreas de las inversiones con puntos verificados", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  const portfolio = await (await fetch(new URL("/api/inversiones", origin))).json();
  const light = await (await fetch(new URL("/api/inversiones?geometria=false", origin))).json();
  assert.ok(portfolio.data.zonas.some((zone) => zone.geometry));
  assert.deepEqual(light.data, { ...portfolio.data, zonas: portfolio.data.zonas.map(({ geometry, ...zone }) => zone) });
  const verified = portfolio.data.recursos.find((item) => item.nombre === records.local);
  const unverified = portfolio.data.recursos.find((item) => item.nombre === records.outside);
  const point = { type: "Point", coordinates: [-70.984, -34.582], fuente: "https://fixtures.invalid/ubicacion" };
  verified.ubicacion = { ...point, verificada: true };
  unverified.ubicacion = { ...point, verificada: false };
  unverified.categoria_id = 3;
  async function openWithPortfolio(path) {
    await browser.intercept("/api/inversiones?geometria=false");
    await navigate(browser, path);
    const { requestId } = await browser.take("/api/inversiones");
    await browser.send("Fetch.fulfillRequest", {
      requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify(portfolio)).toString("base64"),
    });
    await browser.send("Fetch.disable");
  }
  const categories = () => browser.evaluate('[...document.querySelectorAll(".regional-map-panel .area-legend li")].map(li => li.innerText)');
  await openWithPortfolio("/mapa?modo=analizar");
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector('.regional-leaflet-map path[fill-opacity="0.45"]'))`),
    "Falta el marcador de inversión");
  assert.equal(await browser.evaluate(`(async () => {
    const point = document.querySelector('.regional-leaflet-map path[fill-opacity="0.45"]');
    let changes = 0;
    const observer = new MutationObserver((rows) => { changes += rows.length; });
    observer.observe(point, { attributes: true, attributeFilter: ["fill", "fill-opacity"] });
    document.querySelectorAll(".map-layer-options input")[3].click();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    observer.disconnect();
    return point.isConnected ? changes : -1;
  })()`, true), 0, "Alternar edificios no debe repintar las inversiones");
  await waitFor(async () => (await categories()).length > 0, "La leyenda de los puntos verificados no apareció");
  assert.deepEqual(await categories(), ["Áreas verdes y espacios públicos"]);

  await openWithPortfolio(`/mapa?municipio=06301&tipoRegistro=recursos&registro=${verified.id}`);
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector(".leaflet-tooltip .lucide-trees"))`),
    "El punto enfocado no mostró el icono de su área");
  assert.deepEqual(await categories(), ["Áreas verdes y espacios públicos"]);
});

test("un alta con ubicación identifica la comuna y excluye una ubicación incompatible", { timeout: 60000 }, async (t) => {
  const browser = await openChrome(t);
  const name = "Proyecto con ubicación informada";
  await logIn(browser, "funcionario", "/gestion/proyectos");
  await browser.waitForText("Gestión de proyectos");
  await waitFor(() => browser.evaluate('Array.from(document.querySelectorAll("button")).some((button) => button.textContent === "Registrar proyecto" && !button.disabled)'), "El alta no quedó disponible");
  await clickText(browser, "button", "Registrar proyecto");
  await setField(browser, 'dialog [name="nombre"]', name);
  await setField(browser, 'dialog [name="categoria_id"]', "2");
  await setField(browser, 'dialog [name="subareaId"]', "espacios-plazas");
  await setField(browser, 'dialog [name="fechaPresupuestaria"]', "2027-01-01");
  await setField(browser, 'dialog [name="presupuesto"]', "1000");
  await browser.evaluate('Array.from(document.querySelectorAll("dialog label")).find((label) => label.textContent.includes("Agregar una ubicación")).querySelector("input").click()');
  await clickText(browser, "dialog button", "Elegir en el mapa");
  await browser.waitForText("Usar el centro del mapa");
  await browser.evaluate(`(() => {
    const map = document.querySelector(".ws-point-map");
    const rect = map.getBoundingClientRect();
    map.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2 }));
  })()`);
  assert.ok(await browser.evaluate('document.querySelector(\'dialog [name="latitud"]\').value !== ""'));
  await setField(browser, 'dialog [name="longitud"]', "-70.740");
  await setField(browser, 'dialog [name="latitud"]', "-34.170");
  await browser.waitForText("Rancagua · Provincia de Cachapoal");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Revisa los campos indicados.");
  assert.ok(await browser.evaluate('!document.querySelector("dialog").innerText.includes("Confirma el alta")'));
  await setField(browser, 'dialog [name="longitud"]', "-70.990");
  await setField(browser, 'dialog [name="latitud"]', "-34.586");
  await browser.waitForText("San Fernando · Provincia de Colchagua");
  await browser.waitForText("Ubicación compatible con la comuna declarada.");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Confirma el alta");
  await clickText(browser, "dialog button", "Confirmar alta");
  await browser.waitForText("Registro guardado.");
  const record = await browser.evaluate(`fetch("/api/inversiones").then((r) => r.json())
    .then(({ data }) => data.proyectos.find((item) => item.nombre === ${JSON.stringify(name)}))`, true);
  assert.ok(record);
  assert.equal(record.comunaId, "06301");
  assert.equal(record.ubicacion, null);
});

test("selector en Chrome móvil, consultas consecutivas y cambio de CUT", { timeout: 65000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await logIn(browser, "admin", "/gestion/proyectos");
  await browser.waitForText("Gestión de proyectos");
  await waitFor(() => browser.evaluate('Array.from(document.querySelectorAll("button")).some((b) => b.textContent === "Registrar proyecto" && !b.disabled)'), "El alta no quedó disponible");
  await clickText(browser, "button", "Registrar proyecto");
  const lat = 'dialog [name="latitud"]', lon = 'dialog [name="longitud"]', cut = 'dialog .territorial-select:has(input[name="comunaId"])';
  await chooseTerritory(browser, cut, "06301");
  await browser.evaluate('Array.from(document.querySelectorAll("dialog label")).find((label) => label.textContent.includes("Agregar una ubicación")).querySelector("input").click()');
  await clickText(browser, "dialog button", "Elegir en el mapa");
  await browser.waitForText("Usar el centro del mapa");
  const [x,y] = await browser.evaluate(`(() => {
    const map = document.querySelector(".ws-point-map");
    map.scrollIntoView({ block: "center" });
    const r = map.getBoundingClientRect();
    return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)];
  })()`);
  await browser.send("Input.dispatchTouchEvent", {type:"touchStart",touchPoints:[{x,y}]});
  await browser.send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
  await waitFor(() => browser.evaluate(`document.querySelector('${lat}').value && !document.querySelector(".ws-point-map")`),
    "El toque no seleccionó coordenadas");
  assert.ok(await browser.evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth + 1'));
  assert.ok(await browser.evaluate('document.activeElement.textContent === "Elegir en el mapa"'));

  const path = "/api/territorio/punto";
  const a = path + "?longitud=-70.99&latitud=-34.586";
  const b = path + "?longitud=-70.74&latitud=-34.17";
  async function sanFernando() {
    await setField(browser, lon, "-70.99");
    await setField(browser, lat, "-34.586");
  }
  async function rancagua() {
    await setField(browser, lon, "-70.74");
    await setField(browser, lat, "-34.17");
  }
  await browser.interceptResponse(a);
  await sanFernando();
  const delayed = await browser.take(path);
  await rancagua();
  await chooseTerritory(browser, cut, "06101");
  await browser.waitForText("Rancagua · Provincia de Cachapoal");
  await browser.waitForText("Ubicación compatible con la comuna declarada.");
  await waitFor(() => browser.canceled.has(delayed.networkId), "La primera consulta no se canceló");
  assert.equal(await browser.evaluate('document.querySelector("dialog").innerText.includes("San Fernando · Provincia de Colchagua")'),false);
  await browser.send("Fetch.disable");
  await chooseTerritory(browser, cut, "06301");
  await browser.waitForText("La ubicación no pertenece a la comuna declarada.");
  await sanFernando();
  await browser.waitForText("San Fernando · Provincia de Colchagua");
  await browser.waitForText("Ubicación compatible con la comuna declarada.");

  // Mantiene ambas respuestas pendientes para volver al mismo par de coordenadas.
  await browser.send("Fetch.enable", {patterns:[a,b].map((query) => ({
    urlPattern: new URL(query,origin).href,requestStage:"Response",
  }))});
  await rancagua();
  await browser.take(path);
  await sanFernando();
  const pending = await browser.take(path);
  await browser.waitForText("Identificando comuna y provincia…");
  assert.equal(await browser.evaluate('document.querySelector("dialog").innerText.includes("Ubicación compatible con la comuna declarada.")'), false);
  await browser.send("Fetch.fulfillRequest", { requestId:pending.requestId,responseCode:503,
    responseHeaders:[{name:"Content-Type",value:"application/json"}],
    body:Buffer.from(JSON.stringify({status:"ERROR",code:"GEO_UNAVAILABLE"})).toString("base64"),
  });
  await browser.waitForText("No se pudo consultar la cartografía");
  await browser.send("Fetch.disable");
  await clickText(browser, "dialog button", "Volver");
  await clickText(browser, "dialog button", "Descartar cambios");
  await clickText(browser, "button", "Registrar proyecto");
  assert.equal(await browser.evaluate(`!!document.querySelector('dialog [name="latitud"]')`), false);
});

test("el funcionario registra un recurso desde una instalación con el catálogo de zonas vacío", { timeout: 90000 }, async (t) => {
  const site = await entorno(t, { seedZones: false });
  const browser = await openChrome(t);
  await logIn(browser, "funcionario", "/gestion/recursos", site);
  await browser.waitForText("Gestión de recursos");
  await waitFor(() => browser.evaluate('[...document.querySelectorAll("button")].some((b) => b.textContent === "Registrar recurso" && !b.disabled)'), "El alta de recursos no se habilitó");
  await clickText(browser, "button", "Registrar recurso");
  const zone = await browser.evaluate(`(() => {
    const select = document.querySelector('dialog [name="zona_id"]');
    return { required: select.required, options: [...select.options].map((option) => option.text) };
  })()`);
  assert.deepEqual(zone, { required: false, options: ["Sin zona asignada"] });
  const name = "Alta desde base sin zonas";
  await setField(browser, 'dialog [name="nombre"]', name);
  await setField(browser, 'dialog [name="categoria_id"]', "2");
  await setField(browser, 'dialog [name="subareaId"]', "espacios-plazas");
  await setField(browser, 'dialog [name="monto_asignado"]', "1250");
  await setField(browser, 'dialog [name="fechaAsignacion"]', "2026-12-31");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("La fecha debe corresponder al año de inversión 2027.");
  await setField(browser, 'dialog [name="fechaAsignacion"]', "2027-01-01");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Confirma el alta");
  await clickText(browser, "dialog button", "Confirmar alta");
  await browser.waitForText("Registro guardado.");
  const { data } = await (await fetch(new URL("/api/inversiones", site.origin))).json();
  assert.deepEqual(data.zonas, []);
  const record = data.recursos.find((item) => item.nombre === name);
  assert.equal(record.comunaId, "06301");
  assert.equal(record.zona_id, null);
  assert.equal(record.fechaAsignacion, "2027-01-01");
});

test("Dashboard y Reportes grafican zonas y ausencia de zona con los mismos datos de PostGIS", { timeout: 65000 }, async (t) => {
  const named = "Inversión espacial con zona";
  const unassigned = "Inversión espacial sin zona";
  const { destinationZoneId } = environment;
  const sanFernandoAmount = 9007199254740995n;
  const totalAmount = sanFernandoAmount + 3500n;
  await environment.seedVerifiedResources([
    { nombre: named, monto: Number.MAX_SAFE_INTEGER, zona: 2 },
    { nombre: "Segundo recurso de San Fernando", monto: 4, zona: 2 },
    { nombre: "Inversión en zona homónima de Rancagua", monto: 1125, zona: destinationZoneId,
      comunaId: "06101", coordinates: [-70.740, -34.170] },
    { nombre: unassigned, monto: 2375, zona: null },
  ]);
  await environment.setZoneActive(2, false);
  t.after(() => environment.setZoneActive(2, true));
  const geometries = [
    { type: "Polygon", coordinates: [[[-71.02,-34.62],[-70.95,-34.62],[-70.95,-34.55],[-71.02,-34.55],[-71.02,-34.62]]] },
    { type: "Polygon", coordinates: [[[-70.76,-34.19],[-70.72,-34.19],[-70.72,-34.15],[-70.76,-34.15],[-70.76,-34.19]]] },
  ];
  const getAnalysis = (zone) => spatialPost(environment,
    `/dashboard/analisis-territorial?anio=2098${zone ? `&zona=${zone}` : ""}`, geometries);
  const data = await getAnalysis();
  assert.equal(data.cantidad, 4);
  assert.equal(data.financiamiento.asociadosEnSeleccion, "0");
  assert.equal(data.financiamiento.independientes, String(totalAmount));
  assert.deepEqual(data.distribucion.filter((row) => row.dimension === "zona"), [
    { dimension: "zona", clave: "2", cantidad: 2, recursos: 2, proyectos: 0, recursosClp: String(sanFernandoAmount), presupuesto: "0" },
    { dimension: "zona", clave: String(destinationZoneId), cantidad: 1, recursos: 1, proyectos: 0, recursosClp: "1125", presupuesto: "0" },
    { dimension: "zona", clave: "sin-zona", cantidad: 1, recursos: 1, proyectos: 0, recursosClp: "2375", presupuesto: "0" },
  ]);
  assert.deepEqual((await getAnalysis("sin-zona")).registros.map(({ nombre }) => nombre), [unassigned]);
  assert.deepEqual((await getAnalysis("2")).registros.map(({ nombre }) => nombre), [named, "Segundo recurso de San Fernando"]);
  const proximity = await fetch(new URL("/api/territorio/proximidad?anio=2098&zona=sin-zona", origin), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ centro: [-70.984,-34.582], radioMetros: 1000 }),
  });
  assert.equal(proximity.status, 200);
  assert.deepEqual((await proximity.json()).data.registros.map(({ nombre }) => nombre), [unassigned]);

  const browser = await openChrome(t);
  await logIn(browser, "consultor", "/recursos");
  await browser.waitForText("Cerrar sesión");
  const state = {
    zones: geometries.map((geometry, index) => ({ id: `zona-${index + 1}`, nombre: `Selección ${index + 1}`, geometry })),
    nextId: geometries.length + 1,
  };
  await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(state))})`);
  const selector = 'section[aria-label="Resultados de inversión espacial"] select';
  const chartAndTable = () => browser.evaluate(`(async () => {
    const canvas = document.querySelector('.dash-chart canvas');
    const source = performance.getEntriesByType("resource").find(({ name }) => new URL(name).pathname.endsWith("/chart__js.js"));
    if (!canvas || !source) return null;
    const chart = (await import(source.name)).Chart.getChart(canvas);
    if (!chart) return null;
    const table = [...document.querySelectorAll("table")].find((item) => item.caption?.textContent === "Distribución de las inversiones de la selección");
    const rows = [...table.tBodies[0].rows].map((row) => [...row.cells].map((cell) => cell.textContent));
    const totals = [...document.querySelectorAll('section[aria-label="Resultados de inversión espacial"] dl dd')].map((item) => item.textContent);
    const tooltips = chart.data.labels.map((_, dataIndex) => chart.options.plugins.tooltip.callbacks.label({ dataset: chart.data.datasets[0], dataIndex }));
    return { rows, totals, labels: chart.data.labels, amounts: chart.data.datasets[0].data, tooltips };
  })()`, true);
  const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP" });
  const sanFernandoZone = "Zona geográfica de prueba · San Fernando (inactiva)";
  const rancaguaZone = "Zona geográfica de prueba · Rancagua";
  for (const path of ["/reportes", "/"]) {
    await navigate(browser, `${path}?analisis=zona-1,zona-2&anio=2098`);
    await browser.waitForText("Inversiones encontradas");
    assert.equal(await browser.evaluate('getComputedStyle(document.querySelector(".dash-chart")).position'), "relative");
    const filterOptions = await browser.evaluate(`[...document.querySelector('form[aria-label="Filtros de inversión espacial"]').querySelectorAll('option')]
      .map(({ value, text }) => [value, text])`);
    assert.ok(filterOptions.some(([id, label]) => id === "2" && label === sanFernandoZone));
    assert.ok(filterOptions.some(([id, label]) => id === String(destinationZoneId) && label === rancaguaZone));

    for (const dimension of ["zona", "comuna", "zona"]) {
      await setField(browser, selector, dimension);
      const names = dimension === "zona" ? [sanFernandoZone, rancaguaZone, "Sin zona asignada"] : ["Rancagua", "San Fernando"];
      const amounts = dimension === "zona" ? [sanFernandoAmount, 1125n, 2375n] : [1125n, sanFernandoAmount + 2375n];
      const counts = dimension === "zona" ? ["2", "1", "1"] : ["1", "3"];
      const state = await waitFor(async () => {
        const rendered = await chartAndTable();
        return rendered?.labels.join("|") === names.join("|") && rendered;
      }, "El gráfico y la tabla no se renderizaron con la agrupación elegida");
      assert.deepEqual(state.amounts, amounts.map(Number));
      assert.deepEqual(state.rows, names.map((name, index) => [name, counts[index], money.format(amounts[index]), money.format(0)]));
      assert.deepEqual(state.tooltips, amounts.map((amount) => money.format(amount)));
      assert.deepEqual(state.totals, ["4", money.format(totalAmount), money.format(0)]);
      if (dimension === "zona") await browser.waitForText("proyectos, para los que la zona no aplica");
    }
  }
});

test("la edición conserva la zona al volver a la comuna y exige decidir en un traslado", { timeout: 90000 }, async (t) => {
  const site = await entorno(t);
  const { destinationZoneId } = site;
  const name = "Recurso con zona histórica";
  await site.seedVerifiedResources([{ nombre: name, monto: 1234, zona: 2 }]);
  await site.setZoneActive(2, false);
  const browser = await openChrome(t);
  const path = "/gestion/recursos";
  await logIn(browser, "admin", path, site);
  await browser.waitForText("Cerrar sesión");

  const commune = 'dialog .territorial-select:has(input[name="comunaId"])';
  const zone = 'dialog [name="zona_id"]';
  const readZone = () => browser.evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(zone)});
    const chosen = select.selectedOptions[0];
    return { value: select.value, label: chosen.text, disabled: chosen.disabled };
  })()`);
  const editResource = async () => {
    await navigate(browser, path, site.origin);
    await browser.waitForText(name);
    await browser.evaluate(`document.querySelector('[aria-label="Detalle de ${name}"]').click()`);
    await browser.waitForText("Solicitar modificación");
    await clickText(browser, "dialog button", "Solicitar modificación");
    await browser.waitForText("Solicitar modificación de recurso");
  };
  const readResourceAndRequests = () => browser.evaluate(`(async () => {
    const [{ data: portfolio }, { data: requests }] = await Promise.all(
      ["/api/inversiones", "/api/solicitudes"].map(async (url) => (await fetch(url)).json()),
    );
    const record = portfolio.recursos.find((item) => item.nombre === ${JSON.stringify(name)});
    return { record, requests: requests.filter((item) => item.kind === "recursos" && item.registroId === record.id) };
  })()`, true);
  const approve = (id) => browser.evaluate(`(async () => {
    const response = await fetch("/api/solicitudes/${id}/resolucion", {
      method: "PATCH", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ aprobada: true, resolucion: "Resolución de prueba" }),
    });
    return { status: response.status, result: await response.json() };
  })()`, true);
  const sendForm = async () => {
    await clickText(browser, "dialog button", "Enviar solicitud");
    await browser.waitForText("Solicitud enviada a revisión administrativa");
    const { requests } = await readResourceAndRequests();
    return requests.find((item) => item.estado === "Pendiente");
  };

  const historical = { value: "2", label: "Zona geográfica de prueba · San Fernando (inactiva)", disabled: false };
  await editResource();
  assert.deepEqual(await readZone(), historical);
  await chooseTerritory(browser, commune, "06101");
  assert.deepEqual(await readZone(), { ...historical, disabled: true });
  await chooseTerritory(browser, commune, "06301");
  assert.deepEqual(await readZone(), historical);
  await setField(browser, 'dialog [name="descripcion"]', "Descripción actualizada");
  await setField(browser, 'dialog [name="justificacion"]', "Actualizar descripción conservando la zona");
  const retained = await sendForm();
  assert.equal(retained.propuesto.zona_id, 2);
  assert.equal((await approve(retained.id)).status, 200);
  const original = (await readResourceAndRequests()).record;
  assert.equal(original.zona_id, 2);
  assert.equal(original.ubicacion.verificada, true);

  await editResource();
  await chooseTerritory(browser, commune, "06101");
  await setField(browser, 'dialog [name="justificacion"]', "Trasladar el recurso a otra comuna");
  await clickText(browser, "dialog button", "Enviar solicitud");
  await browser.waitForText("Selecciona una zona compatible con la comuna");
  assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(zone)}).getAttribute("aria-invalid")`), "true");
  assert.equal((await readResourceAndRequests()).requests.length, 1);

  await setField(browser, zone, String(destinationZoneId));
  const destination = { value: String(destinationZoneId), label: "Zona geográfica de prueba · Rancagua", disabled: false };
  assert.deepEqual(await readZone(), destination);
  await chooseTerritory(browser, commune, "06301");
  assert.deepEqual(await readZone(), { ...destination, disabled: true });
  await chooseTerritory(browser, commune, "06101");
  assert.deepEqual(await readZone(), destination);
  await browser.evaluate(`[...document.querySelectorAll("dialog label")].find((label) =>
    label.textContent.includes("Retirar la ubicación existente")).querySelector("input").click()`);
  const reassigned = await sendForm();
  assert.equal(reassigned.propuesto.comunaId, "06101");
  assert.equal(reassigned.propuesto.zona_id, destinationZoneId);

  await site.setZoneActive(destinationZoneId, false);
  const failed = await approve(reassigned.id);
  assert.equal(failed.status, 422);
  assert.equal(failed.result.details[0].field, "zona_id");
  let current = await readResourceAndRequests();
  assert.deepEqual(current.record, original);
  assert.equal(current.requests.find(({ id }) => id === reassigned.id).estado, "Pendiente");
  await site.setZoneActive(destinationZoneId, true);
  assert.equal((await approve(reassigned.id)).status, 200);
  current = await readResourceAndRequests();
  assert.equal(current.record.zona_id, destinationZoneId);
  assert.equal(current.record.comunaId, "06101");
  assert.equal(current.record.ubicacion, null);
  assert.equal(current.requests.find(({ id }) => id === reassigned.id).aplicado.zona_id, destinationZoneId);

  await editResource();
  await chooseTerritory(browser, commune, "06301");
  await setField(browser, zone, "");
  await chooseTerritory(browser, commune, "06101");
  assert.equal((await readZone()).value, "");
  await chooseTerritory(browser, commune, "06301");
  assert.equal((await readZone()).value, "");
  await setField(browser, 'dialog [name="justificacion"]', "Trasladar y retirar expresamente la zona");
  const removed = await sendForm();
  assert.equal(removed.propuesto.comunaId, "06301");
  assert.equal(removed.propuesto.zona_id, null);
  assert.equal((await approve(removed.id)).status, 200);
  current = await readResourceAndRequests();
  assert.equal(current.record.zona_id, null);
  assert.equal(current.record.comunaId, "06301");
  const historicalTransfer = current.requests.find(({ id }) => id === removed.id);
  assert.equal(historicalTransfer.original.zona_id, destinationZoneId);
  assert.equal(historicalTransfer.aplicado.zona_id, null);
});

test("los distritos 2024 de las 33 comunas alimentan el catálogo y el explorador sin mezclar ediciones", { timeout: 90_000 }, async (t) => {
  const site = await entorno(t);
  const read = async (path, expected = 200) => {
    const response = await fetch(new URL(path, site.origin));
    assert.equal(response.status, expected);
    return (await response.json()).data;
  };
  const path = "/api/zonas/distritos";
  const municipalities = await read("/api/municipalidades");
  const regional = await read(path);
  assert.equal(regional.length, 217);
  assert.equal(new Set(regional.map(({ codigo }) => codigo)).size, 217);
  assert.deepEqual([...new Set(regional.map(({ comunaId }) => comunaId))].sort(), municipalities.map(({ id }) => id).sort());
  assert.ok(regional.every((item) => item.anioCensal === 2024 && item.area > 0
    && item.poblacion === null && item.viviendas === null && !Object.hasOwn(item, "geometry")));
  await read(`${path}?comuna=6301`, 400);
  await read(`${path}?geometria=true`, 400);
  await read(`${path}/999999`, 404);
  const recent = await read(`${path}/0630103`);
  const historical = await read(`${path}/630103?anio=2017`);
  assert.deepEqual([recent.codigo, recent.tipo, recent.geometry.type, recent.poblacion], ["630103", "MIXTO", "MultiPolygon", null]);
  assert.deepEqual([historical.anioCensal, historical.tipo, historical.geometry.type], [2017, "RURAL", "MultiPolygon"]);
  assert.ok(Number(historical.poblacion) > 0);
  assert.equal((await read(`${path}?comuna=06301&tipo=MIXTO&buscar=estacion`))[0].nombre, "ESTACIÓN");

  const browser = await openChrome(t);
  await navigate(browser, "/zonas?comuna=06201", site.origin);
  await waitFor(() => browser.evaluate('document.querySelectorAll(".zt-map .leaflet-interactive").length === 6'), "Mapa de Pichilemu con seis distritos");
  assert.equal(await browser.evaluate('document.querySelectorAll(".zt-search-panel [role=option]").length'), 33);
  await browser.evaluate('document.querySelector(".zt-map .leaflet-interactive").dispatchEvent(new MouseEvent("click", {bubbles: true}))');
  await browser.waitForText("Ficha territorial");
  await browser.waitForText("Sin dato disponible");
  assert.ok(await browser.evaluate('Boolean(new URLSearchParams(location.search).get("distrito"))'));
  await clickText(browser, ".zt-detail button", "Volver a los resultados");
  await chooseTerritory(browser, ".zt-search-panel .territorial-select", "06101");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".zt-map .leaflet-interactive").length === 18'), "Mapa de Rancagua con dieciocho distritos");

  await logIn(browser, "admin", "/gestion/zonas", site);
  await browser.waitForText("Catálogo de distritos");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".ws-table tbody tr").length === 217'), "Catálogo administrativo regional");
  const filters = ".ws-filters";
  await chooseTerritory(browser, `${filters} .territorial-select`, "06301");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".ws-table tbody tr").length === 13'), "Catálogo filtrado por San Fernando");
  await setField(browser, `${filters} select:has(option[value="MIXTO"])`, "MIXTO");
  await setField(browser, `${filters} input`, "630103");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".ws-table tbody tr").length === 1'), "Búsqueda por código");
  await clickText(browser, ".ws-table a", "Consultar ficha");
  await browser.waitForText("Clasificación INE 2024");
  await browser.waitForText("Sin dato disponible");
  await clickText(browser, ".zt-sources a", "Archivo Censo 2017 · San Fernando");
  await browser.waitForText("Archivo INE · Censo 2017");
});

test("las altas y modificaciones conservan una subárea válida del catálogo en ambos formularios", { timeout: 100000 }, async (t) => {
  const site = await entorno(t);
  const browser = await openChrome(t);
  await logIn(browser, "funcionario", "/gestion/recursos", site);
  await browser.waitForText("Gestión de recursos");
  const { login, call } = polygonApi(site);
  const token = await login("admin");
  const areas = (await call("/areas")).body.data;
  const catalog = areas.flatMap((area) => area.subareas);
  assert.deepEqual(areas.map((area) => area.subareas.length), [6, 6, 6, 6, 5, 7, 7, 7]);
  assert.equal(new Set(catalog.map((entry) => entry.id)).size, 50);
  const field = (name, value) => setField(browser, "dialog [name=" + name + "]", value);
  const selection = () => browser.evaluate('document.querySelector("dialog [name=subareaId]").value');
  const post = (path, body) => browser.evaluate(`(async () => {
    const r = await fetch("/api/" + ${JSON.stringify(path)}, { method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify(${JSON.stringify(body)}) });
    return [r.status, (await r.json()).details?.[0]?.field];
  })()`, true);
  for (const [kind, label, subarea, final, extra] of [
    ["recursos", "recurso", "espacios-mobiliario", "educacion-apoyo", { monto_asignado: 120, fechaAsignacion: "2027-03-01" }],
    ["proyectos", "proyecto", "espacios-riego", "educacion-tecnologia", { presupuesto: 350, fechaPresupuestaria: "2027-03-02", estado: "En formulación" }],
  ]) {
    const nombre = "Clasificación de " + label;
    const invalid = { nombre, ...extra, comunaId: "06301", anio: 2027, prioridad: "Media", categoria_id: 2, subareaId: final };
    assert.deepEqual(await post(kind, invalid), [422, "subareaId"]);
    if (kind === "proyectos") assert.deepEqual(await post("proyectos/con-financiamiento", {
      proyecto: invalid, existentes: [], nuevos: [{ nombre: "Aporte", monto_asignado: 5, fechaAsignacion: "2027-01-01" }],
    }), [422, "subareaId"]);
    await navigate(browser, "/gestion/" + kind, site.origin);
    await waitFor(() => browser.evaluate(`[...document.querySelectorAll("button:enabled")].some(b => b.textContent === "Registrar ${label}")`), "Alta disponible");
    await clickText(browser, "button", "Registrar " + label);
    await field("nombre", nombre);
    await field("categoria_id", "6");
    await field("subareaId", "deportes-talleres");
    await field("categoria_id", "2");
    assert.equal(await selection(), "");
    assert.deepEqual(await browser.evaluate('[...document.querySelectorAll("dialog [name=subareaId] option")].slice(1).map(o=>o.value)'),
      areas.find((area) => area.id === 2).subareas.map((entry) => entry.id));
    await field("subareaId", subarea);
    for (const [key, value] of Object.entries(extra)) await field(key, String(value));
    await clickText(browser, "dialog button", "Guardar registro");
    await clickText(browser, "dialog button", "Confirmar alta");
    await browser.waitForText("Registro guardado.");
    const record = async () => (await call("/inversiones")).body.data[kind].find((row) => row.nombre === nombre);
    const stored = await record();
    assert.equal(stored.subareaId, subarea);
    assert.deepEqual(await post("solicitudes", { kind, registroId: stored.id, version: stored.version,
      tipo: "modificacion", justificacion: "Clasificación incompatible", campos: invalid }), [422, "subareaId"]);
    await browser.evaluate(`document.querySelector('[aria-label="Detalle de ${nombre}"]').click()`);
    await browser.waitForText(catalog.find((entry) => entry.id === subarea).nombre);
    await clickText(browser, "dialog button", "Solicitar modificación");
    await browser.waitForText("Solicitar modificación de " + label);
    assert.equal(await selection(), subarea);
    await field("categoria_id", "4");
    assert.equal(await selection(), "");
    await field("subareaId", final);
    await field("justificacion", "Ajuste de la finalidad educativa");
    await clickText(browser, "dialog button", "Enviar solicitud");
    await browser.waitForText("Solicitud enviada a revisión administrativa");
    const request = (await call("/solicitudes", { token })).body.data.find((row) => row.kind === kind && row.registroId === stored.id);
    assert.equal(request.original.subareaId, subarea);
    assert.equal(request.propuesto.subareaId, final);
    assert.equal((await call("/solicitudes/" + request.id + "/resolucion", { token, method: "PATCH",
      body: { aprobada: true, resolucion: "Clasificación verificada" } })).status, 200);
    assert.equal((await record()).subareaId, final);
  }
  assert.deepEqual(browser.exceptions, []);
});

test("alta integrada y cobertura por proyecto usan solo recursos efectivamente asociados", { timeout: 100_000 }, async (t) => {
  const site = await entorno(t, { seedZones: false });
  const browser = await openChrome(t);
  await logIn(browser, "funcionario", "/gestion/proyectos", site);
  await browser.waitForText("Gestión de proyectos");

  const common = { comunaId: "06301", categoria_id: 2, subareaId: "espacios-plazas", anio: 2099, prioridad: "Media" };
  const send = (path, body, key = randomUUID()) => browser.evaluate(`(async () => {
    const response = await fetch(${JSON.stringify(path)}, { method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": ${JSON.stringify(key)} },
      body: ${JSON.stringify(JSON.stringify(body))} });
    return { status: response.status, payload: await response.json() };
  })()`, true);
  const portfolio = async () => (await (await fetch(new URL("/api/inversiones", site.origin))).json()).data;
  const existent = await send("/api/recursos", { ...common, fechaAsignacion: "2099-01-01", nombre: "Aporte existente", monto_asignado: 40 });
  const independent = await send("/api/recursos", { ...common, fechaAsignacion: "2099-01-03", nombre: "Asignación independiente", monto_asignado: 1000 });
  assert.equal(existent.status, 201);
  assert.equal(independent.status, 201);
  const existingId = existent.payload.data.id;

  await navigate(browser, "/gestion/proyectos", site.origin);
  await waitFor(() => browser.evaluate('Array.from(document.querySelectorAll("button")).some((button) => button.textContent === "Registrar proyecto" && !button.disabled)'), "Formulario de proyecto disponible");
  await clickText(browser, "button", "Registrar proyecto");
  await setField(browser, 'dialog [name="nombre"]', "Proyecto financiado");
  await setField(browser, 'dialog [name="categoria_id"]', "2");
  await setField(browser, 'dialog [name="subareaId"]', "espacios-mobiliario");
  await setField(browser, 'dialog [name="anio"]', "2099");
  await setField(browser, 'dialog [name="fechaPresupuestaria"]', "2099-03-31");
  await setField(browser, 'dialog [name="presupuesto"]', "100");
  await setField(browser, 'dialog [name="recurso-existente"]', String(existingId));
  await clickText(browser, "dialog button", "Agregar recurso nuevo");
  await setField(browser, 'dialog [name="recurso-nombre-0"]', "Aporte nuevo");
  await setField(browser, 'dialog [name="recurso-monto-0"]', "20");
  await clickText(browser, "dialog button", "Guardar registro");
  await browser.waitForText("Ingresa la fecha de asignación.");
  await setField(browser, 'dialog [name="recurso-fecha-0"]', "2099-05-15");
  await clickText(browser, "dialog button", "Guardar registro");
  await clickText(browser, "dialog button", "Confirmar alta");
  await browser.waitForText("Registro guardado.");

  const data = await portfolio();
  const project = data.proyectos.find(({ nombre }) => nombre === "Proyecto financiado");
  assert.ok(project);
  const linked = data.recursos.filter(({ id }) => data.vinculosFinanciamiento.some((link) => link.proyectoId === project.id && link.recursoId === id));
  assert.equal(project.fechaPresupuestaria, "2099-03-31");
  assert.equal(project.subareaId, "espacios-mobiliario");
  assert.deepEqual(linked.map((entry) => entry.subareaId), ["espacios-plazas", "espacios-mobiliario"]);
  assert.deepEqual(linked.map((item) => item.fechaAsignacion), ["2099-01-01", "2099-05-15"]);
  assert.deepEqual(linked.map(({ nombre, monto_asignado, comunaId, categoria_id, anio }) =>
    [nombre, monto_asignado, comunaId, categoria_id, anio]), [
    ["Aporte existente", 40, "06301", 2, 2099], ["Aporte nuevo", 20, "06301", 2, 2099],
  ]);
  const coverage = async (path, expected) => {
    await navigate(browser, path, site.origin);
    await browser.waitForText("Financiamiento por proyecto");
    const cells = await browser.evaluate(`Array.from(document.querySelector('[aria-label="Presupuesto y financiamiento asociado por proyecto"] tbody tr').cells).map(cell=>cell.innerText)`);
    assert.deepEqual(cells.slice(-4), expected);
  };
  await coverage("/?comuna=06301&anio=2099", ["$100", "$60", "$40", "60 %"]);
  await coverage("/reportes?comuna=06301&anio=2099", ["$100", "$60", "$40", "60 %"]);

  const duplicate = await send("/api/proyectos/con-financiamiento", {
    proyecto: { ...common, nombre: "Alta rechazada", fechaPresupuestaria: "2099-02-01", presupuesto: 100, estado: "En formulación" },
    existentes: [existingId], nuevos: [{ nombre: "Recurso revertido", fechaAsignacion: "2099-01-01", monto_asignado: 10 }],
  });
  assert.equal(duplicate.status, 409);
  const after = await portfolio();
  assert.ok(!after.proyectos.some(({ nombre }) => nombre === "Alta rechazada"));
  assert.ok(!after.recursos.some(({ nombre }) => nombre === "Recurso revertido"));

  const retryKey = randomUUID();
  const atomicBody = {
    proyecto: { ...common, nombre: "Alta repetible", anio: 2098, fechaPresupuestaria: "2098-02-01", presupuesto: 60, estado: "En formulación" },
    existentes: [], nuevos: [{ nombre: "Recurso repetible", fechaAsignacion: "2098-02-02", monto_asignado: 60 }],
  };
  const atomicFirst = await send("/api/proyectos/con-financiamiento", atomicBody, retryKey);
  assert.equal(atomicFirst.status, 201);
  assert.deepEqual(await send("/api/proyectos/con-financiamiento", atomicBody, retryKey), atomicFirst);
  const wrongScope = await send("/api/proyectos/con-financiamiento", {
    ...atomicBody, proyecto: { ...atomicBody.proyecto, comunaId: "06101" },
  });
  assert.equal(wrongScope.status, 403);
  const afterRetries = await portfolio();
  assert.equal(afterRetries.proyectos.filter(({ nombre }) => nombre === "Alta repetible").length, 1);
  assert.equal(afterRetries.recursos.filter(({ nombre }) => nombre === "Recurso repetible").length, 1);

  const changeKey = randomUUID();
  const change = { agregar: [], retirar: [existingId] };
  const first = await send(`/api/proyectos/${project.id}/financiamiento`, change, changeKey);
  assert.equal(first.status, 200);
  assert.deepEqual(await send(`/api/proyectos/${project.id}/financiamiento`, change, changeKey), first);
  await coverage("/reportes?comuna=06301&anio=2099", ["$100", "$20", "$80", "20 %"]);
});

test("una cuenta solicitada solo obtiene su rol y acceso después de la aprobación administrativa", { timeout: 90000 }, async (t) => {
  const site = await entorno(t);
  const applicant = await openChrome(t);
  const admin = await openChrome(t);
  const password = site.password;
  const pending = "cuenta-pendiente@fixtures.invalid";
  const rejected = "cuenta-rechazada@fixtures.invalid";
  const path = "/solicitudes-cuenta";
  const api = async (path, { method = "GET", cookie, body } = {}) => {
    const response = await fetch(new URL("/api" + path, site.origin), {
      method, headers: { ...(cookie && { cookie }), ...(body && { "Content-Type": "application/json" }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { response, payload: await response.json() };
  };
  const signIn = (email, password) => api("/auth/login", { method: "POST", body: { email, password } });
  const submit = (nombre, email, extra) => api(path, { method: "POST", body: { nombre, email, ...extra } });
  const confirm = (id, body, cookie) => api(`${path}/${id}`, { method: "PATCH", cookie, body });
  const credentials = async (role) => {
    const { response } = await signIn(role + "@fixtures.invalid", password);
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  };

  await applicant.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navigate(applicant, "/login", site.origin);
  await applicant.waitForText("Solicitar cuenta");
  await clickText(applicant, "button", "Solicitar cuenta");
  assert.equal(await applicant.evaluate('Boolean(document.querySelector("input[type=password]"))'), false);
  for (const [field, value] of Object.entries({ name: "Cuenta municipal pendiente", email: pending })) {
    await setField(applicant, "#request-" + field, value);
  }
  assert.ok(await applicant.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await clickText(applicant, ".login-submit", "Enviar solicitud");
  await applicant.waitForText("Solicitud recibida");
  assert.equal(await applicant.evaluate('Boolean(document.querySelector("input[type=password]"))'), false);
  const { response: duplicate, payload: duplicateBody } = await submit("Nombre alternativo", pending.toUpperCase());
  const { response: existing, payload: existingBody } = await submit("Nombre alternativo", "admin@fixtures.invalid");
  assert.equal(duplicate.status, 202);
  assert.equal(existing.status, 202);
  assert.deepEqual(duplicateBody, existingBody);
  assert.equal((await submit("No autorizado", "extra@fixtures.invalid", { rol: "administrador" })).response.status, 400);
  assert.equal((await submit("Cuenta rechazada", rejected)).response.status, 202);
  assert.equal((await signIn(pending, password)).response.status, 401);
  assert.equal((await api(path)).response.status, 401);

  const adminCookie = await credentials("admin");
  const { payload: { data: rows } } = await api(path, { cookie: adminCookie });
  assert.equal(rows.filter((row) => row.email === pending).length, 1);
  assert.equal(rows.some((row) => row.email === "admin@fixtures.invalid"), false);
  const row = rows.find((row) => row.email === pending);
  assert.equal(row.nombre, "Cuenta municipal pendiente");
  assert.deepEqual(Object.keys(row).sort(), ["creadaEn", "email", "id", "nombre"]);
  assert.equal((await confirm(row.id, { aprobada: true, rol: "consultor" })).response.status, 401);
  for (const role of ["funcionario", "consultor"]) {
    const cookie = await credentials(role);
    assert.equal((await api(path, { cookie })).response.status, 403);
    assert.equal((await confirm(row.id, { aprobada: true, rol: "consultor" }, cookie)).response.status, 403);
  }
  assert.equal((await confirm(row.id, { aprobada: true, rol: "funcionario" }, adminCookie)).response.status, 400);
  assert.equal((await confirm(row.id, { aprobada: true, rol: "funcionario", comunaId: "99999" }, adminCookie)).response.status, 422);

  await logIn(admin, "admin", "/gestion/usuarios", site);
  await admin.waitForText("Cuenta municipal pendiente");
  await admin.evaluate('document.querySelector(\'[aria-label="Aprobar cuenta de Cuenta municipal pendiente"]\').click()');
  await admin.waitForText("Aprobar solicitud de cuenta");
  await setField(admin, "dialog select", "funcionario");
  await chooseTerritory(admin, 'dialog .territorial-select:has(input[name="comuna"])', "06301");
  await clickText(admin, "dialog button", "Confirmar aprobación");
  await admin.waitForText("Entrega esta contraseña temporal");
  let temporary = await admin.evaluate('document.querySelector(".account-temporary-password code").textContent');
  assert.match(temporary, /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
  await clickText(admin, "dialog button", "Listo");
  await admin.waitForText("Cuenta aprobada.");
  await admin.waitForText("Cuenta rechazada");
  await admin.evaluate('document.querySelector(\'[aria-label="Rechazar cuenta de Cuenta rechazada"]\').click()');
  await admin.waitForText("Rechazar solicitud de cuenta");
  await clickText(admin, "dialog button", "Confirmar rechazo");
  await admin.waitForText("Solicitud rechazada.");
  assert.equal((await signIn(pending, password)).response.status, 401);
  const { response: approved, payload: approvedBody } = await signIn(pending, temporary);
  assert.equal(approved.status, 200);
  assert.equal(approvedBody.data.user.role, "funcionario");
  assert.equal(approvedBody.data.user.comunaId, "06301");
  assert.equal(approvedBody.data.user.debeCambiarClave, true);
  assert.equal((await signIn(rejected, password)).response.status, 401);
  assert.equal((await confirm(row.id, { aprobada: false }, adminCookie)).response.status, 409);
  const retried = await confirm(row.id, { aprobada: true, rol: "funcionario", comunaId: "06301" }, adminCookie);
  assert.equal(retried.response.status, 200);
  assert.equal((await signIn(pending, temporary)).response.status, 401);
  temporary = retried.payload.data.claveTemporal;

  const chosen = "Una-clave-nueva-2026";
  await navigate(applicant, "/login?next=%2Fgestion%2Frecursos", site.origin);
  await waitFor(() => applicant.evaluate('Boolean(document.querySelector("#login-email"))'), "No apareció el inicio de sesión");
  await setField(applicant, "#login-email", pending);
  await setField(applicant, "#login-password", temporary);
  await clickText(applicant, "button.login-submit", "Iniciar sesión");
  await applicant.waitForText("Crea tu contraseña");
  assert.equal(await applicant.evaluate('Boolean(document.querySelector(".site-nav"))'), false);
  await setField(applicant, "#clave-actual", temporary);
  await setField(applicant, "#clave-nueva", "corta");
  await setField(applicant, "#clave-confirmacion", "corta");
  await clickText(applicant, "button.login-submit", "Guardar contraseña");
  await applicant.waitForText("Usa al menos 12 caracteres");
  await setField(applicant, "#clave-actual", "no-es-la-temporal");
  await setField(applicant, "#clave-nueva", chosen);
  await setField(applicant, "#clave-confirmacion", chosen);
  await clickText(applicant, "button.login-submit", "Guardar contraseña");
  await applicant.waitForText("La contraseña actual no es correcta");
  await setField(applicant, "#clave-actual", temporary);
  await clickText(applicant, "button.login-submit", "Guardar contraseña");
  await applicant.waitForText("Cerrar sesión");
  await waitFor(() => applicant.evaluate('Boolean(document.querySelector(".site-nav")) && !document.body.innerText.includes("Crea tu contraseña")'), "No se abrió SIGAT tras cambiar la contraseña");
  assert.equal((await signIn(pending, temporary)).response.status, 401);
  const { response: changed, payload: changedBody } = await signIn(pending, chosen);
  assert.equal(changed.status, 200);
  assert.equal(changedBody.data.user.debeCambiarClave, false);
  assert.equal((await confirm(row.id, { aprobada: true, rol: "funcionario", comunaId: "06301" }, adminCookie)).response.status, 409);
  assert.equal((await api(path, { cookie: adminCookie })).payload.data.some((request) => [pending, rejected].includes(request.email)), false);
});

const drawingSessions = new WeakMap();
function drawingToken(site) {
  if (!drawingSessions.has(site)) drawingSessions.set(site, polygonApi(site).login("consultor"));
  return drawingSessions.get(site);
}

async function enableDrawing(browser, site = environment) {
  const value = await drawingToken(site);
  await browser.send("Network.setCookie", { name: "sigat_session", value, url: site.origin, path: "/api", httpOnly: true });
}

async function polygonMap(browser, { touch = false, site = environment, signedIn = false } = {}) {
  if (!signedIn) await enableDrawing(browser, site);
  await navigate(browser, "/mapa?modo=analizar", site.origin);
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".polygon-controls button"))'), "No apareció el dibujo");
  const zones = () => browser.evaluate('JSON.parse(sessionStorage.getItem("sigat.temporary-territories.v1") || \'{"zones":[]}\').zones');
  const clickPoint = async (x, y) => {
    const point = await browser.evaluate(`(() => {
      const map = document.querySelector(".regional-leaflet-map");
      map.scrollIntoView({ block: "center" });
      const r = map.getBoundingClientRect();
      return { x: r.x + r.width * ${x}, y: r.y + r.height * ${y} };
    })()`);
    if (touch) {
      await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return;
    }
    await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await browser.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    await browser.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
  };
  const start = () => clickText(browser, ".polygon-controls button", "Dibujar polígono");
  const finish = () => clickText(browser, ".polygon-controls button", "Finalizar dibujo");
  async function draw(points) {
    const before = (await zones()).length;
    await start();
    for (const [x, y] of points) await clickPoint(x, y);
    await finish();
    return waitFor(async () => {
      const result = await zones();
      return result.length === before + 1 && result.at(-1);
    }, "El dibujo no se guardó");
  }
  return { zones, clickPoint, start, finish, draw };
}

test("al salir desaparecen las superficies privadas incluso al volver por URL", { timeout: 60000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await logIn(browser, "consultor", "/mapa?modo=analizar");
  await browser.waitForText("Dibujar polígono");
  const map = await polygonMap(browser, { signedIn: true });
  const zone = await map.draw([[.38,.42],[.56,.42],[.56,.60],[.38,.60]]);
  const address = "analisis=" + zone.id + "&compararSuperficies=1";
  await navigate(browser, "/mapa?modo=analizar&" + address);
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".territorial-drawn-area"))'), "Falta el trazado");
  await clickText(browser, "button", "Cerrar sesión");
  await waitFor(() => browser.evaluate('location.pathname === "/login" && Boolean(document.querySelector("#login-email"))'), "Al salir debe mostrarse el inicio de sesión");
  assert.deepEqual(await map.zones(), []);
  for (const path of ["/mapa?modo=analizar&", "/dashboard?", "/reportes?"]) {
    const stale = JSON.stringify({ nextId: 2, zones: [zone] });
    await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(stale)})`);
    await navigate(browser, path + address);
    await waitFor(() => browser.evaluate('location.pathname === "/login" && Boolean(document.querySelector("#login-email"))'), "Enlace privado activo");
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".polygon-controls, .saved-polygon-library, .territorial-drawn-area, .spatial-comparison"))'), false);
    assert.equal(await browser.evaluate('performance.getEntriesByType("resource").some(r => /analisis-territorial|comparacion-territorial|poligonos-personalizados/.test(r.name))'), false);
  }
});

test("el dibujo admite polígonos contenidos, superpuestos e independientes", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const map = await polygonMap(browser);
  for (const points of [
    [[.35,.40],[.54,.40],[.54,.56],[.35,.56]],
    [[.39,.44],[.49,.44],[.49,.53],[.39,.53]],
    [[.47,.49],[.62,.49],[.62,.62],[.47,.62]],
    [[.28,.55],[.33,.55],[.33,.61],[.28,.61]],
  ]) {
    const zone = await map.draw(points);
    assert.equal(zone.geometry.coordinates[0].length, 5);
  }
  await map.start();
  await map.clickPoint(.4,.44);
  const extent = () => browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    const r = map.getBoundingClientRect();
    const vector = map.querySelector('path[stroke="#894214"]').getBoundingClientRect();
    return { width: vector.width, x: vector.x, y: vector.y, dragX: r.x + r.width * .33, dragY: r.y + r.height * .49 };
  })()`);
  const before = await extent();
  await browser.evaluate('document.querySelector(".leaflet-control-zoom-in").click()');
  const after = await waitFor(async () => {
    const bounds = await extent();
    return bounds.width >= 1.8 * before.width && bounds;
  }, "El zoom no cambió durante el dibujo");
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: after.dragX, y: after.dragY });
  await browser.send("Input.dispatchMouseEvent", { type: "mousePressed", x: after.dragX, y: after.dragY, button: "left", buttons: 1, clickCount: 1 });
  for (const dx of [18, 36, 54]) {
    await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: after.dragX + dx, y: after.dragY, button: "left", buttons: 1 });
    await pause(40);
  }
  await browser.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: after.dragX + 54, y: after.dragY, button: "left", clickCount: 1 });
  await waitFor(async () => Math.abs((await extent()).x - after.x) > 25, "El mapa no se desplazó durante el dibujo");
  assert.ok(await browser.evaluate('document.querySelector(".regional-leaflet-map").classList.contains("geoman-draw-cursor")'));
});

test("la edición conserva el original hasta confirmar y permite deshacer nodos", { timeout: 60000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const map = await polygonMap(browser);
  const original = await map.draw([[.37,.41],[.53,.42],[.49,.56]]);
  const control = (label) => clickText(browser, ".polygon-controls button", label);
  const mid = ".marker-icon-middle";
  const vertices = () => browser.evaluate('document.querySelectorAll(".marker-icon:not(.marker-icon-middle)").length');
  await control("Editar polígono enfocado");
  await waitFor(() => vertices().then((n) => n === 3), "No aparecieron los vértices");
  await browser.evaluate(`document.querySelector("${mid}").click()`);
  await waitFor(() => vertices().then((n) => n === 4), "No se insertó un vértice");
  assert.deepEqual(await map.zones(), [original]);
  await browser.evaluate('document.querySelector(".marker-icon:not(.marker-icon-middle)").click()');
  await control("Quitar vértice seleccionado");
  await waitFor(() => vertices().then((n) => n === 3), "No se eliminó el vértice seleccionado");
  await control("Deshacer cambio");
  await waitFor(() => vertices().then((n) => n === 4), "No se recuperó el vértice eliminado");
  await control("Deshacer cambio");
  await waitFor(() => vertices().then((n) => n === 3), "No se deshizo la inserción");
  await browser.evaluate(`document.querySelector("${mid}").click()`);
  await control("Cancelar edición");
  assert.deepEqual(await map.zones(), [original]);
  await control("Editar polígono enfocado");
  await browser.evaluate(`document.querySelector("${mid}").click()`);
  await control("Confirmar edición");
  await waitFor(async () => (await map.zones())[0].geometry.coordinates[0].length === 5, "No se guardó el vértice insertado");
  await browser.evaluate('document.querySelector(".polygon-snap input").click()');
  assert.equal(await browser.evaluate('document.querySelector(".polygon-snap input").checked'), true);
});

test("el cierre próximo al origen recupera el dibujo sin añadir otro vértice", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1.25, mobile: false });
  const map = await polygonMap(browser);
  for (const snap of [false, true]) {
    if (snap) await browser.evaluate('document.querySelectorAll(".polygon-snap input")[1].click()');
    await map.start();
    for (const point of [[.38,.42],[.56,.42],[.56,.60],[.38,.60]]) await map.clickPoint(...point);
    await browser.waitForText("Dibujo · 4 vértices");
    await map.clickPoint(.66, .5);
    await browser.waitForText("El vértice no se añadió");
    const origin = await browser.evaluate(`(() => {
      const r = document.querySelector(".marker-icon:not(.cursor-marker)").getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    const x = origin.x + (snap ? 16 : 10), y = origin.y + (snap ? 16 : -10);
    await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await browser.waitForText("Cerrar polígono");
    for (const type of ["mousePressed", "mouseReleased"]) {
      await browser.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
    await waitFor(async () => (await map.zones()).length === (snap ? 2 : 1), "No se recuperó el cierre");
    const ring = (await map.zones()).at(-1).geometry.coordinates[0];
    assert.equal(ring.length, 5);
    assert.deepEqual(ring[0], ring.at(-1));
    assert.equal(new Set(ring.map(String)).size, 4);
  }
  await map.start();
  for (const point of [[.38,.42],[.56,.42],[.38,.60],[.56,.60]]) await map.clickPoint(...point);
  await map.finish();
  await browser.waitForText("Revisa la geometría");
  assert.equal((await map.zones()).length, 2);
});

test("un vértice rechazado impide finalizar hasta corregir el trazado", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const map = await polygonMap(browser);
  await map.start();
  for (const [x, y] of [[.38,.42],[.50,.55],[.38,.55],[.50,.42]]) await map.clickPoint(x, y);
  await browser.waitForText("El vértice no se añadió");
  await map.finish();
  assert.deepEqual(await map.zones(), []);
  await map.clickPoint(.36,.49);
  await map.finish();
  const [valid] = await waitFor(async () => {
    const zones = await map.zones();
    return zones.length === 1 && zones;
  }, "No se guardó la geometría válida");
  const measured = await spatialPost(environment, "/territorio/superficie", [valid.geometry]);
  assert.ok(measured.comunas.length > 1 && measured.distritos.length > 1);
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".polygon-message"))'), false);
  await map.start();
  for (const [x, y] of [[.38,.42],[.50,.55],[.38,.55],[.50,.42]]) await map.clickPoint(x, y);
  await browser.waitForText("El vértice no se añadió porque");
  await clickText(browser, ".map-modes button", "Consultas y mediciones");
  await clickText(browser, ".map-modes button", "Analizar zonas");
  await browser.waitForText("Dibujar polígono");
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".polygon-message"))'), false);
});

test("Chrome conserva los polígonos si el análisis territorial falla, se cancela o devuelve un formato anterior", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const map = await polygonMap(browser);
  const surface = "/api/territorio/superficie";
  const analysis = "/api/dashboard/analisis-territorial";
  const control = (label) => clickText(browser, ".polygon-controls button", label);
  const points = [[.38,.42],[.50,.42],[.50,.55],[.38,.55]];
  await browser.interceptResponse(analysis);
  const zone = await map.draw(points);
  const { requestId } = await browser.take(analysis);
  const response = await browser.send("Fetch.getResponseBody", { requestId });
  const payload = JSON.parse(response.base64Encoded ? Buffer.from(response.body, "base64").toString() : response.body);
  delete payload.data.financiamiento;
  await browser.send("Fetch.fulfillRequest", {
    requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(payload)).toString("base64"),
  });
  await browser.send("Fetch.disable");
  await browser.waitForText("migración V023");
  assert.deepEqual(await map.zones(), [zone]);

  await browser.intercept(analysis);
  await clickText(browser, "button", "Reintentar consulta");
  await browser.fail(analysis);
  await browser.waitForText("Reintentar consulta");
  await clickText(browser, "button", "Reintentar consulta");
  await browser.waitForText("No hay inversiones con ubicación verificada");

  await browser.intercept(surface);
  await map.start();
  for (const point of points) await map.clickPoint(...point);
  await map.finish();
  const pending = await browser.take(surface);
  assert.ok(pending.networkId);
  await control("Cancelar dibujo");
  await waitFor(() => browser.canceled.has(pending.networkId), "No se canceló la validación");
  await browser.send("Fetch.disable");
  assert.deepEqual(await map.zones(), [zone]);
  assert.equal(await browser.evaluate('Boolean(document.querySelector(".polygon-message"))'), false);
  assert.equal(await browser.evaluate('document.body.innerText.includes("No se pudo cargar esta página")'), false);
  assert.deepEqual(browser.exceptions, []);

  await navigate(browser, "/mapa?modo=analizar");
  await browser.waitForText("Zona temporal 1");
  assert.deepEqual(await map.zones(), [zone]);
});

test("Chrome conserva el foco de teclado y resalta el límite real de la comuna", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const map = await polygonMap(browser);
  await map.draw([[.38,.42],[.50,.42],[.50,.55],[.38,.55]]);
  const frame = '[aria-label="Encuadrar Zona temporal 1"]';
  const point = await browser.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(frame)});
    button.scrollIntoView({ block: "center" });
    const r = button.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await browser.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
  assert.equal(await browser.evaluate('document.activeElement.matches(".regional-map-frame")'), false);
  await browser.evaluate(`document.querySelector(${JSON.stringify(frame)}).focus()`);
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(() => browser.evaluate('document.activeElement.matches(".regional-map-frame:focus-visible")'), "El encuadre con teclado no anunció el mapa");
  await browser.open("06301");
  await waitFor(() => browser.evaluate(`[...document.querySelectorAll('.leaflet-overlay-pane path[stroke="#176b69"]')]
    .some((path) => path.getAttribute("d").split("L").length > 4)`), "No se destacó la geometría comunal");
  await browser.evaluate(`new Promise((resolve) => {
    document.querySelector(".leaflet-control-zoom-in").click();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelector('a[href="/"]').click();
      resolve();
    }));
  })`, true);
  await waitFor(() => browser.evaluate('location.pathname === "/" && !document.querySelector(".regional-leaflet-map")'), "El mapa no se desmontó");
  await pause(350);
  assert.deepEqual(browser.exceptions, []);
});

test("ajustar vértices aproxima el clic al nodo vecino", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const map = await polygonMap(browser);
  const original = await map.draw([[.37,.41],[.53,.42],[.49,.56]]);
  await browser.evaluate('document.querySelector(".polygon-snap input").click()');
  const fitted = await map.draw([[.374,.414],[.56,.45],[.52,.6]]);
  assert.deepEqual(fitted.geometry.coordinates[0][0], original.geometry.coordinates[0][0]);
});

test("encuadrar mantiene la selección múltiple y cambiar de panel cancela el dibujo en móvil", { timeout: 60000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const map = await polygonMap(browser, { touch: true });
  assert.equal(await browser.evaluate(`(() => {
    const toolbar = document.querySelector('[aria-label="Herramientas del mapa"]');
    const map = document.querySelector(".regional-map-frame");
    return Boolean(toolbar.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING)
      && [...toolbar.querySelectorAll(".map-modes button")].every((button) => button.getBoundingClientRect().height >= 44);
  })()`), true);
  await map.draw([[.39,.42],[.55,.42],[.52,.54]]);
  await map.draw([[.41,.45],[.57,.45],[.55,.58]]);
  const panel = (name) => clickText(browser, ".map-modes button", name);
  await browser.evaluate('document.querySelector(".analysis-zone-list input").click()');
  const selection = () => browser.evaluate('new URLSearchParams(location.search).get("analisis")');
  await waitFor(async () => (await selection()) === "zona-2,zona-1", "No quedaron dos superficies seleccionadas");
  const readZoom = () => browser.evaluate(`(() => {
    const container = document.querySelector(".regional-leaflet-map .leaflet-tile-container:has(img[src])");
    if (!container) return null;
    const image = container.querySelector("img");
    const tileZoom = Number(new URL(image.src).pathname.split("/")[1]);
    return tileZoom + Math.log2(new DOMMatrix(container.style.transform).a);
  })()`);
  await waitFor(() => browser.evaluate('document.querySelectorAll(".analysis-zone-list input:checked").length === 2'),
    "La interfaz no confirmó las dos superficies");
  const before = await waitFor(readZoom, "No se pudo leer el zoom regional");
  await browser.evaluate(`document.querySelector('[aria-label="Encuadrar Zona temporal 1"]').click()`);
  await waitFor(async () => (await readZoom()) > before, "Encuadrar no amplió la zona enfocada");
  assert.equal(await selection(), "zona-2,zona-1");
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await map.start();
  await panel("Consultas y mediciones");
  await waitFor(() => browser.evaluate('!document.querySelector(".polygon-controls") && !document.querySelector(".geoman-draw-cursor")'), "La consulta dejó activo el dibujo");
  await panel("Analizar zonas");
  await browser.waitForText("Dibujar polígono");
  await map.start();
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await browser.waitForText("Dibujar polígono");
  assert.equal((await map.zones()).length, 2);
});

const rectangle = (west, south, east, north) => ({
  type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
});

async function spatialPost(site, endpoint, geometries) {
  const headers = { "Content-Type": "application/json" };
  if (geometries.some((geometry) => geometry.type)) headers.Authorization = `Bearer ${await drawingToken(site)}`;
  const response = await fetch(new URL("/api" + endpoint, site.origin), {
    method: "POST", headers, body: JSON.stringify({ geometries }),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return result.data;
}

const westernFunding = rectangle(-71.006, -34.594, -70.988, -34.577);
const easternFunding = rectangle(-70.994, -34.592, -70.979, -34.575);

async function seedSpatialFunding(site) {
  await site.seedVerifiedResources([
    { nombre: "Vínculo de oriente", monto: 70, zona: null, coordinates: [-70.984,-34.581] },
    { nombre: "Vínculo de poniente", monto: 80, zona: null, coordinates: [-71.001,-34.584] },
    { nombre: "Recurso independiente común", monto: 11, zona: null, coordinates: [-70.991,-34.585] },
  ]);
  await site.seedSpatialProjects([
    { name: "Proyecto de poniente completo", budget: 70, point: [-71.001,-34.585], resources: ["Vínculo de oriente"] },
    { name: "Proyecto de oriente parcial", budget: 100, point: [-70.984,-34.585], resources: ["Vínculo de poniente"] },
    { name: "Proyecto cancelado de prueba", budget: 999, point: [-70.991,-34.585], resources: [], state: "Cancelado" },
  ]);
}

test("PostGIS asigna las áreas por superficie sin duplicar la unión ni sus inversiones", { timeout: 60000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  await site.seedVerifiedResources([{ nombre: "Salud en poniente", monto: 9, zona: null, areaId: 3,
    subareaId: "salud-atencion", coordinates: [-71.001, -34.584] }]);
  const shapes = [westernFunding, easternFunding, westernFunding, rectangle(-71.02,-35.50,-70.98,-35.46)];
  const path = "/dashboard/analisis-territorial?anio=2098";
  for (const period of ["", "&periodicidad=mensual&mes=1", "&subarea=salud-atencion&area=3"]) {
    const normal = await spatialPost(site, path + period, shapes);
    const { areasPorPoligono, ...union } = await spatialPost(site, path + period + "&capas=areas", shapes);
    assert.deepEqual(areasPorPoligono.map((ids) => ids.sort()), period.includes("subarea")
      ? [[3], [], [3], []] : [[2, 3], [2], [2, 3], []]);
    assert.deepEqual(union.financiamiento, normal.financiamiento);
    assert.equal(union.cantidad, normal.cantidad);
    assert.equal(union.monto, period.includes("subarea") ? "9" : "170");
    assert.equal(union.registros.length, normal.registros.length);
  }
});

test("PostGIS conserva límites, huecos y la unión en cada período y en el detalle de exportación", { timeout: 90000 }, async (t) => {
  const site = await entorno(t);
  const exterior = rectangle(-71, -34.6, -70.98, -34.56);
  const hole = rectangle(-70.995, -34.59, -70.99, -34.57);
  const perforated = { ...exterior, coordinates: [...exterior.coordinates, ...hole.coordinates] };
  const overlap = rectangle(-70.989, -34.59, -70.981, -34.57);
  const points = [
    ["Interior", -70.985], ["Sobre borde", -70.98], ["Interior cercano", -70.9800005],
    ["Exterior cercano", -70.9799995], ["Exterior", -70.978],
    ["Borde de hueco", -70.99], ["Interior de hueco", -70.993],
  ];
  await site.seedVerifiedResources(points.map(([nombre, x]) => ({ nombre, monto: 10, zona: null, coordinates: [x, -34.58] })));
  const path = "/dashboard/analisis-territorial?anio=2098";
  const shapes = [perforated, overlap];
  const annual = await spatialPost(site, path, shapes);
  assert.deepEqual(annual.registros.map((r) => r.nombre), points.slice(0, 3).map(([name]) => name));
  const official = [{ comuna: "06301" }, { distrito: "630113" }];
  const reference = await spatialPost(site, path, official);
  assert.equal(reference.cantidad, points.length);
  for (const period of ["anual", "mensual&mes=1", "trimestral&trimestre=1", "semestral&semestre=1"]) {
    const query = path + "&periodicidad=" + period;
    for (const suffix of ["", "&provincia=063", "&detalle=completo"]) {
      const result = await spatialPost(site, query + suffix, shapes);
      assert.deepEqual(result.registros.map((r) => r.id), annual.registros.map((r) => r.id));
      assert.deepEqual(result.financiamiento, annual.financiamiento);
    }
    const mixed = await spatialPost(site, query + "&provincia=063", official);
    assert.deepEqual(mixed.financiamiento, reference.financiamiento);
    const comparison = await spatialPost(site, query.replace("analisis-", "comparacion-") + "&provincia=063", shapes);
    assert.deepEqual(comparison.conjunto.financiamiento, annual.financiamiento);
    assert.deepEqual(comparison.individuales.map((row) => row.financiamiento.recursos), [3, 1]);
  }
  assert.equal((await spatialPost(site, path + "&provincia=061", shapes)).cantidad, 0);
});

test("el análisis espacial separa presupuesto, financiamiento externo y recursos independientes", { timeout: 45000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  const endpoint = "/dashboard/analisis-territorial?anio=2098";
  const west = await spatialPost(site, endpoint, [westernFunding]);
  assert.deepEqual(west.financiamiento, {
    proyectos: 1, recursos: 2, presupuesto: "70", asignado: "70", pendiente: "0",
    asignadoEnSeleccion: "0", asociadosEnSeleccion: "80", independientes: "11",
  });
  const east = await spatialPost(site, endpoint, [easternFunding]);
  assert.equal(east.financiamiento.asignado, "80");
  assert.equal(east.financiamiento.pendiente, "20");
  const all = await spatialPost(site, endpoint, [westernFunding, easternFunding]);
  assert.equal(all.cantidad, 5);
  assert.deepEqual(all.financiamiento, {
    proyectos: 2, recursos: 3, presupuesto: "170", asignado: "150", pendiente: "20",
    asignadoEnSeleccion: "150", asociadosEnSeleccion: "150", independientes: "11",
  });
  assert.equal(Object.hasOwn(all, "clp"), false);
  const filtered = await spatialPost(site, endpoint + "&tipo=proyectos", [westernFunding, easternFunding]);
  assert.equal(filtered.financiamiento.recursos, 0);
  assert.equal(filtered.financiamiento.asignadoEnSeleccion, "0");
  assert.equal(filtered.financiamiento.asignado, "150");
});

test("medición espacial calcula perímetro y cobertura oficial distrital y comunal", { timeout: 45000 }, async () => {
  const endpoint = "/territorio/superficie";
  const wide = rectangle(-71.03, -34.63, -70.70, -34.14);
  const data = await spatialPost(environment, endpoint, [wide]);
  assert.ok(data.perimetroMetros > 160000 && data.perimetroMetros < 180000);
  assert.ok(data.comunas.length > 10 && data.distritos.length > 10);
  assert.match(data.fuenteDistrital.titulo, /Censo 2024/);
  assert.equal(data.seleccionM2, data.cubiertaM2 + data.fueraM2);
  for (const row of [...data.comunas, ...data.distritos]) {
    assert.ok(row.porcentajeCobertura >= 0 && row.porcentajeCobertura <= 100);
    if (row.relacion === "total") assert.equal(row.porcentajeCobertura, 100);
    if (row.relacion === "borde") assert.equal(row.metrosCuadrados, 0);
  }
  const outside = await spatialPost(environment, endpoint, [rectangle(-71.02,-35.50,-70.98,-35.46)]);
  assert.equal(outside.cubiertaM2, 0);
  assert.deepEqual(outside.distritos, []);
  for (const kind of ["district", "commune"]) {
    const { west, south, north } = await environment.officialBounds(kind);
    const edge = await spatialPost(environment, endpoint, [rectangle(west - .01, south, west, north)]);
    const row = kind === "district" ? edge.distritos.find(({ codigo }) => codigo === "630101")
      : edge.comunas.find(({ cut }) => cut === "06301");
    assert.equal(row.relacion, "borde");
    assert.equal(row.metrosCuadrados, 0);
    assert.equal(row.porcentajeCobertura, 0);
  }
});

test("comparar polígonos conserva resultados individuales y deduplica la unión", { timeout: 45000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  const endpoint = "/dashboard/comparacion-territorial?anio=2098";
  const result = await spatialPost(site, endpoint, [westernFunding, easternFunding]);
  assert.equal(result.individuales.length, 2);
  assert.deepEqual(result.individuales.map(({ financiamiento }) => financiamiento.asignado), ["70", "80"]);
  assert.deepEqual(result.individuales.map(({ financiamiento }) => financiamiento.independientes), ["11", "11"]);
  assert.equal(result.conjunto.financiamiento.independientes, "11");
  assert.equal(result.conjunto.financiamiento.asignado, "150");
  assert.equal(result.conjunto.areas.find(({ clave }) => clave === "2").cantidad, 5);
  const { compartidaM2, exclusivaPrimeraM2, exclusivaSegundaM2, unionM2, porcentajeSuperposicion } = result.par;
  assert.ok(compartidaM2 > 0 && exclusivaPrimeraM2 > 0 && exclusivaSegundaM2 > 0);
  assert.equal(unionM2, result.conjunto.superficieM2);
  assert.ok(Math.abs(unionM2 - compartidaM2 - exclusivaPrimeraM2 - exclusivaSegundaM2) < 1);
  assert.equal(porcentajeSuperposicion, 100 * compartidaM2 / unionM2);
  const inside = rectangle(-71.003, -34.59, -70.998, -34.58);
  const separate = rectangle(-70.98, -34.59, -70.975, -34.58);
  assert.equal((await spatialPost(site, endpoint, [westernFunding, inside])).par.exclusivaSegundaM2, 0);
  assert.equal((await spatialPost(site, endpoint, [westernFunding, separate])).par.porcentajeSuperposicion, 0);
  const touching = rectangle(-70.988, -34.594, -70.982, -34.577);
  assert.equal((await spatialPost(site, endpoint, [westernFunding, touching])).par.compartidaM2, 0);
  const three = await spatialPost(site, endpoint, [westernFunding, easternFunding, inside]);
  assert.equal(three.individuales.length, 3);
  assert.equal(three.par, null);
  assert.deepEqual(three.conjunto.financiamiento, result.conjunto.financiamiento);
});

test("Mapa, Dashboard y Reportes conservan la comparación en escritorio y móvil", { timeout: 65000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await logIn(browser, "consultor", "/", site);
  await browser.waitForText("Cerrar sesión");
  const shapes = { nextId: 3, zones: [westernFunding, easternFunding].map((geometry, index) => ({
    id: `zona-${index + 1}`, nombre: index ? "Oriente" : "Poniente", geometry,
  })) };
  await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(shapes))})`);
  await navigate(browser, "/mapa?modo=analizar&analisis=zona-1,zona-2&anio=2098", site.origin);
  await browser.waitForText("Comparar polígonos");
  await clickText(browser, ".spatial-analysis-modes button", "Comparar polígonos");
  await browser.waitForText("Porcentaje de la unión que comparten");
  const results = () => browser.evaluate(`[...document.querySelectorAll(".spatial-comparison tbody")].slice(0,2)
    .map((body) => [...body.rows].map((row) => [...row.cells].map((cell) => cell.textContent.trim())))`);
  const mapResult = await results();
  assert.deepEqual(mapResult[0].at(-1).slice(-2), ["3", "2"]);
  assert.deepEqual(mapResult[1].at(-1), ["Unión de las superficies", "$170", "$150", "$150", "$20", "88,2 %", "$150", "$11"]);
  await waitFor(() => browser.evaluate(`["#176b69","#965d22"].every((color) => Boolean(document.querySelector('.leaflet-overlay-pane path[stroke="' + color + '"]')))`),
    "Los colores de los polígonos no distinguen la comparación");
  const followLink = (text) => waitFor(() => browser.evaluate(`(() => {
    const link = [...document.querySelectorAll("a")].find((item) =>
      item.textContent.trim() === ${JSON.stringify(text)} && item.getClientRects().length > 0);
    if (!link) return false;
    link.click();
    return true;
  })()`), `No apareció el enlace ${text}`);
  await followLink("Analizar en Dashboard");
  const expectComparison = (pathname, title) => waitFor(() => browser.evaluate(`(() => {
    if (location.pathname !== ${JSON.stringify(pathname)}) return false;
    const pages = document.querySelectorAll('.territorial-workspace, [aria-label="Análisis de inversiones por superficie"]');
    const page = [...pages].find((element) => element.getClientRects().length > 0
      && element.querySelector("h1")?.textContent === ${JSON.stringify(title)});
    const tables = page?.querySelectorAll(".spatial-comparison tbody");
    if (!tables || tables.length < 2) return false;
    return [...tables].slice(0, 2).map((body) => [...body.rows]
      .map((row) => [...row.cells].map((cell) => cell.textContent.trim())));
  })()`), `No se cargaron los resultados comparativos en ${title}`);
  assert.deepEqual(await expectComparison("/dashboard", "Dashboard"), mapResult);
  await setField(browser, "select[name=periodicidad]", "mensual");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("select[name=mes]"))'), "No apareció el mes");
  await setField(browser, "select[name=mes]", "2");
  await browser.waitForText("No hay inversiones con ubicación verificada para el período");
  await setField(browser, "select[name=periodicidad]", "trimestral");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("select[name=trimestre]"))'), "No apareció el trimestre");
  await browser.waitForText("88,2 %");
  assert.deepEqual(await expectComparison("/dashboard", "Dashboard"), mapResult);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await followLink("Consultar en Reportes");
  assert.deepEqual(await expectComparison("/reportes", "Reportes"), mapResult);
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await followLink("Volver al mapa");
  assert.deepEqual(await expectComparison("/mapa", "Mapa territorial"), mapResult);
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("trimestre")'), "1");
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await clickText(browser, ".spatial-analysis-modes button", "Análisis conjunto");
  await browser.waitForText("Financiamiento de los proyectos seleccionados");
  assert.match(await browser.evaluate('document.querySelector(\'[aria-label="Resultados de inversión espacial"]\').innerText'), /\$170/);
});

const polygonsPath = "/poligonos-personalizados";

function polygonApi(site) {
  async function call(path, { method = "GET", token, body } = {}) {
    const response = await fetch(new URL("/api" + path, site.origin), {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { "Content-Type": "application/json" }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  async function login(role) {
    const response = await call("/auth/login", { method: "POST",
      body: { email: `${role}@fixtures.invalid`, password: site.password } });
    assert.equal(response.status, 200);
    return response.body.data.token;
  }
  return { call, login };
}

async function captureMap(browser, name) {
  if (!process.env.SIGAT_MAP_CAPTURES) return;
  await waitFor(() => browser.evaluate('!document.querySelector(".leaflet-pan-anim, .leaflet-zoom-anim")'), "El mapa no se estabilizó");
  const clip = await browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    const { x, y, width, height } = map.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY, width, height, scale: 1 };
  })()`);
  const { data } = await browser.send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
  await writeFile(join(process.env.SIGAT_MAP_CAPTURES, name + ".png"), Buffer.from(data, "base64"));
}

test("Chrome distingue las áreas de cada polígono sin alterar las superficies ni repetir consultas", { timeout: 120000 }, async (t) => {
  const site = await entorno(t);
  const { call, login } = polygonApi(site);
  const areas = (await call("/areas")).body.data;
  await site.seedVerifiedResources(areas.map((area, index) => ({
    nombre: "Inversión " + index, zona: null, monto: 10, areaId: area.id, subareaId: area.subareas[0].id,
    coordinates: index < 3 ? [-71.001, -34.584] : index === 3 ? [-70.991, -34.585] : [-70.984, -34.581],
  })));
  const browser = await openChrome(t);
  const resize = (mobile) => browser.send("Emulation.setDeviceMetricsOverride",
    { width: mobile ? 390 : 1440, height: mobile ? 844 : 1000, deviceScaleFactor: 1, mobile });
  await resize(false);
  await enableDrawing(browser, site);
  await navigate(browser, "/mapa?modo=analizar", site.origin);
  await browser.waitForText("Dibujar polígono");
  const wide = { type: "Polygon", coordinates: [[[-71.15,-34.65],[-71.05,-34.71],[-70.89,-34.67],
    [-70.83,-34.56],[-70.96,-34.47],[-71.10,-34.50],[-71.15,-34.65]]] };
  const show = async (geometries, extra = "") => {
    const zones = geometries.map((geometry, i) => ({ id: "zona-" + (i + 1), nombre: "Zona " + (i + 1), geometry }));
    const stored = JSON.stringify({ zones, nextId: zones.length + 1 });
    await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(stored)})`);
    await navigate(browser, "/mapa?modo=analizar&anio=2098&analisis=" + zones.map((z) => z.id).join(",") + extra, site.origin);
    await browser.waitForText("Encuadrar");
    await waitFor(() => browser.evaluate('Boolean(document.querySelector(".territorial-commune"))'), "Límites comunales");
    await clickText(browser, ".analysis-zone-list button", "Encuadrar");
    await waitFor(() => browser.evaluate('document.querySelector(".territorial-drawn-area")?.getBoundingClientRect().width > 100'),
      "No se encuadró la superficie");
  };
  const check = async (count) => {
    await waitFor(() => browser.evaluate(`[...document.querySelectorAll(".polygon-area-symbol")]
      .reduce((total, el) => total + (el.dataset.more ? Number(el.dataset.more) : 1), 0) === ${count}`),
    "Cantidad incorrecta de áreas: " + count);
    const fills = await browser.evaluate('[...document.querySelectorAll(".polygon-area-fills use")].map((el) => el.getAttribute("fill"))');
    assert.ok(fills.every((fill) => !fill.startsWith("url(")));
    assert.ok(await browser.evaluate('document.querySelectorAll(".polygon-area-symbol").length') <= 3 * Math.max(1, fills.length));
    const badges = await browser.evaluate(`[...document.querySelectorAll(".polygon-area-symbol")].map((el) => {
      const { left, right, top, bottom, width } = el.getBoundingClientRect();
      return { id: +el.dataset.area, more: Boolean(el.dataset.more), left, right, top, bottom, width,
        color: el.firstChild.style?.getPropertyValue("--area-color"),
        icon: el.querySelector("svg")?.getAttribute("class"), events: getComputedStyle(el).pointerEvents };
    })`);
    for (const [i, item] of badges.entries()) {
      assert.equal(item.events, "none");
      assert.ok(item.width >= 18);
      for (const other of badges.slice(0, i)) assert.ok(item.right <= other.left || item.left >= other.right
        || item.bottom <= other.top || item.top >= other.bottom);
      if (item.more) continue;
      const area = areas.find((a) => a.id === item.id);
      assert.equal(item.color, area.color);
      assert.ok(item.icon.includes("lucide-" + area.icono.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()));
    }
    return badges.filter((item) => !item.more).map((item) => item.id);
  };
  const requests = () => browser.evaluate('performance.getEntriesByType("resource").filter(r => r.name.includes("/dashboard/analisis-territorial")).length');
  const measure = () => spatialPost(site, "/territorio/superficie", [wide]);
  const before = await measure();
  await show([wide]);
  assert.deepEqual(await check(8), areas.slice(0, 2).map((area) => area.id));
  await captureMap(browser, "ocho-areas");
  const initial = await requests();
  const path = () => browser.evaluate('document.querySelector(".polygon-area-fills path").getAttribute("d")');
  const original = await path();
  await browser.evaluate('document.querySelector(".leaflet-control-zoom-in").click()');
  await waitFor(async () => (await path()) !== original, "Faltó reproyectar los iconos");
  const zoomed = await path();
  const { x, y } = await browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    map.scrollIntoView({ block: "center", behavior: "instant" });
    const r = map.getBoundingClientRect();
    return { x: r.x + r.width * .4, y: r.y + r.height * .6 };
  })()`);
  const drag = (type, dx, buttons) => browser.send("Input.dispatchMouseEvent",
    { type, x: x + dx, y, button: "left", buttons, clickCount: 1 });
  await drag("mouseMoved", 0, 0);
  await drag("mousePressed", 0, 1);
  for (const dx of [10, 24, 48, 65]) {
    await drag("mouseMoved", dx, 1);
    await pause(35);
  }
  await drag("mouseReleased", 65, 0);
  await waitFor(async () => (await path()) !== zoomed, "No se desplazó el mapa");
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
  await waitFor(() => browser.evaluate('!document.querySelector(".leaflet-pan-anim")'), "No terminó el arrastre");
  await check(8);
  for (const index of [4, 5]) {
    const toggle = () => browser.evaluate(`document.querySelectorAll(".map-layer-options input")[${index}].click()`);
    await toggle();
    await check(0);
    await toggle();
    await check(8);
  }
  assert.equal(initial, 1);
  assert.equal(await requests(), initial);
  await clickText(browser, ".analysis-zone-list button", "Encuadrar");
  await waitFor(async () => (await path()) === original, "No se recuperó el encuadre inicial");
  const field = (name, value) => setField(browser, ".territorial-analysis select[name=" + name + "]", value);
  await field("area", "3");
  assert.deepEqual(await check(1), [3]);
  await captureMap(browser, "una-area");
  await field("subarea", "salud-mental");
  await browser.waitForText("No hay inversiones con ubicación verificada");
  await check(0);
  assert.equal(await browser.evaluate('document.querySelector(".territorial-drawn-area").getAttribute("fill-opacity")'), "0.33");
  await captureMap(browser, "sin-inversiones");
  await field("subarea", "salud-atencion");
  await check(1);
  await field("area", "");
  await check(8);
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).has("subarea")'), false);
  const after = await measure();
  assert.deepEqual([before.seleccionM2, before.perimetroMetros], [after.seleccionM2, after.perimetroMetros]);
  await show([westernFunding, easternFunding]);
  await check(9);
  await browser.evaluate('document.querySelector(".leaflet-control-zoom-out").click()');
  await waitFor(() => browser.evaluate('document.querySelector(".territorial-drawn-area").getBoundingClientRect().width < 300'), "Faltó alejar el mapa");
  await check(9);
  await captureMap(browser, "superpuestos");
  await clickText(browser, ".spatial-analysis-modes button", "Comparar polígonos");
  await browser.waitForText("Porcentaje de la unión que comparten");
  await check(9);
  await show([wide, wide]);
  await check(8);
  assert.equal(await browser.evaluate('document.querySelectorAll(".territorial-drawn-area").length'), 2);
  await captureMap(browser, "coincidentes");
  await resize(true);
  await waitFor(() => browser.evaluate('document.querySelector(".polygon-area-fills")?.width.baseVal.value < 390'), "Vista móvil");
  await clickText(browser, ".analysis-zone-list button", "Encuadrar");
  await waitFor(() => browser.evaluate('document.querySelector(".territorial-drawn-area").getBoundingClientRect().width < 350'),
    "No se ajustó la vista móvil");
  await check(8);
  await captureMap(browser, "movil");
  await resize(false);
  await show([wide]);
  await check(8);
  await clickText(browser, ".polygon-controls button", "Editar polígono enfocado");
  await waitFor(() => browser.evaluate('getComputedStyle(document.querySelector(".polygon-area-overlay")).visibility === "hidden"'),
    "El borrador conserva un resultado obsoleto");
  await clickText(browser, ".polygon-controls button", "Cancelar edición");
  await browser.evaluate('document.querySelector(\'[aria-label="Eliminar Zona 1"]\').click()');
  await check(0);
  const token = await login("consultor");
  const input = { id: randomUUID(), nombre: "Área guardada", descripcion: "Prueba", color: "#557799", transparencia: 65, geometry: wide };
  assert.equal((await call(polygonsPath, { method: "POST", token, body: input })).status, 201);
  await logIn(browser, "consultor", "/mapa?modo=analizar&anio=2098&analisis=guardado-" + input.id, site);
  await browser.waitForText("Encuadrar");
  await clickText(browser, ".analysis-zone-list button", "Encuadrar");
  await check(8);
  assert.equal(await browser.evaluate('document.querySelector(".territorial-drawn-area").getAttribute("fill")'), input.color);
  await captureMap(browser, "guardado");
  await navigate(browser, "/mapa?municipio=06301&anio=2098", site.origin);
  await browser.waitForText("Analizar límite comunal");
  await clickText(browser, ".map-official-action", "Analizar límite comunal");
  await browser.waitForText("Encuadrar");
  await clickText(browser, ".analysis-zone-list button", "Encuadrar");
  await waitFor(() => browser.evaluate('document.querySelector(".territorial-official-surface")?.getBoundingClientRect().width > 150'),
    "Falta el límite comunal");
  await check(8);
  await captureMap(browser, "comuna");
  assert.deepEqual(browser.exceptions, []);
});

test("la API de polígonos aplica propiedad, versión y validación PostGIS", { timeout: 50000 }, async (t) => {
  const site = await entorno(t);
  const { call, login } = polygonApi(site);
  const [staff, reader, admin] = await Promise.all(["funcionario", "consultor", "admin"].map(login));
  const input = { id: randomUUID(), nombre: "Zona de dos comunas", descripcion: "Cobertura regional",
    color: "#557799", transparencia: 33, geometry: rectangle(-71.03,-34.63,-70.70,-34.14) };
  assert.equal((await call(polygonsPath, { method: "POST", body: input })).status, 401);
  assert.equal((await call(polygonsPath, { method: "POST", token: reader,
    body: { ...input, propietario_id: randomUUID() } })).status, 400);
  const first = await call(polygonsPath, { method: "POST", token: staff, body: input });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.nombre, input.nombre);
  assert.equal(first.body.data.version, 1);
  assert.deepEqual((await call(polygonsPath, { method: "POST", token: staff, body: input })).body, first.body);
  assert.equal((await call(polygonsPath, { token: reader })).body.data.length, 0);
  assert.equal((await call(`${polygonsPath}?ids=${input.id}`, { token: reader })).body.data.length, 0);
  const path = `${polygonsPath}/${input.id}`;
  assert.equal((await call(path, { token: reader })).status, 404);
  assert.equal((await call(path, { method: "PATCH", token: reader, body: { version: 1, nombre: "Ajeno" } })).status, 404);
  assert.equal((await call(path + "?version=1", { method: "DELETE", token: reader })).status, 404);
  assert.equal((await call(path, { token: admin })).body.data.propietario.id, first.body.data.propietario.id);
  const measured = await spatialPost(site, "/territorio/superficie", [first.body.data.geometry]);
  assert.ok(measured.comunas.length > 1 && measured.distritos.length > 1);
  const invalid = { type: "Polygon", coordinates: [[[-71.01,-34.60],[-70.97,-34.56],[-71.01,-34.56],[-70.98,-34.60],[-71.01,-34.60]]] };
  assert.equal((await call(path, { method: "PATCH", token: admin, body: { version: 1, geometry: invalid } })).status, 422);
  const updated = await call(path, { method: "PATCH", token: admin, body: { version: 1,
    nombre: "Polígono revisado", descripcion: null, transparencia: 24, geometry: westernFunding } });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.data.version, 2);
  assert.equal(updated.body.data.propietario.id, first.body.data.propietario.id);
  assert.deepEqual(updated.body.data.geometry, westernFunding);
  assert.equal((await call(path, { method: "PATCH", token: staff, body: { version: 1, nombre: "Anterior" } })).status, 409);
  assert.equal((await call(path + "?version=1", { method: "DELETE", token: admin })).status, 409);
  const owned = await call(polygonsPath, { method: "POST", token: reader, body: { ...input, id: randomUUID() } });
  assert.equal(owned.status, 201);
  assert.equal((await call(polygonsPath, { token: admin })).body.data.length, 2);
  await call("/auth/logout", { method: "POST", token: staff });
  assert.equal((await call(path, { token: staff })).status, 401);
  assert.equal((await call(path, { token: await login("funcionario") })).body.data.nombre, "Polígono revisado");
  assert.equal((await call(path + "?version=2", { method: "DELETE", token: admin })).status, 200);
  assert.equal((await call(path, { token: admin })).status, 404);
});

test("Chrome recupera, edita, compara y administra polígonos guardados sin perder el flujo temporal", { timeout: 95000 }, async (t) => {
  const site = await entorno(t);
  const browser = await openChrome(t);
  const otherDevice = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await logIn(browser, "consultor", "/mapa?modo=analizar", site);
  await browser.waitForText("Cerrar sesión");
  const map = await polygonMap(browser, { site, signedIn: true });
  await map.draw([[.37,.41],[.53,.42],[.49,.56]]);
  await clickText(browser, ".analysis-zone-list button", "Guardar");
  await browser.waitForText("Guardar polígono temporal");
  await setField(browser, "dialog input[type=text], dialog input:not([type])", "Polígono persistente");
  await setField(browser, "dialog textarea", "Descripción de comprobación");
  await setField(browser, "dialog input[type=color]", "#557799");
  await setField(browser, "dialog input[type=range]", "35");
  await clickText(browser, "dialog button", "Guardar polígono temporal");
  await browser.waitForText("Polígono guardado.");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(\'[aria-label="Retirar Polígono persistente del mapa"]\'))'), "No se cargó la superficie guardada");
  assert.equal((await map.zones()).length, 0);
  const { call, login } = polygonApi(site);
  const token = await login("consultor");
  const [record] = (await call(polygonsPath, { token })).body.data;
  const path = `${polygonsPath}/${record.id}`;
  assert.equal(record.descripcion, "Descripción de comprobación");
  assert.equal(record.color, "#557799");
  assert.equal(record.transparencia, 35);

  const edit = async () => {
    await waitFor(() => browser.evaluate(`[...document.querySelectorAll(".polygon-controls button")]
      .some((button) => button.textContent === "Editar polígono enfocado" && !button.disabled)`), "No quedó un polígono guardado enfocado");
    await clickText(browser, ".polygon-controls button", "Editar polígono enfocado");
  };
  const addVertex = async () => {
    await waitFor(() => browser.evaluate('Boolean(document.querySelector(".marker-icon-middle"))'), "No apareció el control de inserción");
    await browser.evaluate('document.querySelector(".marker-icon-middle").click()');
    await browser.waitForText("Geometría sin guardar.");
  };
  await edit();
  await addVertex();
  const cancel = clickText(browser, ".polygon-controls button", "Cancelar edición");
  await waitFor(() => browser.send("Page.handleJavaScriptDialog", { accept: true }).then(() => true, () => false),
    "No se pidió confirmar el descarte de la geometría");
  await cancel;
  assert.equal((await call(path, { token })).body.data.version, 1);

  await edit();
  await addVertex();
  await clickText(browser, ".polygon-controls button", "Confirmar edición");
  await browser.waitForText("Geometría guardada.");
  const stored = (await call(path, { token })).body.data;
  assert.equal(stored.version, 2);
  assert.equal(stored.geometry.coordinates[0].length, 5);
  await clickText(browser, "button", "Cerrar sesión");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector("#login-email"))'), "Al salir debe mostrarse el inicio de sesión");

  await otherDevice.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await logIn(otherDevice, "consultor", "/mapa?modo=analizar", site);
  await otherDevice.waitForText("Polígonos guardados");
  await clickText(otherDevice, ".saved-polygon-library summary", "Polígonos guardados");
  await otherDevice.waitForText("Polígono persistente");
  await setField(otherDevice, ".saved-polygon-library input[type=search]", "inexistente");
  await otherDevice.waitForText("No hay polígonos que coincidan");
  await setField(otherDevice, ".saved-polygon-library input[type=search]", "persistente");
  await clickText(otherDevice, ".saved-polygon-library button", "Cargar");
  await waitFor(() => otherDevice.evaluate('Boolean(document.querySelector(\'[aria-label="Retirar Polígono persistente del mapa"]\'))'), "No se recuperó en el segundo dispositivo");
  await clickText(otherDevice, ".saved-polygon-library button", "Propiedades");
  await setField(otherDevice, "dialog input[type=text], dialog input:not([type])", "Polígono renombrado");
  await clickText(otherDevice, "dialog button", "Editar propiedades");
  await setField(otherDevice, ".saved-polygon-library input[type=search]", "renombrado");
  await otherDevice.waitForText("Polígono renombrado");
  await clickText(otherDevice, ".saved-polygon-library button", "Duplicar");
  await setField(otherDevice, "dialog input[type=text], dialog input:not([type])", "Polígono duplicado");
  await clickText(otherDevice, "dialog button", "Duplicar polígono");
  await setField(otherDevice, ".saved-polygon-library input[type=search]", "duplicado");
  await otherDevice.waitForText("Polígono duplicado");
  await clickText(otherDevice, ".saved-polygon-library button", "Eliminar");
  await otherDevice.waitForText("Eliminar polígono guardado");
  await clickText(otherDevice, "dialog button", "Eliminar permanentemente");
  await otherDevice.waitForText("Polígono eliminado.");
  assert.equal((await call(polygonsPath, { token })).body.data.length, 1);
  await otherDevice.evaluate('document.querySelector(\'[aria-label="Retirar Polígono renombrado del mapa"]\').click()');
  assert.equal((await call(polygonsPath, { token })).body.data.length, 1);

  const state = { nextId: 2, zones: [{ id: "zona-1", nombre: "Temporal de comparación", geometry: westernFunding }] };
  await otherDevice.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(state))})`);
  const mixed = `analisis=zona-1,guardado-${record.id}&compararSuperficies=1`;
  await navigate(otherDevice, "/mapa?modo=analizar&" + mixed, site.origin);
  await otherDevice.waitForText("Porcentaje de la unión que comparten");
  await clickText(otherDevice, "a", "Analizar en Dashboard");
  await waitFor(() => otherDevice.evaluate(`location.pathname === "/dashboard" && Boolean(document.querySelector('[aria-label="Análisis de inversiones por superficie"] .spatial-comparison'))`), "No se cargó la comparación en Dashboard");
  await clickText(otherDevice, "a", "Consultar en Reportes");
  await waitFor(() => otherDevice.evaluate(`location.pathname === "/reportes" && Boolean(document.querySelector('[aria-label="Análisis de inversiones por superficie"] .spatial-comparison'))`), "No se cargó la comparación en Reportes");
  await otherDevice.waitForText("Polígono renombrado");
  await otherDevice.waitForText("Temporal de comparación");
  await otherDevice.waitForText("Porcentaje de la unión que comparten");
  assert.ok(await otherDevice.evaluate("document.documentElement.scrollWidth <= innerWidth"));
});

test("Chrome muestra, selecciona y encuadra distritos oficiales sin salir del mapa", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await browser.open("06301");
  await browser.waitForText("Capas");
  await clickText(browser, ".map-layer-control summary", "Capas");
  await browser.evaluate(`[...document.querySelectorAll(".map-layer-options label")].find((label) => label.textContent.trim() === "Distritos 2024").querySelector("input").click()`);
  await waitFor(() => browser.evaluate('document.querySelectorAll(".map-district-panel [role=option]").length > 2'), "No se cargaron los distritos de San Fernando");
  const labels = () => browser.evaluate('[...document.querySelectorAll(".territorial-district-label")].map((entry) => entry.textContent.trim())');
  assert.ok((await waitFor(async () => { const rows = await labels(); return rows.length > 1 && rows; }, "No se rotularon los distritos")).length > 1);
  const picker = ".map-district-panel .territorial-select";
  const district = await browser.evaluate(`(() => {
    const option = document.querySelector("${picker} [role=option]");
    return { code: option.querySelector("small").textContent, name: option.querySelector("span").textContent };
  })()`);
  await chooseTerritory(browser, picker, district.code);
  await browser.waitForText("Encuadrar distrito");
  assert.ok((await labels()).includes(district.name));
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector('.territorial-district[stroke="#713c0e"]'))`), "No apareció el límite distrital destacado");
  await clickText(browser, ".map-district-panel button", "Encuadrar distrito");
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("distrito")'), district.code);
  await browser.select("06201");
  await waitFor(() => browser.evaluate('document.querySelector(".map-district-panel label")?.textContent.includes("Pichilemu")'), "No se actualizaron los distritos de la comuna");
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("distrito")'), null);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome ajusta un vértice a un límite distrital solo con la asistencia activada", { timeout: 45000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await enableDrawing(browser);
  await navigate(browser, "/mapa?modo=analizar&municipio=06301&distrito=630101");
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector('.territorial-district[stroke="#713c0e"]'))`), "No se dibujó el distrito seleccionado");
  const start = () => clickText(browser, ".polygon-controls button", "Dibujar polígono");
  const cancel = () => clickText(browser, ".polygon-controls button", "Cancelar dibujo");
  await start();
  const clickAtBoundary = await browser.evaluate(`(() => {
    const map = document.querySelector(".regional-leaflet-map");
    map.scrollIntoView({ block: "center" });
    const path = map.querySelector('.territorial-district[stroke="#713c0e"]');
    const bounds = map.getBoundingClientRect();
    const matrix = path.getScreenCTM();
    for (let offset = 20; offset < path.getTotalLength() - 20; offset += 5) {
      const a = path.getPointAtLength(offset - 8);
      const b = path.getPointAtLength(offset + 8);
      const center = path.getPointAtLength(offset);
      const dx = b.x - a.x, dy = b.y - a.y;
      const size = Math.hypot(dx, dy);
      if (size < 15.9) continue;
      const pixel = new DOMPoint(center.x - 7 * dy / size, center.y + 7 * dx / size).matrixTransform(matrix);
      if (pixel.x > bounds.left + 32 && pixel.x < bounds.right - 32 &&
          pixel.y > Math.max(20, bounds.top + 32) && pixel.y < Math.min(innerHeight - 20, bounds.bottom - 32)
          && !document.elementFromPoint(pixel.x, pixel.y)?.closest(".leaflet-control")) return { x: pixel.x, y: pixel.y };
    }
  })()`);
  assert.ok(clickAtBoundary, "No se encontró un tramo distrital visible");
  async function placeVertex() {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await browser.send("Input.dispatchMouseEvent", { type, ...clickAtBoundary, button: "left", clickCount: 1 });
    }
    await browser.waitForText("Dibujo · 1 vértice");
    return browser.evaluate(`(() => {
      const vertex = document.querySelector(".marker-icon:not(.cursor-marker)");
      const r = vertex.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
  }
  const free = await placeVertex();
  await cancel();
  await browser.evaluate(`[...document.querySelectorAll(".polygon-snap")].find((label) =>
    label.textContent.trim() === "Ajustar a límites oficiales").querySelector("input").click()`);
  await start();
  const snapped = await placeVertex();
  assert.ok(Math.hypot(free[0] - snapped[0], free[1] - snapped[1]) >= 3, "La asistencia no ajustó el vértice");
  await cancel();
  assert.deepEqual(browser.exceptions, []);
});

test("PostGIS mide y compara referencias oficiales sin recortar la geometría", { timeout: 45000 }, async () => {
  const comuna = { comuna: "06301" };
  const distrito = { distrito: "630101" };
  const selected = await spatialPost(environment, "/territorio/superficie", [comuna]);
  assert.equal(selected.comunas.find(({ cut }) => cut === comuna.comuna).porcentajeCobertura, 100);
  const district = await spatialPost(environment, "/territorio/superficie", [distrito]);
  assert.equal(district.distritos.find(({ codigo }) => codigo === distrito.distrito).porcentajeCobertura, 100);
  const results = await spatialPost(environment, "/dashboard/comparacion-territorial", [comuna, distrito]);
  assert.ok(results.individuales[0].superficieM2 > results.individuales[1].superficieM2);
  assert.ok(results.par.compartidaM2 > 0);
  const mixed = await spatialPost(environment, "/dashboard/analisis-territorial", [distrito, westernFunding]);
  assert.equal(typeof mixed.financiamiento.presupuesto, "string");
  const invalidReference = async (geometry) => {
    const response = await fetch(new URL("/api/territorio/superficie", origin), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ geometry }),
    });
    return response.status;
  };
  assert.equal(await invalidReference({ distrito: "699999" }), 422);
  assert.equal(await invalidReference({ ...comuna, ...distrito }), 400);
});

test("Chrome incorpora comunas y distritos oficiales al análisis y conserva sus referencias", { timeout: 55000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await navigate(browser, "/mapa?municipio=06301&distrito=630101");
  await browser.waitForText("Analizar límite distrital");
  await clickText(browser, ".map-district-panel button", "Analizar límite distrital");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".territorial-official-surface"))'), "No se mostró la geometría oficial");
  await browser.waitForText("Fuente cartográfica");
  await clickText(browser, ".map-official-action", "Analizar límite comunal");
  await browser.waitForText("Comparar polígonos");
  await clickText(browser, ".spatial-analysis-modes button", "Comparar polígonos");
  await browser.waitForText("Porcentaje de la unión que comparten");
  const ids = await browser.evaluate('new URLSearchParams(location.search).get("analisis")');
  assert.equal(ids, "oficial-distrito-630101,oficial-comuna-06301");
  const store = await browser.evaluate('JSON.parse(sessionStorage.getItem("sigat.temporary-territories.v1")).zones');
  assert.deepEqual(store.map(({ official }) => official), [{ distrito: "630101" }, { comuna: "06301" }]);
  assert.ok(store.every((zone) => !Object.hasOwn(zone, "geometry")));
  await clickText(browser, "a", "Analizar en Dashboard");
  await waitFor(() => browser.evaluate('location.pathname === "/dashboard" && Boolean(document.querySelector(".sigat-dashboard .spatial-comparison"))'), "No se recuperó el análisis oficial en Dashboard");
  await navigate(browser, "/mapa?modo=analizar&analisis=" + ids + "&compararSuperficies=1");
  await browser.waitForText("Porcentaje de la unión que comparten");
  await waitFor(() => browser.evaluate('document.querySelectorAll(".territorial-official-surface").length === 2'), "No se recuperaron ambas geometrías desde sus códigos");
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome dibuja rectángulos y círculos medibles en escritorio y móvil", { timeout: 55000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const desktop = await polygonMap(browser);
  const control = (label) => clickText(browser, ".polygon-controls button", label);
  await control("Dibujar rectángulo");
  await desktop.clickPoint(.38,.41);
  await desktop.clickPoint(.52,.55);
  const rectangleZone = await waitFor(async () => (await desktop.zones()).find(({ nombre }) => nombre === "Rectángulo temporal 1"), "No se guardó el rectángulo");
  assert.equal(rectangleZone.geometry.coordinates[0].length, 5);
  assert.ok((await spatialPost(environment, "/territorio/superficie", [rectangleZone.geometry])).perimetroMetros > 0);

  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const mobile = await polygonMap(browser, { touch: true });
  await control("Dibujar círculo");
  await mobile.clickPoint(.48,.47);
  await mobile.clickPoint(.57,.49);
  const circle = await waitFor(async () => (await mobile.zones()).find(({ nombre }) => nombre === "Círculo temporal 2"), "No se guardó el círculo en móvil");
  assert.equal(circle.geometry.coordinates[0].length, 129);
  assert.ok((await spatialPost(environment, "/territorio/superficie", [circle.geometry])).seleccionM2 > 0);
  await control("Editar polígono enfocado");
  await browser.waitForText("Edición de vértices");
  await control("Cancelar edición");
  await control("Dibujar rectángulo");
  await mobile.clickPoint(.41,.43);
  await control("Cancelar dibujo");
  assert.deepEqual(await mobile.zones(), [rectangleZone, circle]);
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome controla las capas sin perder selecciones ni trazados", { timeout: 55000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await navigate(browser, "/mapa?municipio=06301&distrito=630101");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".territorial-district-label"))'), "No se cargó la capa inicial");
  await clickText(browser, ".map-layer-control summary", "Capas");
  const toggle = (name) => browser.evaluate(`[...document.querySelectorAll(".map-layer-options label")]
    .find((label) => label.textContent.trim() === ${JSON.stringify(name)}).querySelector("input").click()`);
  await toggle("Límites comunales");
  const visibility = (selector) => browser.evaluate(`(() => {
    const path = document.querySelector(${JSON.stringify(selector)});
    return path && getComputedStyle(path).visibility;
  })()`);
  await waitFor(async () => await visibility(".territorial-commune") === "hidden", "La capa comunal siguió visible");
  await toggle("Distritos 2024");
  await waitFor(() => browser.evaluate('!document.querySelector(".territorial-district-label")'), "Los nombres distritales siguieron visibles");
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("distrito")'), "630101");
  await toggle("Distritos 2024");
  await browser.waitForText("Encuadrar distrito");
  await clickText(browser, ".map-layer-control summary", "Capas");
  const map = await polygonMap(browser);
  await map.draw([[.38,.42],[.52,.43],[.50,.56]]);
  await clickText(browser, ".map-layer-control summary", "Capas");
  await toggle("Superficies de análisis");
  await waitFor(async () => await visibility(".territorial-drawn-area") === "hidden", "El polígono no se ocultó");
  assert.equal((await map.zones()).length, 1);
  await toggle("Superficies de análisis");
  await waitFor(async () => await visibility(".territorial-drawn-area") === "visible", "El polígono no reapareció");
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome renderiza gráficos compatibles con los datos reales en Dashboard y Reportes", { timeout: 95000 }, async (t) => {
  const site = await entorno(t);
  await site.seedVerifiedResources([
    { nombre: "Asignación para el gráfico de San Fernando", monto: 9007199254740990, zona: null },
    { nombre: "Asignación complementaria de San Fernando", monto: 17, zona: null },
    { nombre: "Asignación para el gráfico de Pichilemu", monto: 110, zona: null, comunaId: "06201", coordinates: [-72,-34.38] },
    { nombre: "Asignación para el gráfico de Rancagua", monto: 120, zona: null, comunaId: "06101", coordinates: [-70.74,-34.17] },
  ]);
  await site.seedSpatialProjects([{ name: "Presupuesto de prueba para los gráficos", budget: 180, point: [-70.984,-34.582], resources: [] }]);
  const browser = await openChrome(t);
  const dashboard = ".dashboard-filters";
  const panel = ".sigat-dashboard .dash-panel";
  const chartSelect = `${dashboard} .investment-chart-type select`;
  const ready = (selector, type) => waitFor(() => browser.evaluate(`(() => {
    const canvas = document.querySelector(${JSON.stringify(`${selector} canvas[data-chart-mode="${type}"]`)});
    return canvas && canvas.width > 0 && canvas.height > 0;
  })()`), `Chrome no dibujó el gráfico ${type}`);
  const selectChart = async (selector, container, type) => {
    await waitFor(() => browser.evaluate(`document.querySelector(${JSON.stringify(selector)})?.querySelector('option[value="${type}"]') !== null
      && Boolean(document.querySelector(${JSON.stringify(selector)}))`), `No se ofreció el gráfico ${type}`);
    await setField(browser, selector, type);
    await ready(container, type);
  };
  // Las comunas y series de prueba se reparten entre 2027 y 2098.
  await navigate(browser, "/?vista=comuna&anio=todos", site.origin);
  await ready(panel, "barras");
  for (const type of ["horizontal", "distribucion", "dispersion", "radar"]) {
    await selectChart(chartSelect, panel, type);
  }
  assert.equal(await browser.evaluate(`Boolean(document.querySelector('${chartSelect} option[value="area"]'))`), false);
  assert.equal(await browser.evaluate(`Boolean(document.querySelector('${chartSelect} option[value="apiladas"]'))`), false);
  await selectChart(chartSelect, panel, "horizontal");
  const chartInfo = await browser.evaluate(`(async () => {
    const canvas = document.querySelector('${panel} canvas');
    const source = performance.getEntriesByType("resource").find(({ name }) => new URL(name).pathname.endsWith("/chart__js.js"));
    const chart = (await import(source.name)).Chart.getChart(canvas);
    const dataset = chart.data.datasets[0];
    const index = chart.data.labels.indexOf("San Fernando");
    const table = [...document.querySelectorAll("table")].find((table) => table.caption?.textContent === "Detalle del indicador por agrupación");
    const exactCell = [...table.tBodies[0].rows].find((row) => row.cells[0].textContent === "San Fernando").cells[1].textContent;
    return { direction: chart.options.indexAxis, tooltip: chart.options.plugins.tooltip.callbacks.label({ dataset, dataIndex: index }), exactCell };
  })()`, true);
  assert.equal(chartInfo.direction, "y");
  assert.equal(chartInfo.tooltip, chartInfo.exactCell);
  await navigate(browser, "/?vista=anual&anio=todos", site.origin);
  await ready(panel, "barras");
  for (const type of ["linea", "area", "burbujas"]) await selectChart(chartSelect, panel, type);
  await navigate(browser, "/?vista=anual&indicador=registros&anio=todos", site.origin);
  await ready(panel, "barras");
  for (const type of ["apiladas", "combinado"]) await selectChart(chartSelect, panel, type);
  await logIn(browser, "consultor", "/reportes", site);
  const report = ".report-chart-panel:first-child";
  const annual = `${report} .investment-chart-type:nth-child(2) select`;
  await ready(report, "barras");
  assert.equal(await browser.evaluate(`Boolean(document.querySelector('${annual} option[value="apiladas"]'))`), false);
  await selectChart(annual, report, "combinado");
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await setField(browser, `${report} .investment-chart-type:first-child select`, "registros");
  await selectChart(annual, report, "apiladas");
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome permite buscar, elegir con teclado y limpiar comunas y distritos en escritorio y móvil", { timeout: 50000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await navigate(browser, "/mapa");
  const box = ".municipality-picker .territorial-select";
  const input = `${box} [role="combobox"]`;
  const key = async (key, code, virtual, text) => {
    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: virtual, ...(text && { text }) });
    await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: virtual });
  };
  await waitFor(() => browser.evaluate(`document.querySelector('${input}')?.matches(":enabled")`), "No se recuperaron las 33 comunas");
  await browser.evaluate(`document.querySelector('${input}').focus()`);
  await key("ArrowDown", "ArrowDown", 40);
  assert.ok(await browser.evaluate(`document.querySelector('${input}').getAttribute("aria-activedescendant")`));
  await browser.send("Input.insertText", { text: "MaChAli 06108" });
  await waitFor(() => browser.evaluate(`document.querySelectorAll('${box} [role=option]').length === 1`), "La búsqueda por CUT y nombre no filtró");
  await key("Enter", "Enter", 13, "\r");
  await browser.waitForText("COMUNA 06108");
  assert.equal(await browser.evaluate(`document.querySelector('${input}').getAttribute("aria-expanded")`), "false");
  await browser.evaluate(`document.querySelector('${input}').click()`);
  await browser.send("Input.insertText", { text: "comuna inexistente" });
  await browser.waitForText("Sin coincidencias");
  await browser.evaluate(`document.querySelector('${box} [aria-label="Limpiar búsqueda"]').click()`);
  assert.equal(await browser.evaluate(`document.querySelectorAll('${box} [role=option]').length`), 33);
  await key("Escape", "Escape", 27);
  assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("municipio")'), "06108");

  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await navigate(browser, "/mapa?municipio=06301&distrito=630101");
  const district = ".map-district-panel .territorial-select";
  await browser.waitForText("Encuadrar distrito");
  const field = await browser.evaluate(`(() => {
    const input = document.querySelector('${district} [role=combobox]');
    input.scrollIntoView({ block: "center" });
    const r = input.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [field] });
  await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor(() => browser.evaluate(`document.querySelector('${district} [role=combobox]').getAttribute("aria-expanded") === "true"`),
    "El toque no abrió el buscador distrital");
  await browser.send("Input.insertText", { text: "0630103" });
  const point = await waitFor(() => browser.evaluate(`(() => {
    const option = document.querySelector('${district} [role=option]');
    if (!option || option.querySelector("small").textContent !== "630103") return null;
    const r = option.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    return option.contains(document.elementFromPoint(x, y)) && { x, y };
  })()`), "No apareció la opción distrital buscada");
  await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor(() => browser.evaluate('new URLSearchParams(location.search).get("distrito") === "630103"'), "El toque no aplicó el distrito");
  await browser.evaluate(`document.querySelector('${district} button[aria-label^="Quitar selección"]').click()`);
  await waitFor(() => browser.evaluate('!new URLSearchParams(location.search).has("distrito")'), "No se limpió el distrito");
  await browser.select("06201");
  await waitFor(() => browser.evaluate(`document.querySelectorAll('${district} [role=option]').length === 6`), "No se actualizaron los distritos al cambiar de comuna");
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  assert.deepEqual(browser.exceptions, []);
});

test("Chrome filtra períodos, compara el mismo mes y conserva los filtros en la URL", { timeout: 65000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  const browser = await openChrome(t);
  await logIn(browser, "consultor", "/reportes?comuna=06301&area=2", site);
  await browser.waitForText("Detalle anual");
  const change = (name, value) => setField(browser, "select[name=" + name + "]", value);
  const query = () => browser.evaluate("Object.fromEntries(new URLSearchParams(location.search))");
  await change("periodicidad", "mensual");
  await browser.waitForText("Enero de 2027");
  await browser.waitForText("Enero de 2098");
  assert.deepEqual(await query(), { comuna: "06301", area: "2", periodicidad: "mensual", anio: "2027", mes: "1" });
  const report = await browser.evaluate('fetch("/api/reportes" + location.search + "&comparar=2098").then(r=>r.json()).then(r=>r.data)', true);
  assert.equal(report.monto, "3000");
  assert.equal(report.comparacion.monto, "161");
  assert.equal(report.comparacion.financiamiento.presupuesto, "170");
  await change("mes", "2");
  await browser.waitForText("No hay inversiones para Febrero de 2027");
  assert.equal(await browser.evaluate('document.querySelectorAll(".sigat-reports canvas").length'), 0);
  await change("periodicidad", "trimestral");
  await browser.waitForText("T1 de 2027");
  assert.equal((await query()).mes, undefined);
  await change("anio", "2098");
  await browser.waitForText("Financiamiento por proyecto");
  await browser.waitForText("80 %");
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navigate(browser, "/?anio=2098&comuna=06301&area=2&periodicidad=trimestral&trimestre=1", site.origin);
  await browser.waitForText("Financiamiento por proyecto");
  assert.match(await browser.evaluate('document.querySelector(".dash-summary").innerText'), /\$161/);
  assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
  await change("trimestre", "4");
  await browser.waitForText("No hay inversiones para T4 de 2098");
  await change("periodicidad", "anual");
  await browser.waitForText("Financiamiento por proyecto");
  assert.deepEqual(await query(), { anio: "2098", comuna: "06301", area: "2" });
  assert.deepEqual(browser.exceptions, []);
});

test("al quitar la selección Dashboard y Reportes conservan y muestran los mismos filtros", { timeout: 75000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  const browser = await openChrome(t);
  const params = "provincia=063&tipo=proyectos&area=2&anio=todos";
  for (const scope of ["anio=todos", params]) {
    const analysis = await spatialPost(site, "/dashboard/analisis-territorial?" + scope, [westernFunding, easternFunding]);
    assert.equal(analysis.financiamiento.presupuesto, "170");
  }
  const query = () => browser.evaluate("Object.fromEntries(new URLSearchParams(location.search))");
  for (const path of ["/", "/reportes"]) {
    await navigate(browser, path + "?" + params + "&analisis=oficial-comuna-06301&origen=mapa&compararSuperficies=1", site.origin);
    await browser.waitForText("Quitar selección territorial");
    await clickText(browser, "button", "Quitar selección territorial");
    await browser.waitForText("Financiamiento por proyecto");
    assert.deepEqual(await query(), Object.fromEntries(new URLSearchParams(params)));
    const values = await browser.evaluate(`["provincia","tipo","anio"].map(name => document.querySelector("select[name="+name+"]").value)`);
    assert.deepEqual(values, ["063", "proyectos", ""]);
    const summary = await browser.evaluate('document.querySelector(".dash-summary, .report-indicators").innerText');
    assert.match(summary, /\$170/);
    assert.doesNotMatch(summary, /Monto asignado|Asignación ·/);
    const api = await browser.evaluate(`Promise.all(["dashboard","reportes"].map(async path =>
      (await (await fetch("/api/" + path + location.search)).json()).data))`, true);
    assert.deepEqual(api[0], api[1]);
    assert.equal(api[0].financiamiento.presupuesto, "170");
    await setField(browser, "select[name=provincia]", "062");
    await waitFor(() => browser.evaluate('!document.querySelector(".dash-summary, .report-indicators")'), "Persisten cifras de otra provincia");
    await clickText(browser, ".ws-filters button", "Limpiar filtros");
    await waitFor(() => browser.evaluate('document.querySelector("select[name=anio]")?.value === "2027"'),
      "No se restableció el año predeterminado en " + path);
    assert.equal((await query()).tipo, undefined);
    assert.equal((await query()).provincia, undefined);
  }
  assert.deepEqual(browser.exceptions, []);
});

async function downloadReport(t, browser, format) {
  const directory = await mkdtemp(join(tmpdir(), "sigat-download-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await browser.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: directory });
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".report-exports button:enabled"))'), "Exportación no disponible");
  await clickText(browser, ".report-exports button", format);
  return waitFor(async () => {
    const error = await browser.evaluate('document.querySelector(".report-exports [role=alert]")?.innerText');
    assert.ok(!error, error);
    const file = (await readdir(directory)).find((name) => name.endsWith("." + format.toLowerCase()));
    if (!file) return false;
    const content = await readFile(join(directory, file));
    // Chrome puede reservar el nombre de destino antes de completar la escritura.
    if (!content.length) return false;
    if (format === "CSV") {
      assert.equal(content.toString("utf8")[0], "\uFEFF");
      if (!content.toString("utf8").endsWith("\r\n")) return false;
    }
    if (format === "PDF") {
      assert.equal(content.subarray(0, 5).toString(), "%PDF-");
      if (!content.toString("latin1").includes("%%EOF")) return false;
    }
    return content;
  }, "No se descargó el " + format);
}

test("la subárea filtra los cuatro períodos, la unión espacial y los archivos de Reportes", { timeout: 110000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  await site.seedVerifiedResources([{ nombre: "Bancas de prueba", monto: 12345, zona: null,
    coordinates: [-70.991, -34.585], subareaId: "espacios-mobiliario" }]);
  const surfaces = [westernFunding, easternFunding];
  const selection = "anio=2098&area=2&subarea=espacios-mobiliario";
  const query = async (path) => {
    const response = await fetch(new URL("/api/" + path, site.origin));
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  for (const period of ["anual", "mensual&mes=1", "trimestral&trimestre=1", "semestral&semestre=1"]) {
    const scope = "?" + selection + "&periodicidad=" + period;
    const dashboard = await query("dashboard" + scope);
    assert.deepEqual(dashboard, await query("reportes" + scope));
    assert.equal(dashboard.cantidad, 1);
    assert.equal(dashboard.monto, "12345");
    const result = await spatialPost(site, "/dashboard/analisis-territorial" + scope, surfaces);
    assert.deepEqual(result.financiamiento, dashboard.financiamiento);
    assert.deepEqual(result.registros.map((r) => r.subareaId), ["espacios-mobiliario"]);
    const comparison = await spatialPost(site, "/dashboard/comparacion-territorial" + scope, surfaces);
    for (const row of [...comparison.individuales, comparison.conjunto]) {
      assert.deepEqual(row.financiamiento, dashboard.financiamiento);
    }
  }
  const plazas = await query("reportes?anio=2098&area=2&subarea=espacios-plazas");
  assert.equal(plazas.monto, "161");
  assert.equal(plazas.financiamiento.presupuesto, "170");
  assert.equal(plazas.financiamiento.asignado, "150");
  assert.equal(plazas.financiamiento.pendiente, "20");
  const browser = await openChrome(t);
  const checkFiles = async () => {
    const csv = (await downloadReport(t, browser, "CSV")).toString().trim().split("\r\n");
    assert.equal(csv.length, 2);
    assert.equal(csv[1].split(";")[8], "12345");
    assert.equal(csv[1].split(";").at(-1), '"Mobiliario urbano"');
    const pdf = await downloadReport(t, browser, "PDF");
    const text = spawnSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" });
    if (text.error?.code === "ENOENT") return t.diagnostic("PDF descargado sin pdftotext.");
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Mobiliario\s+urbano/);
    assert.match(text.stdout, /Bancas de prueba/);
    assert.match(text.stdout, /\$12\.345/);
    assert.doesNotMatch(text.stdout, /Vínculo de|Proyecto de poniente/);
  };
  await navigate(browser, "/reportes?" + selection, site.origin);
  await browser.waitForText("$12.345");
  await checkFiles();
  await enableDrawing(browser, site);
  const shapes = { nextId: 3, zones: surfaces.map((geometry, index) => ({
    id: "zona-" + (index + 1), nombre: index ? "Oriente" : "Poniente", geometry,
  })) };
  await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(shapes))})`);
  await navigate(browser, "/mapa?modo=analizar&analisis=zona-1,zona-2&anio=2098&area=2", site.origin);
  await browser.waitForText("Vínculo de poniente");
  await setField(browser, ".territorial-analysis select[name=subarea]", "espacios-mobiliario");
  await waitFor(() => browser.evaluate('document.querySelector(".territorial-analysis .municipality-record-list")?.children.length === 1'),
    "El mapa no filtró los registros");
  await browser.waitForText("Bancas de prueba");
  for (const link of ["Analizar en Dashboard", "Consultar en Reportes"]) {
    await clickText(browser, "a", link);
    await browser.waitForText("Quitar selección territorial");
    await browser.waitForText("Bancas de prueba");
    assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("subarea")'), "espacios-mobiliario");
  }
  await checkFiles();
  await clickText(browser, "button", "Quitar selección territorial");
  await browser.waitForText("$12.345");
  await waitFor(() => browser.evaluate('Boolean(document.querySelector(".report-indicators"))'), "Falta el reporte convencional");
  assert.equal(await browser.evaluate('document.querySelector("select[name=subarea]").value'), "espacios-mobiliario");
  await setField(browser, "select[name=area]", "4");
  await waitFor(() => browser.evaluate('!new URLSearchParams(location.search).has("subarea") && document.querySelector("select[name=subarea]")?.value === ""'),
    "Quedó una subárea de otra área");
  await navigate(browser, "/?anio=2098&area=2&subarea=educacion-apoyo", site.origin);
  await waitFor(() => browser.evaluate('!new URLSearchParams(location.search).has("subarea") && document.querySelector(".dash-summary")?.innerText.includes("$12.506")'),
    "La restauración de un enlace incompatible debe conservar el área y el año");
  await setField(browser, "select[name=subarea]", "espacios-mobiliario");
  await waitFor(() => browser.evaluate('document.querySelector(".dash-summary")?.innerText.includes("$12.345")'),
    "El Dashboard convencional no aplicó la subárea");
  assert.deepEqual(browser.exceptions, []);
});

test("Reportes permite descargar información regional pública con los cuatro perfiles", { timeout: 110000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  for (const account of [null, "funcionario", "consultor", "admin"]) {
    const browser = await openChrome(t);
    const path = "/reportes?provincia=061&anio=2027&periodicidad=semestral&semestre=1&area=2&subarea=espacios-plazas&tipo=recursos";
    if (account) await logIn(browser, account, path, site);
    else await navigate(browser, path, site.origin);
    await browser.waitForText("S1 de 2027");
    const result = await browser.evaluate('fetch("/api/reportes" + location.search).then(r=>r.json()).then(r=>r.data)', true);
    assert.equal(result.monto, "1000");
    assert.equal(result.cantidad, 1);
    assert.ok(await browser.evaluate('Boolean(document.querySelector(\'a[href^="/reportes"]\'))'));
    assert.equal(await browser.evaluate('document.querySelector(".report-indicators dd").innerText'), "$1.000");
    await waitFor(() => browser.evaluate('Boolean(document.querySelector(".report-chart canvas"))'), "Falta el gráfico");
    if (account === "funcionario") {
      await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
    }
    await downloadReport(t, browser, "PDF");
    const csv = await downloadReport(t, browser, "CSV");
    assert.equal(csv.toString().split("\r\n").length, 3);
    assert.match(csv.toString(), /"Plazas y parques"/);
    assert.match(csv.toString(), /"Rancagua";.*;2027;"2027-01-15";1000;;;;;/);
    await setField(browser, "select[name=semestre]", "2");
    await browser.waitForText("No hay inversiones para S2 de 2027");
    assert.equal(await browser.evaluate('document.querySelectorAll(".report-exports button:enabled").length'), 0);
    assert.deepEqual(browser.exceptions, []);
  }
});

test("Reportes carga solo metadatos del selector distrital y analiza por código oficial", { timeout: 60000 }, async (t) => {
  const path = "/api/zonas/distritos?anio=2024&comuna=06301";
  const read = async (suffix) => {
    const response = await fetch(new URL(path + suffix, origin));
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    return { size: bytes.length, rows: JSON.parse(bytes.toString()).data };
  };
  const metadata = await read("");
  const full = await read("&geometria=true");
  assert.deepEqual(metadata.rows, full.rows.map((row) => {
    const { geometry, ...fields } = row;
    assert.ok(geometry.coordinates.length);
    return fields;
  }));
  assert.ok(metadata.size < full.size / 10);
  t.diagnostic(`San Fernando, ${metadata.rows.length} distritos: ${full.size} → ${metadata.size} bytes`);

  const browser = await openChrome(t);
  const requests = () => browser.evaluate(`performance.getEntriesByType("resource")
    .map(({ name }) => new URL(name)).filter(url => url.pathname.startsWith("/api/zonas/distritos"))
    .map(url => url.pathname + url.search)`);
  await navigate(browser, "/reportes?anio=2027");
  await browser.waitForText("Detalle anual");
  assert.deepEqual(await requests(), []);
  await chooseTerritory(browser, '.territorial-select:has(input[name="comuna"])', "06301");
  const selector = '.territorial-select:has(input[name="distrito"])';
  await chooseTerritory(browser, selector, "630113");
  await waitFor(() => browser.evaluate(`location.search.includes("distrito=630113")
    && performance.getEntriesByType("resource").some(r => r.name.includes("/api/dashboard/analisis-territorial"))`),
  "No se consultó el distrito seleccionado en PostGIS");
  assert.deepEqual(await requests(), [path]);
  await clickText(browser, ".ws-filters button", "Limpiar filtros");
  await browser.waitForText("Detalle anual");
  assert.equal(await browser.evaluate('location.search.includes("distrito=")'), false);
  assert.deepEqual(await requests(), [path]);
  assert.deepEqual(browser.exceptions, []);
});

test("Reportes detiene PDF y CSV si cambia una inversión de igual importe durante la descarga", { timeout: 75000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  await site.seedVerifiedResources([{ nombre: "Reemplazo", monto: 11, zona: null, coordinates: [-70.9789995, -34.585] }]);
  const browser = await openChrome(t);
  const directory = await mkdtemp(join(tmpdir(), "sigat-cambio-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await browser.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: directory });
  await navigate(browser, "/reportes?anio=2098", site.origin);
  await browser.waitForText("$170");
  await enableDrawing(browser, site);
  const shapes = { nextId: 3, zones: [westernFunding, easternFunding].map((geometry, index) => ({
    id: "zona-" + (index + 1), nombre: index ? "Oriente" : "Poniente", geometry,
  })) };
  await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(shapes))})`);
  const path = "/reportes?anio=2098&analisis=zona-1,zona-2&compararSuperficies=1";
  const endpoint = "/api/dashboard/analisis-territorial";
  for (const format of ["PDF", "CSV"]) {
    await navigate(browser, path, site.origin);
    await browser.waitForText("88,2 %");
    await waitFor(() => browser.evaluate('Boolean(document.querySelector(".report-exports button:enabled"))'), "Falta exportación");
    await browser.intercept(new URL(endpoint, site.origin).href + "*");
    await clickText(browser, ".report-exports button", format);
    const { requestId } = await browser.take(endpoint);
    await site.swapResourceLocations("Recurso independiente común", "Reemplazo");
    await browser.send("Fetch.continueRequest", { requestId });
    await browser.send("Fetch.disable");
    await browser.waitForText("Actualiza el reporte antes de descargar");
    assert.deepEqual(await readdir(directory), []);
  }
  await navigate(browser, path, site.origin);
  await browser.waitForText("88,2 %");
  const csv = (await downloadReport(t, browser, "CSV")).toString();
  assert.match(csv, /Recurso independiente común/);
  assert.doesNotMatch(csv, /Reemplazo/);
  assert.deepEqual(browser.exceptions, []);
});

test("Reportes descarga el distrito oficial y la unión de polígonos del semestre", { timeout: 75000 }, async (t) => {
  const site = await entorno(t);
  await seedSpatialFunding(site);
  await site.seedVerifiedResources([{ nombre: "Inversión distrital Ñandú", monto: 19, zona: null },
    ...Array.from({ length: 101 }, (_, i) => ({ nombre: "Recurso territorial " + i, monto: 1, zona: null }))]);
  await site.seedVerifiedResources([{ nombre: "Exterior cercano", monto: 98001, zona: null, coordinates: [-70.9789995, -34.585] }]);
  const browser = await openChrome(t);
  const path = "/reportes?anio=2098&periodicidad=semestral&semestre=1&provincia=063";
  await navigate(browser, path + "&comuna=06301&distrito=630113&area=2", site.origin);
  await browser.waitForText("Inversión distrital Ñandú");
  await browser.waitForText("Se muestran hasta 100 registros");
  await downloadReport(t, browser, "PDF");
  const district = (await downloadReport(t, browser, "CSV")).toString();
  assert.ok(district.includes("Inversión distrital Ñandú"));
  assert.ok(district.includes("Recurso territorial 100"));
  await enableDrawing(browser, site);
  const shapes = { nextId: 3, zones: [westernFunding, easternFunding].map((geometry, index) => ({
    id: "zona-" + (index + 1), nombre: index ? "Oriente" : "Poniente", geometry,
  })) };
  await browser.evaluate(`sessionStorage.setItem("sigat.temporary-territories.v1", ${JSON.stringify(JSON.stringify(shapes))})`);
  await navigate(browser, path + "&analisis=zona-1,zona-2&compararSuperficies=1", site.origin);
  await browser.waitForText("88,2 %");
  const pdf = await downloadReport(t, browser, "PDF");
  const text = spawnSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" });
  if (text.error?.code === "ENOENT") t.diagnostic("Sin pdftotext se comprueba únicamente la descarga del PDF.");
  else {
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Recursos asignados .105./);
    assert.ok(text.stdout.includes("$281") && text.stdout.includes("$170"));
    assert.doesNotMatch(text.stdout, /Exterior cercano|Proyecto cancelado/);
  }
  const union = (await downloadReport(t, browser, "CSV")).toString();
  const rows = union.trim().split("\r\n").slice(1).map((row) => row.split(";"));
  assert.equal(rows.length, 107);
  assert.equal(rows.reduce((sum, row) => sum + Number(row[8]), 0), 281);
  assert.equal(rows.reduce((sum, row) => sum + Number(row[9]), 0), 170);
  assert.equal(union.split("Recurso independiente común").length, 2);
  assert.ok(!union.includes("Proyecto cancelado"));
  assert.ok(!union.includes("Exterior cercano"));
  assert.deepEqual(browser.exceptions, []);
});

test("Tab y Escape conservan el foco en formularios, capas, dibujo y navegación móvil", { timeout: 60000 }, async (t) => {
  const browser = await openChrome(t);
  const key = async (key, windowsVirtualKeyCode) => {
    const options = { key, code: key, windowsVirtualKeyCode };
    await browser.send("Input.dispatchKeyEvent", { ...options, type: "keyDown", ...(key === "Enter" && { text: "\r" }) });
    await browser.send("Input.dispatchKeyEvent", { ...options, type: "keyUp" });
  };
  const focus = (selector) => browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  const focused = (selector) => waitFor(() => browser.evaluate(
    `document.activeElement.matches(${JSON.stringify(selector + ":focus-visible")}) && getComputedStyle(document.activeElement).outlineStyle !== "none"`),
  "Falta foco visible en " + selector);
  await logIn(browser, "admin", "/gestion/recursos");
  await browser.waitForText("Registrar recurso");
  const trigger = 'button[aria-label^="Detalle de"]';
  await waitFor(() => browser.evaluate(`Boolean(document.querySelector('${trigger}'))`), "Falta la ficha");
  await focus(trigger);
  await key("Enter", 13);
  await focused("dialog[open] button");
  await key("Tab", 9);
  assert.ok(await browser.evaluate('document.activeElement.closest("dialog") !== null'));
  await key("Escape", 27);
  await focused(trigger);
  await clickText(browser, "button", "Registrar recurso");
  await browser.waitForText("Fecha de asignación");
  assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('dialog input:not([type=hidden]),dialog select,dialog textarea')]
    .filter(el => !el.labels?.length && !el.ariaLabel).map(el => el.name)`), []);
  await key("Escape", 27);
  await waitFor(() => browser.evaluate('!document.querySelector("dialog[open]")'), "No cerró el formulario");

  await navigate(browser, "/mapa?modo=analizar");
  await browser.waitForText("Dibujar polígono");
  const summary = ".map-layer-control summary";
  await focus(summary);
  await key("Enter", 13);
  await key("Tab", 9);
  await focused(".map-layer-options input");
  await key("Escape", 27);
  await focused(summary);
  assert.equal(await browser.evaluate('document.querySelector(".map-layer-control").open'), false);
  const draw = ".polygon-controls button[data-action=Polygon]";
  await focus(draw);
  await key("Enter", 13);
  await browser.waitForText("Cancelar dibujo");
  await focused(".polygon-controls button:enabled");
  await key("Escape", 27);
  await focused(draw);
  const tree = await browser.send("Accessibility.getFullAXTree");
  const names = tree.nodes.filter(n => !n.ignored).map(n => n.name?.value);
  for (const label of ["Acercar mapa", "Alejar mapa", "Dibujo y edición de polígonos"]) assert.ok(names.includes(label), label);
  assert.ok(names.some(name => name?.startsWith("Mapa territorial. Usa las flechas")));
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await waitFor(() => browser.evaluate('document.querySelector(".polygon-controls button").offsetHeight >= 44'), "Objetivo táctil pequeño");
  await focus(".nav-toggle");
  await key("Enter", 13);
  await key("Tab", 9);
  await focused(".site-nav a");
  await key("Escape", 27);
  await focused(".nav-toggle");
  assert.equal(await browser.evaluate('document.querySelector(".nav-toggle").ariaExpanded'), "false");
  assert.deepEqual(browser.exceptions, []);
});
