import { useState } from "react";
import useSubmission from "../hooks/useSubmission";
import { accountRequests } from "../services/accountRequests";

export default function AccountRequestForm({ onBack }) {
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmission();

  function send(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void submit(async () => {
      await accountRequests.submit({ nombre: data.get("nombre").trim(), email: data.get("email").trim() });
      setSent(true);
    });
  }

  return <>
    <h1 id="login-title">Solicitar cuenta</h1>
    {sent ? <p role="status">Solicitud recibida. La administración la revisará y, si la aprueba, te entregará una contraseña temporal para tu primer ingreso.</p>
      : <form onSubmit={send} aria-busy={busy}>
        <label htmlFor="request-name">Nombre completo</label>
        <input id="request-name" name="nombre" autoComplete="name" maxLength={100} required disabled={busy} />
        <label htmlFor="request-email">Correo electrónico</label>
        <input id="request-email" name="email" type="email" autoComplete="username" maxLength={254} required disabled={busy} />
        <p className="login-hint">No necesitas crear una contraseña. Si tu solicitud se aprueba, recibirás una temporal y la cambiarás al entrar.</p>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="login-submit" type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar solicitud"}</button>
      </form>}
    <button className="login-text-button" type="button" onClick={onBack} disabled={busy}>Volver a iniciar sesión</button>
  </>;
}
