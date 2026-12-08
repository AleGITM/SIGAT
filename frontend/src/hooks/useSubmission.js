import { useRef, useState } from "react";

export default function useSubmission() {
  const running = useRef(false);
  const unconfirmedOperation = useRef(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(operation) {
    if (running.current) return;
    const send = unconfirmedOperation.current ?? operation;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await send();
      unconfirmedOperation.current = null;
      setUnconfirmed(false);
    } catch (failure) {
      const pending = failure.code === "REQUEST_UNCONFIRMED";
      unconfirmedOperation.current = pending ? send : null;
      setUnconfirmed(pending);
      setError(failure.message);
    }
    finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit, unconfirmed };
}
