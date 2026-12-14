import { useEffect, useState } from "react";
import { readDistricts } from "../services/districts";

const start = (commune, edition, geometry, idle) => ({
  query: { commune, edition, geometry, idle }, status: idle ? "idle" : "loading", districts: [],
});

export default function useDistricts(commune, edition = "2024", geometry = false, { enabled = true } = {}) {
  const idle = !enabled || (geometry && !commune);
  const [state, setState] = useState(() => start(commune, edition, geometry, idle));
  const { query } = state;
  if (query.commune !== commune || query.edition !== edition || query.geometry !== geometry || query.idle !== idle) {
    setState(start(commune, edition, geometry, idle));
  }

  useEffect(() => {
    if (query.idle) return;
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

  return { ...state, retry: () => setState(start(commune, edition, geometry, idle)) };
}
