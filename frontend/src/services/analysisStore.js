import { regionBounds } from "../data/territory.js";
import { validateTemporaryPolygon } from "../utils/geometry.js";

const storageKey = "sigat.temporary-territories.v1";
const storageLimit = 500000;

export function resolveAnalysisZone(zones, id) {
  return id ? zones.find((zone) => zone.id === id) : zones.at(-1);
}

export function resolveSpatialZones(zones, selection) {
  const ids = [...new Set(selection.split(","))].filter((id) => id && id !== "-");
  const available = ids.map((id) => zones.find((zone) => zone.id === id));
  return { selected: available.filter(Boolean), missing: ids.filter((_, index) => !available[index]) };
}

const spatialFilters = ["comuna", "area", "anio", "zona", "tipo"];

export function readSpatialFilters(params, map = false) {
  return Object.fromEntries(spatialFilters.map((key) => [
    key, params.get(map && key === "zona" ? "zonaLocal" : key) ?? (key === "area" ? params.get("categoria") : null) ?? "",
  ]));
}

export function spatialMapParams(params, selection, filters) {
  const next = new URLSearchParams(params);
  next.set("modo", "analizar");
  next.set("analisis", selection);
  for (const key of spatialFilters) {
    const name = key === "zona" ? "zonaLocal" : key;
    if (filters[key]) next.set(name, filters[key]);
    else next.delete(name);
  }
  next.delete("categoria");
  return next;
}

function restore() {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return { zones: [], nextId: 1 };
    const state = JSON.parse(raw);
    if (!Array.isArray(state.zones) || state.zones.length > 20 || new Set(state.zones.map((zone) => zone.id)).size !== state.zones.length || !state.zones.every((zone) => /^zona-\d+$/.test(zone.id) && Number.isSafeInteger(Number(zone.id.slice(5))) && validateTemporaryPolygon(zone.geometry, regionBounds))) return { zones: [], nextId: 1 };
    const nextId = Number.isSafeInteger(state.nextId) && state.nextId > 0 ? state.nextId : 1;
    return { zones: state.zones, nextId: Math.max(nextId, ...state.zones.map((zone) => Number(zone.id.slice(5)) + 1)) };
  } catch { return { zones: [], nextId: 1 }; }
}

export function createAnalysisStore(initial = { zones: [], nextId: 1 }, persist = () => {}) {
  let state = structuredClone(initial);
  const listeners = new Set();
  const publish = (next) => { persist(next, state); state = next; listeners.forEach((listener) => listener()); };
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

export const analysisStore = createAnalysisStore(restore(), (state, previous) => {
  const serialized = JSON.stringify(state);
  if (serialized.length > storageLimit && serialized.length >= JSON.stringify(previous).length) {
    throw new Error("Se alcanzó el límite de almacenamiento de zonas de esta pestaña. Elimina una zona o reduce sus vértices.");
  }
  try { sessionStorage.setItem(storageKey, serialized); }
  catch { throw new Error("No se pudo guardar el cambio en esta pestaña. Las zonas anteriores se conservaron."); }
});
