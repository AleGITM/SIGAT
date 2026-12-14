import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/useAuth";
import { isSavedPolygon, savedGeometryQuery, savedPolygons } from "../services/savedPolygons";

const empty = [];
const mapKey = (id) => `sigat.loaded-polygons.${id}`;

function restoreLoaded(id) {
  if (!id) return empty;
  try {
    const ids = JSON.parse(sessionStorage.getItem(mapKey(id)) || "[]");
    return Array.isArray(ids) ? [...new Set(ids.filter(isSavedPolygon))].slice(0, 20) : empty;
  } catch { return empty; }
}

export function useLoadedPolygons(userId) {
  const [state, setState] = useState(null);
  const ids = state && state.userId === userId ? state.ids : restoreLoaded(userId);
  function setIds(ids) {
    if (!userId) return;
    try { sessionStorage.setItem(mapKey(userId), JSON.stringify(ids)); }
    catch { /* La carga sigue disponible mientras la vista esté abierta. */ }
    setState({ userId, ids });
  }
  return { ids, setIds };
}

function usePolygonRead(scope, query, revision) {
  const key = scope && query !== null ? `${scope}${query}` : null;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      savedPolygons.list(query, controller.signal).then((rows) => {
        if (!controller.signal.aborted) setResult({ key, revision, rows });
      }).catch((error) => {
        if (!controller.signal.aborted) setResult((previous) => ({
          key, revision, rows: previous?.key === key ? previous.rows : empty, error: error.message,
        }));
      });
    });
    return () => controller.abort();
  }, [key, query, revision]);
  const current = key && result?.key === key ? result : null;
  return { rows: current?.rows ?? empty, loading: Boolean(key && current?.revision !== revision), error: current?.error };
}

export default function useSavedPolygons(ids, catalog = false) {
  const { user, sessionVersion } = useAuth();
  const scope = user ? `${user.id}:${sessionVersion}` : null;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const library = usePolygonRead(scope, catalog ? "" : null, revision);
  const layers = usePolygonRead(scope, savedGeometryQuery(ids), revision);
  return { library, layers, refresh };
}
