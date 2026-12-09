import { useCallback, useEffect, useRef, useState } from "react";

const reuseMs = 5000;

export default function usePublicRead(read, initialData, enabled, { revalidateAfterRecentFocus = false } = {}) {
  const [state, setState] = useState({ data: initialData, loading: true, error: "", awaitingSync: false });
  const inFlight = useRef(null);
  const lastSuccess = useRef(-Infinity);
  const active = useRef(false);
  const revalidation = useRef(null);

  const cancelRevalidation = useCallback(() => {
    if (revalidation.current === null) return;
    clearTimeout(revalidation.current);
    revalidation.current = null;
  }, []);

  const refresh = useCallback(({ afterWrite = false, reuseRecent = false } = {}) => {
    if (inFlight.current && !afterWrite) return inFlight.current.promise;
    if (reuseRecent && performance.now() - lastSuccess.current < reuseMs) return;

    cancelRevalidation();
    lastSuccess.current = -Infinity;
    inFlight.current?.controller.abort();
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: "",
      awaitingSync: afterWrite || previous.awaitingSync }));
    const promise = read(controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      lastSuccess.current = performance.now();
      setState({ data, loading: false, error: "", awaitingSync: false });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setState((previous) => ({ ...previous, loading: false, error: error.message }));
      }
    }).finally(() => {
      if (inFlight.current?.controller === controller) inFlight.current = null;
    });
    inFlight.current = { controller, promise };
    return promise;
  }, [cancelRevalidation, read]);

  const invalidateAfterWrite = useCallback(() => {
    lastSuccess.current = -Infinity;
    if (active.current) return refresh({ afterWrite: true });
    inFlight.current?.controller.abort();
    inFlight.current = null;
  }, [refresh]);

  useEffect(() => () => {
    inFlight.current?.controller.abort();
    inFlight.current = null;
  }, []);

  useEffect(() => {
    active.current = enabled;
    if (!enabled) return;
    let mounted = true;
    const update = () => refresh({ reuseRecent: true });
    queueMicrotask(() => { if (mounted) update(); });
    function onFocus() {
      const remaining = reuseMs - (performance.now() - lastSuccess.current);
      if (!revalidateAfterRecentFocus || inFlight.current || remaining <= 0) return update();
      if (revalidation.current !== null) return;
      revalidation.current = setTimeout(() => {
        revalidation.current = null;
        if (mounted) void refresh();
      }, Math.ceil(remaining));
    }
    window.addEventListener("focus", onFocus);
    return () => {
      active.current = false;
      mounted = false;
      cancelRevalidation();
      window.removeEventListener("focus", onFocus);
    };
  }, [cancelRevalidation, enabled, refresh, revalidateAfterRecentFocus]);

  return { ...state, refresh, invalidateAfterWrite };
}
