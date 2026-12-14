import { useEffect, useState } from "react";
import { readMunicipalities } from "../services/municipalities.js";

function startQuery(cut) {
  return { query: { cut }, status: cut === null ? "idle" : "loading" };
}

export default function useMunicipalities(cut) {
  const [state, setState] = useState(() => startQuery(cut));
  const { query, status, data } = state;

  // Volver al mismo CUT después de otra selección inicia una consulta distinta.
  if (query.cut !== cut) setState(startQuery(cut));

  useEffect(() => {
    if (query.cut === null) return;

    const controller = new AbortController();
    const finish = (result) => {
      if (controller.signal.aborted) return;
      setState((current) => current.query === query ? { query, ...result } : current);
    };
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      readMunicipalities(query.cut, controller.signal).then(
        (data) => finish({ status: "ready", data }),
        () => finish({ status: "error" }),
      );
    });
    return () => controller.abort();
  }, [query]);

  return { status, data, retry: () => setState(startQuery(cut)) };
}
