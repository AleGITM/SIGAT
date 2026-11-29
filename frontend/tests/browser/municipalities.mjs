import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";

const origin = new URL(process.env.SIGAT_BROWSER_URL ?? "http://127.0.0.1:5173");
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
  assert.ok(process.env.CHROME_BIN, "Indica el ejecutable de Chrome mediante CHROME_BIN");
  const profile = await mkdtemp(join(tmpdir(), "sigat-chrome-"));
  const chrome = spawn(process.env.CHROME_BIN, [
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
  let sequence = 0;
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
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
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
    assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
    return result.value;
  }
  async function intercept(...paths) {
    paused.clear();
    await send("Fetch.enable", { patterns: paths.map((path) => ({ urlPattern: new URL(path, origin).href })) });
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
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.setBlockedURLs", { urls: ["*tile.openstreetmap.org/*"] });

  return {
    send, evaluate, intercept, take, fail, canceled,
    open: (cut) => send("Page.navigate", { url: new URL(`/mapa?municipio=${cut}`, origin).href }),
    waitForText: (text) => waitFor(
      () => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`),
      `No apareció el texto: ${text}`,
    ),
    select: (cut) => evaluate(`(() => {
      const picker = document.querySelector(".municipality-picker select");
      picker.value = ${JSON.stringify(cut)};
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    })()`),
  };
}

test("el catálogo se puede reintentar desde una ficha operativa", { timeout: 45_000 }, async (t) => {
  const browser = await openChrome(t);
  await browser.intercept(catalog);
  await browser.open("06101");
  await browser.fail(catalog);
  await browser.waitForText("COMUNA 06101");
  await browser.waitForText("No se pudo cargar el catálogo municipal");
  assert.ok(await browser.evaluate('document.querySelector(".municipality-picker select").disabled'));
  await browser.evaluate('document.querySelector(".municipality-picker [role=alert] button").click()');
  await waitFor(() => browser.evaluate(`document.querySelector(".municipality-picker select")?.value === "06101"
    && document.querySelector(".municipality-picker select").options.length === 34
    && !document.querySelector(".municipality-picker select").disabled`), "El selector no se recuperó");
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
  await waitFor(() => browser.evaluate('document.querySelector(".municipality-picker select")?.options.length === 34'), "No se cargó el catálogo");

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
