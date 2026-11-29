import { regionBounds } from "../data/territory.js";
import { validateTemporaryPolygon } from "../utils/geometry.js";

const storageKey = "sigat.temporary-territories.v1";
function restore() {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw || raw.length > 500000) return { zones: [], nextId: 1 };
    const state = JSON.parse(raw);
    if (!Array.isArray(state.zones) || state.zones.length > 20 || new Set(state.zones.map((zone) => zone.id)).size !== state.zones.length || !state.zones.every((zone) => /^zona-\d+$/.test(zone.id) && Number.isSafeInteger(Number(zone.id.slice(5))) && validateTemporaryPolygon(zone.geometry, regionBounds))) return { zones: [], nextId: 1 };
    const nextId = Number.isSafeInteger(state.nextId) && state.nextId > 0 ? state.nextId : 1;
    return { zones: state.zones, nextId: Math.max(nextId, ...state.zones.map((zone) => Number(zone.id.slice(5)) + 1)) };
  } catch { return { zones: [], nextId: 1 }; }
}

export function createAnalysisStore(initial = { zones: [], nextId: 1 }, persist = () => {}) {
  let state = structuredClone(initial);
  const listeners = new Set();
  const publish = (next) => { state = next; persist(state); listeners.forEach((listener) => listener()); };
  return {
    getSnapshot: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    add(geometry) {
      if (!validateTemporaryPolygon(geometry, regionBounds)) throw new Error("Dibuja un polígono válido dentro del encuadre regional, de hasta 5.000 vértices.");
      if (state.zones.length >= 20) throw new Error("Puedes mantener hasta 20 zonas temporales. Elimina alguna para continuar.");
      const zone = { id: `zona-${state.nextId}`, nombre: `Zona temporal ${state.nextId}`, geometry: structuredClone(geometry) };
      publish({ zones: [...state.zones, zone], nextId: state.nextId + 1 });
      return zone;
    },
    update(id, geometry) {
      if (!validateTemporaryPolygon(geometry, regionBounds)) throw new Error("La zona editada debe permanecer dentro del encuadre regional.");
      const old = state.zones.find((zone) => zone.id === id);
      if (!old || JSON.stringify(old.geometry) === JSON.stringify(geometry)) return;
      publish({ ...state, zones: state.zones.map((zone) => zone.id === id ? { ...zone, geometry: structuredClone(geometry) } : zone) });
    },
    remove(id) {
      if (!state.zones.some((zone) => zone.id === id)) return;
      publish({ ...state, zones: state.zones.filter((zone) => zone.id !== id) });
    },
  };
}

export const analysisStore = createAnalysisStore(restore(), (state) => {
  try { sessionStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Las zonas siguen disponibles en memoria. */ }
});
