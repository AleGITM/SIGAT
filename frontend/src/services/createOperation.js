const memory = new Map();

function read(id) {
  try { return globalThis.sessionStorage?.getItem(id) ?? memory.get(id); }
  catch { return memory.get(id); }
}

function store(id, key) {
  memory.set(id, key);
  try { globalThis.sessionStorage?.setItem(id, key); }
  catch { /* Se mantiene la clave en memoria durante esta sesión de la aplicación. */ }
}

async function submitWithKey(namespace, identity, send) {
  const bytes = new TextEncoder().encode(JSON.stringify(identity));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  const id = `sigat.${namespace}.${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const key = read(id) ?? globalThis.crypto.randomUUID();
  store(id, key);
  // Si se pierde la respuesta, el próximo intento conserva la misma clave.
  const result = await send(key);
  if (read(id) === key) {
    memory.delete(id);
    try { globalThis.sessionStorage?.removeItem(id); }
    catch { /* El almacenamiento puede no estar disponible. */ }
  }
  return result;
}

export function submitCreate(actor, kind, body, send) {
  return submitWithKey("alta", [actor, kind, body], (key) => send(kind, body, key));
}

function submitConfirmed(namespace, identity, send) {
  return submitWithKey(namespace, identity, async (key) => {
    try {
      return await send(key);
    } catch (error) {
      if (error.status >= 400 && error.status < 500 && error.status !== 408) throw error;
      throw Object.assign(new Error("Todavía no se pudo confirmar si la solicitud se guardó. Conservamos tus datos. Recupera la confirmación cuando haya conexión.", { cause: error }),
        { code: "REQUEST_UNCONFIRMED" });
    }
  });
}

export function submitRequest(actor, body, send) {
  return submitConfirmed("solicitud", [actor, body], (key) => send(body, key));
}

export function submitFunding(actor, projectId, body, send) {
  return submitConfirmed("financiamiento", [actor, projectId, body], send);
}
