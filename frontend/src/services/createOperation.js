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

export async function submitCreate(actor, kind, body, send) {
  const bytes = new TextEncoder().encode(JSON.stringify([actor, kind, body]));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  const id = `sigat.alta.${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const key = read(id) ?? globalThis.crypto.randomUUID();
  store(id, key);
  // Si se pierde la respuesta, el próximo intento conserva la misma clave.
  const result = await send(kind, body, key);
  if (read(id) === key) {
    memory.delete(id);
    try { globalThis.sessionStorage?.removeItem(id); }
    catch { /* El almacenamiento puede no estar disponible. */ }
  }
  return result;
}
