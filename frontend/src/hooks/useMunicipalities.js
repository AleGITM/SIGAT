import { useEffect, useState } from "react";
import { readMunicipalities } from "../services/municipalities.js";

export default function useMunicipalities(cut) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (cut === null) return;

    const controller = new AbortController();
    readMunicipalities(cut, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ cut, attempt, status: "ready", data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ cut, attempt, status: "error" });
    });
    return () => controller.abort();
  }, [cut, attempt]);

  if (cut === null) return { status: "idle" };
  const current = result?.cut === cut && result?.attempt === attempt ? result : { status: "loading" };
  return { ...current, retry: () => setAttempt((value) => value + 1) };
}
