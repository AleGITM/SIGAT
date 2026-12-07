export async function api(path, { method = "GET", body, signal } = {}) {
  const response = await fetch(`/api${path}`, {
    method, signal, credentials: "same-origin", cache: "no-store",
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== "OK") {
    throw Object.assign(new Error(result?.message ?? "No se pudo obtener una respuesta válida de SIGAT."), { status: response.status, code: result?.code, details: result?.details });
  }
  return result.data;
}
