const key = "sigat.visitante";

export function visitaElegida() {
  if (typeof sessionStorage === "undefined") return true;
  try { return sessionStorage.getItem(key) === "1"; }
  catch { return true; }
}

export function elegirVisita() {
  try { sessionStorage.setItem(key, "1"); }
  catch { return; }
}
