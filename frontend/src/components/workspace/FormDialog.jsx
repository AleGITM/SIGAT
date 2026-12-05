import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { Dialog } from "./Workspace";

export default function FormDialog({ title, dirty, onClose, size, children }) {
  const blocker = useBlocker(dirty);
  const [confirmClose, setConfirmClose] = useState(false);
  const confirming = confirmClose || blocker.state === "blocked";
  const resumeButton = useRef(null);
  const previousFocus = useRef(null);

  useLayoutEffect(() => {
    if (confirming) {
      previousFocus.current = document.activeElement;
      resumeButton.current?.focus();
    } else if (previousFocus.current instanceof HTMLElement) {
      previousFocus.current.focus({ preventScroll: true });
      previousFocus.current = null;
    }
  }, [confirming]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function resume() {
    if (blocker.state === "blocked") blocker.reset();
    setConfirmClose(false);
  }

  function dismiss() {
    if (confirming) resume();
    else if (dirty) setConfirmClose(true);
    else onClose();
  }

  function discard() {
    if (blocker.state === "blocked") blocker.proceed();
    else onClose();
  }

  return <Dialog title={confirming ? "¿Descartar los cambios sin guardar?" : title} onClose={dismiss} size={confirming ? undefined : size}>
    <div hidden={confirming}>{children(dismiss)}</div>
    {confirming && <>
      <p className="ws-note">Si sales del formulario, perderás los cambios de este registro.</p>
      <div className="ws-form-footer">
        <button className="ws-button ws-secondary" type="button" onClick={discard}>Descartar cambios</button>
        <button className="ws-button" ref={resumeButton} type="button" onClick={resume}>Seguir editando</button>
      </div>
    </>}
  </Dialog>;
}
