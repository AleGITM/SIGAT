import { useAuth } from "../context/useAuth";
import { usePortfolio } from "../context/portfolioState";
import { analysisFilterChanges } from "../services/analysisFilters";
import { areaSubareas } from "../services/subareas";
import { useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { resolveRouteFilters, updateRouteFilters } from "../utils/routeFilters";

const emptyDefaults = {};

// También se restauran enlaces guardados antes de actualizar el catálogo.
export function useInvestmentFilters(key, defaults) {
  const route = useRouteFilters(key, defaults);
  const data = usePortfolio();
  const { areas } = data;
  const { params, setFilters } = route;
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const area = params.get("area") ?? params.get("categoria");
  const subarea = params.get("subarea");
  useEffect(() => {
    const analysis = ["mapa-regional", "dashboard", "reportes"].includes(key);
    // Al salir, el router puede estar navegando ya al Dashboard.
    if (analysis && (window.location.pathname !== pathname || window.location.search !== search)) return;
    // Los enlaces recordados pueden pertenecer a una sesión que ya terminó.
    if (!loading && !user && analysis) {
      const remove = {};
      const custom = (id) => /^(zona-|guardado-)/.test(id);
      const ids = params.get("analisis")?.split(",") ?? [];
      if (ids.some(custom)) {
        const official = ids.filter((id) => id.startsWith("oficial-"));
        remove.analisis = official.join(",") || null;
        if (official.length < 2) remove.compararSuperficies = null;
      }
      if (key === "mapa-regional") {
        for (const field of ["zona", "foco"]) if (custom(params.get(field))) remove[field] = null;
      }
      if (Object.keys(remove).length) {
        setFilters(remove);
        return;
      }
    }
    const changes = analysis ? analysisFilterChanges(key, params, data) : {};
    if (subarea && areas.length && !areaSubareas(areas, area).some((item) => item.id === subarea)) {
      changes.subarea = null;
    }
    if (Object.keys(changes).length) setFilters(changes);
  }, [area, subarea, areas, data, setFilters, params, key, loading, user, pathname, search]);
  return route;
}

export default function useRouteFilters(key, defaults = emptyDefaults) {
  const { search, state } = useLocation();
  const [, setSearchParams] = useSearchParams();
  const params = resolveRouteFilters(search, defaults);
  const serialized = params.toString();
  const rememberFilters = state?.rememberFilters !== false;

  useEffect(() => {
    if (!rememberFilters) return;
    try { sessionStorage.setItem(`sigat.route.${key}`, serialized); }
    catch { /* La URL sigue disponible sin almacenamiento de sesión. */ }
  }, [key, serialized, rememberFilters]);

  const resetFilters = (values = defaults, { replace = true, state: nextState = state } = {}) => {
    setSearchParams(values, { replace, state: nextState, preventScrollReset: true });
  };
  const setFilters = (changes, options) => resetFilters(updateRouteFilters(params, changes), options);
  const setFilter = (name, value, options) => setFilters({ [name]: value }, options);
  return { params, setFilter, setFilters, clearFilters: () => resetFilters(), resetFilters };
}
