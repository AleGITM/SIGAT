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
      const password = data.get("password");
      if (Array.from(password).length < 12 || new TextEncoder().encode(password).length > 72) {
        throw new Error("Usa al menos 12 caracteres y no más de 72 bytes para la contraseña.");
      }
      if (password !== data.get("confirmacion")) throw new Error("Las contraseñas deben coincidir.");
      await accountRequests.submit({ nombre: data.get("nombre").trim(), email: data.get("email").trim(), password });
      setSent(true);
    });
  }

  return <>
    <h1 id="login-title">Solicitar cuenta</h1>
    {sent ? <p role="status">Solicitud recibida. Si el correo está disponible, la administración revisará tu solicitud antes de habilitar el acceso.</p>
      : <form onSubmit={send} aria-busy={busy}>
        <label htmlFor="request-name">Nombre completo</label>
        <input id="request-name" name="nombre" autoComplete="name" maxLength={100} required disabled={busy} />
        <label htmlFor="request-email">Correo electrónico</label>
        <input id="request-email" name="email" type="email" autoComplete="username" maxLength={254} required disabled={busy} />
        <label htmlFor="request-password">Contraseña nueva</label>
        <input id="request-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72}
          required disabled={busy} aria-describedby="request-password-note" />
        <p id="request-password-note" className="login-hint">Entre 12 caracteres y 72 bytes.</p>
        <label htmlFor="request-confirmation">Confirmar contraseña</label>
        <input id="request-confirmation" name="confirmacion" type="password" autoComplete="new-password" minLength={12} maxLength={72}
          required disabled={busy} />
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="login-submit" type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar solicitud"}</button>
      </form>}
    <button className="login-guest" type="button" onClick={onBack} disabled={busy}>Volver a iniciar sesión</button>
  </>;
}
