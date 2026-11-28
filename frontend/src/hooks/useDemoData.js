import { useSyncExternalStore } from "react";
import { demoStore } from "../services/demoStore.js";

export default function useDemoData() {
  return useSyncExternalStore(demoStore.subscribe, demoStore.getSnapshot, demoStore.getSnapshot);
}

export const demoActions = {
  saveRecord: demoStore.saveRecord,
  requestCancellation: demoStore.requestCancellation,
  reviewCancellation: demoStore.reviewCancellation,
  setAreaActive: demoStore.setAreaActive,
};
