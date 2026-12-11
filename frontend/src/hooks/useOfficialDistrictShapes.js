import { useEffect, useState } from "react";
import { readDistrict } from "../services/districts";

export default function useOfficialDistrictShapes(zones, districts) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const available = new Map(districts.map(({ codigo, geometry }) => [codigo, geometry]));
  const missing = zones.flatMap(({ official }) => official?.distrito && !available.has(official.distrito) ? [official.distrito] : []).sort().join(",");
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    Promise.allSettled(missing.split(",").map((code) => readDistrict(code, controller.signal))).then((rows) => {
      if (!controller.signal.aborted) setResult({ missing, rows });
    });
    return () => controller.abort();
  }, [missing, attempt]);
  const rows = result?.missing === missing ? result.rows : [];
  for (const row of rows) if (row.status === "fulfilled") available.set(row.value.codigo, row.value.geometry);
  return { shapes: available, failed: rows.some(({ status }) => status === "rejected"), retry: () => setAttempt((value) => value + 1) };
}
