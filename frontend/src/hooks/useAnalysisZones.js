import { useSyncExternalStore } from "react";
import { useAuth } from "../context/useAuth";
import { analysisStore } from "../services/analysisStore.js";

export default function useAnalysisZones() {
  const { user } = useAuth();
  const state = useSyncExternalStore(analysisStore.subscribe, analysisStore.getSnapshot, analysisStore.getSnapshot);
  return user ? state : { ...state, zones: state.zones.filter((zone) => zone.official) };
}
