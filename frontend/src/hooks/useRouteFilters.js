import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

function readSaved(key) {
  try { return JSON.parse(sessionStorage.getItem(`sigat.filters.${key}`) ?? "{}"); }
  catch { return {}; }
}

// La URL prevalece; solo se recuerdan filtros, nunca credenciales ni registros.
export default function useRouteFilters(key, defaults = {}) {
  const [saved] = useState(() => ({ ...defaults, ...readSaved(key) }));
  const [params, setParams] = useSearchParams(saved);
  useEffect(() => {
    try { sessionStorage.setItem(`sigat.filters.${key}`, JSON.stringify(Object.fromEntries(params))); }
    catch { /* La navegación sigue funcionando sin almacenamiento disponible. */ }
  }, [key, params]);
  const setFilter = (name, value) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (value) next.set(name, value); else next.delete(name);
    return next;
  }, { replace: true });
  const resetFilters = (values = defaults) => setParams(values, { replace: true });
  const clearFilters = () => resetFilters();
  return { params, setFilter, clearFilters, resetFilters };
}
