import { usePortfolio } from "../context/portfolioState";
import { areaSubareas } from "../services/subareas";
import { useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { resolveRouteFilters, updateRouteFilters } from "../utils/routeFilters";

const emptyDefaults = {};

// También se restauran enlaces guardados antes de actualizar el catálogo.
export function useInvestmentFilters(key, defaults) {
  const route = useRouteFilters(key, defaults);
  const { areas } = usePortfolio();
  const { params, setFilters } = route;
  const area = params.get("area") ?? params.get("categoria");
  const subarea = params.get("subarea");
  useEffect(() => {
    if (subarea && areas.length && !areaSubareas(areas, area).some((item) => item.id === subarea)) {
      setFilters({ subarea: null });
    }
  }, [area, subarea, areas, setFilters]);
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
