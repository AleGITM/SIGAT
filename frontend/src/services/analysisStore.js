import { periodKeys, readPeriod } from "./periods.js";
import { regionBounds } from "../data/territory.js";
import { maxPolygonCoordinates, polygonCoordinateCount, validateTemporaryPolygon } from "../utils/geometry.js";

import { officialSurfaceId } from "./officialSurfaces.js";

const storageKey = "sigat.temporary-territories.v1";
const storageLimit = 500000;
let sessionOwner = null;
let storedOwner = null;

export function resolveAnalysisZone(zones, id) {
  return id ? zones.find((zone) => zone.id === id) : zones.at(-1);
}

export function resolveSpatialZones(zones, selection) {
  const ids = [...new Set(selection.split(","))].filter((id) => id && id !== "-");
  const available = ids.map((id) => zones.find((zone) => zone.id === id));
  return { selected: available.filter(Boolean), missing: ids.filter((_, index) => !available[index]) };
}

const spatialFilters = ["comuna", "area", "subarea", "anio", "zona", "tipo"];

export function readClassification(params) {
  const area = params.get("area") ?? params.get("categoria") ?? "";
  const subarea = params.get("subarea");
  return { area, ...(area && subarea && { subarea }) };
}

export function readSpatialFilters(params, map = false) {
  const filters = {
    comuna: params.get("comuna") ?? "",
    ...readClassification(params),
    anio: params.get("anio") ?? "",
    zona: params.get(map ? "zonaLocal" : "zona") ?? "",
    tipo: params.get("tipo") ?? "",
  };
  const province = params.get(map ? "provinciaAnalisis" : "provincia");
  if (province) filters.provincia = province;
  return params.has("periodicidad") || filters.anio === "todos" ? { ...filters, ...readPeriod(params, true) } : filters;
}

export function readAnalysisFilters(params, fromMap = false) {
  const filters = readSpatialFilters(params);
  if (!params.has("periodicidad") && !(fromMap && !params.has("anio"))) {
    Object.assign(filters, readPeriod(params, true));
  }
  return filters;
}

// La selección, la comparación de superficies y el origen del mapa no son
// filtros convencionales. Explicitar "todos" evita volver al año por defecto.
export function conventionalParams(filters) {
  const params = new URLSearchParams();
  for (const key of [...spatialFilters, "provincia", ...periodKeys]) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (!filters.anio) params.set("anio", "todos");
  return params;
}

export function spatialMapParams(params, selection, filters) {
  const next = new URLSearchParams(params);
  next.set("modo", "analizar");
  next.set("analisis", selection);
  for (const key of [...spatialFilters, ...periodKeys]) {
    const name = key === "zona" ? "zonaLocal" : key;
    if (filters[key]) next.set(name, filters[key]);
    else next.delete(name);
  }
  if (filters.provincia) next.set("provinciaAnalisis", filters.provincia);
  else next.delete("provinciaAnalisis");
  next.delete("categoria");
  return next;
}

function restore() {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return { zones: [], nextId: 1 };
    const state = JSON.parse(raw);
    if (!Array.isArray(state.zones) || state.zones.length > 20) return { zones: [], nextId: 1 };
    storedOwner = state.owner ?? null;
    const drawn = state.zones.filter((zone) => /^zona-\d+$/.test(zone?.id) && Number.isSafeInteger(Number(zone.id.slice(5))));
    const official = state.zones.filter((zone) => zone?.id && zone.id === officialSurfaceId(zone.official)
      && typeof zone.nombre === "string");
    const identified = [...drawn, ...official];
    if (new Set(identified.map(({ id }) => id)).size !== identified.length) return { zones: [], nextId: 1 };
    const zones = state.zones.flatMap((zone) => {
      if (official.includes(zone)) return [{ id: zone.id, nombre: zone.nombre, official: zone.official }];
      if (drawn.includes(zone) && validateTemporaryPolygon(zone.geometry, regionBounds)) {
        return [{ id: zone.id, nombre: zone.nombre, geometry: zone.geometry }];
      }
      return [];
    });
    const nextId = Number.isSafeInteger(state.nextId) && state.nextId > 0 ? state.nextId : 1;
    return { zones, nextId: Math.max(nextId, ...drawn.map(({ id }) => Number(id.slice(5)) + 1)) };
  } catch { return { zones: [], nextId: 1 }; }
}

export function checkTemporaryGeometry(geometry, zones, replacedId) {
  if (!validateTemporaryPolygon(geometry, regionBounds)) {
    throw new Error("Revisa la geometría: debe cerrar un polígono sin cruces y dentro del encuadre regional.");
  }
  const total = zones.filter(({ id, official }) => id !== replacedId && !official)
    .reduce((sum, zone) => sum + polygonCoordinateCount(zone.geometry), polygonCoordinateCount(geometry));
  if (total > maxPolygonCoordinates) throw new Error("Las zonas temporales admiten hasta 5.000 coordenadas en conjunto.");
}

export function createAnalysisStore(initial = { zones: [], nextId: 1 }, persist = () => {}, canDraw = () => true) {
  let state = structuredClone(initial);
  const listeners = new Set();
  const publish = (next) => { persist(next, state); state = next; listeners.forEach((listener) => listener()); };
  return {
    getSnapshot: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    clearCustom() {
      const zones = state.zones.filter((zone) => zone.official);
      if (zones.length === state.zones.length) return;
      const next = { ...state, zones };
      // La falta de almacenamiento nunca debe mantener un trazado en memoria al salir.
      try { persist(next, state); }
      catch { try { sessionStorage.removeItem(storageKey); } catch { /* Sin almacenamiento. */ } }
      state = next;
      listeners.forEach((listener) => listener());
    },
    add(geometry, name = "Zona temporal") {
      if (!canDraw()) throw new Error("Inicia sesión para dibujar superficies.");
      checkTemporaryGeometry(geometry, state.zones);
      if (state.zones.length >= 20) throw new Error("Puedes mantener hasta 20 zonas temporales. Elimina alguna para continuar.");
      const zone = { id: `zona-${state.nextId}`, nombre: `${name} ${state.nextId}`, geometry: structuredClone(geometry) };
      publish({ zones: [...state.zones, zone], nextId: state.nextId + 1 });
      return zone;
    },
    addOfficial(reference, name) {
      const id = officialSurfaceId(reference);
      if (!id) throw new Error("Selecciona una comuna o un distrito oficial.");
      const existing = state.zones.find((zone) => zone.id === id);
      if (existing) return existing;
      if (state.zones.length >= 20) throw new Error("Puedes mantener hasta 20 zonas temporales. Elimina alguna para continuar.");
      const zone = { id, nombre: name, official: structuredClone(reference) };
      publish({ ...state, zones: [...state.zones, zone] });
      return zone;
    },
    update(id, geometry) {
      if (!canDraw()) throw new Error("Inicia sesión para editar superficies.");
      checkTemporaryGeometry(geometry, state.zones, id);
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
  const serialized = JSON.stringify({ ...state, owner: sessionOwner });
  if (serialized.length > storageLimit && serialized.length >= JSON.stringify(previous).length) {
    throw new Error("Se alcanzó el límite de almacenamiento de zonas de esta pestaña. Elimina una zona o reduce sus vértices.");
  }
  try { sessionStorage.setItem(storageKey, serialized); }
  catch { throw new Error("No se pudo guardar el cambio en esta pestaña. Las zonas anteriores se conservaron."); }
}, () => Boolean(sessionOwner));

export function setAnalysisUser(id) {
  const previous = storedOwner;
  sessionOwner = id ?? null;
  storedOwner = sessionOwner;
  if (!sessionOwner || (previous && previous !== sessionOwner)) analysisStore.clearCustom();
}
