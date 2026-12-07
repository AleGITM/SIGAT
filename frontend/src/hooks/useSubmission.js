import { useRef, useState } from "react";

export default function useSubmission() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(operation) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await operation(); }
    catch (failure) { setError(failure.message); }
    finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit };
}
