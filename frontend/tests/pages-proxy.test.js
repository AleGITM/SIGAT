import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/[[path]].js";

const origin = "https://sigat.example";
const env = { BACKEND_URL: "https://backend.example/" };
const path = "/api/inversiones/a%2Fb?area=1&area=2&texto=a+b%26c";

test("Pages conserva la ruta, los parámetros, el cuerpo y las cabeceras de SIGAT", async (t) => {
  const headers = {
    Origin: origin, Authorization: "Bearer prueba", Cookie: "sigat_session=prueba; otra=2",
    "X-SIGAT-Session": "cookie", "Content-Type": "application/json", "Idempotency-Key": "clave",
  };
  const cookies = [
    "sigat_session=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/api; HttpOnly; Secure; SameSite=Strict",
    "otra=2; Secure",
  ];
  let outgoing;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    outgoing = new Request(url, init);
    return new Response("respuesta", { status: 409, headers: cookies.map((value) => ["Set-Cookie", value]) });
  });
  for (const method of ["POST", "PATCH", "PUT", "DELETE", "OPTIONS", "GET", "HEAD"]) {
    const body = ["GET", "HEAD", "OPTIONS"].includes(method) ? undefined : '{"nombre":"Región"}';
    const request = new Request(origin + path, {
      method, body, headers: { ...headers, "X-Forwarded-Host": "otro.example", "X-Forwarded-For": "127.0.0.1" },
    });
    const result = await onRequest({ request, env });
    assert.equal(result.status, 409);
    assert.equal(outgoing.url, "https://backend.example" + path);
    assert.equal(outgoing.method, method);
    assert.equal(outgoing.redirect, "manual");
    assert.equal(outgoing.cache, "no-store");
    assert.equal(await outgoing.text(), body ?? "");
    for (const [name, value] of Object.entries(headers)) assert.equal(outgoing.headers.get(name), value);
    assert.equal(outgoing.headers.has("X-Forwarded-Host"), false);
    assert.equal(outgoing.headers.has("X-Forwarded-For"), false);
    assert.deepEqual(result.headers.getSetCookie(), cookies);
    assert.match(result.headers.get("cache-control"), /no-store/);
    assert.equal(await result.text(), "respuesta");
  }
});

test("Pages rechaza orígenes ajenos y configuraciones inseguras antes de enviar la sesión", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", () => {});
  const request = new Request(origin + path);
  for (const BACKEND_URL of [undefined, "http://api.example", origin, "https://api.example/api",
    "https://user@api.example", "https://api.example/?x=1"]) {
    assert.equal((await onRequest({ request, env: { BACKEND_URL } })).status, 500);
  }
  for (const Origin of ["null", "https://otro.example"]) {
    const foreign = new Request(request, { headers: { Origin } });
    assert.equal((await onRequest({ request: foreign, env })).status, 403);
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("Pages evita redirecciones de credenciales y oculta errores de conexión", async (t) => {
  const request = new Request(origin + path);
  const mock = t.mock.method(globalThis, "fetch", () => { throw new Error("detalle interno"); });
  mock.mock.mockImplementationOnce(() => Response.redirect("https://otro.example", 307));
  for (let i = 0; i < 2; i++) {
    const result = await onRequest({ request, env });
    assert.equal(result.status, 502);
    assert.equal(result.headers.get("location"), null);
    assert.doesNotMatch(await result.text(), /detalle interno/);
  }
  assert.equal(mock.mock.callCount(), 2);
});
