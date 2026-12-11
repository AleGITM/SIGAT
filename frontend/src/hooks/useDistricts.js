import { useEffect, useState } from "react";
import { readDistricts } from "../services/districts";

const start = (commune, edition, geometry) => ({ query: { commune, edition, geometry }, status: geometry && !commune ? "idle" : "loading", districts: [] });

export default function useDistricts(commune, edition = "2024", geometry = false) {
  const [state, setState] = useState(() => start(commune, edition, geometry));
  const { query } = state;
  if (query.commune !== commune || query.edition !== edition || query.geometry !== geometry) {
    setState(start(commune, edition, geometry));
  }

  useEffect(() => {
    if (query.geometry && !query.commune) return;
    const controller = new AbortController();
    const finish = (result) => {
      if (!controller.signal.aborted) setState((current) => current.query === query ? { ...current, ...result } : current);
    };
    readDistricts(query, controller.signal).then(
      (districts) => finish({ status: "ready", districts }),
      () => finish({ status: "error" }),
    );
    return () => controller.abort();
  }, [query]);

  return { ...state, retry: () => setState(start(commune, edition, geometry)) };
}
