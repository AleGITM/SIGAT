import { useSyncExternalStore } from "react";
import { analysisStore } from "../services/analysisStore.js";

export default function useAnalysisZones() {
  return useSyncExternalStore(analysisStore.subscribe, analysisStore.getSnapshot, analysisStore.getSnapshot);
}
