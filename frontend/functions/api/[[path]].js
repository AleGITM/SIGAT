const forwardedHeaders = [
  "Accept", "Accept-Language", "Authorization", "Content-Type", "Content-Encoding",
  "Cookie", "Idempotency-Key", "If-None-Match", "If-Modified-Since", "Origin",
  "X-SIGAT-Session", "Access-Control-Request-Headers", "Access-Control-Request-Method",
];

function failure(status, code, message) {
  return Response.json({ status: "ERROR", code, message }, {
    status, headers: { "Cache-Control": "no-store" },
  });
}

export async function onRequest({ request, env }) {
  const source = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== source.origin) {
    return failure(403, "ORIGIN_NOT_ALLOWED", "Origen no permitido");
  }

  let target;
  try {
    target = new URL(env.BACKEND_URL);
    if (target.protocol !== "https:" || target.origin === source.origin ||
        target.href !== target.origin + "/") throw new Error();
  } catch {
    return failure(500, "PROXY_CONFIG", "El servicio de API no está configurado");
  }
  // La ruta y los parámetros nunca deciden el servidor que recibe la sesión.
  target.pathname = source.pathname;
  target.search = source.search;
  const headers = new Headers();
  for (const name of forwardedHeaders) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }

  try {
    const response = await fetch(target, {
      method: request.method, headers, body: request.body, duplex: "half",
      signal: request.signal, redirect: "manual", cache: "no-store",
    });
    if (response.status >= 300 && response.status < 400 && response.headers.has("Location")) {
      throw new Error();
    }
    const result = new Response(response.body, response);
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } catch {
    return failure(502, "BACKEND_UNAVAILABLE", "No se pudo contactar con la API");
  }
}
