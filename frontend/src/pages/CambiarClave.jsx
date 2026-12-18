import { useState } from "react";
import logoSigat from "../assets/logo-sigat-claro.webp";
import photos from "../data/inicio.json";
import { useAuth } from "../context/useAuth";
import useSubmission from "../hooks/useSubmission";
import "./Login.css";

const photo = photos[0];

export default function CambiarClave() {
  const { user, changePassword, logout } = useAuth();
  const { busy, error, submit } = useSubmission();
  const [closing, setClosing] = useState(false);

  function send(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const actual = data.get("actual");
    const nueva = data.get("nueva");
    void submit(async () => {
      if (Array.from(nueva).length < 12 || new TextEncoder().encode(nueva).length > 72) {
        throw new Error("Usa al menos 12 caracteres y no más de 72 bytes para la nueva contraseña.");
      }
      if (nueva !== data.get("confirmacion")) throw new Error("Las contraseñas nuevas deben coincidir.");
      if (nueva === actual) throw new Error("La nueva contraseña debe ser distinta de la temporal.");
      await changePassword({ actual, nueva });
    });
  }

  return <main className="login-page">
    <aside className="login-showcase">
      <div aria-hidden="true" className="login-backdrop"
        style={{ backgroundImage: `url(${photo.src})`, backgroundPosition: `50% ${photo.position}%` }} />
      <img className="login-logo" src={logoSigat} width="420" height="191" alt="SIGAT — Sistema de Gestión y Análisis Territorial" />
      <div className="login-showcase-text">
        <h2>Bienvenido{user?.name ? `, ${user.name}` : ""}</h2>
      </div>
    </aside>
    <div className="login-shell">
      <section className="login-card" aria-labelledby="clave-title">
        <h1 id="clave-title">Crea tu contraseña</h1>
        <p className="login-intro">Tu cuenta usa una contraseña temporal. Antes de continuar, reemplázala por una que solo tú conozcas.</p>
        <form onSubmit={send} noValidate aria-busy={busy}>
          <label htmlFor="clave-actual">Contraseña temporal</label>
          <input id="clave-actual" name="actual" type="password" autoComplete="current-password" required disabled={busy} />
          <label htmlFor="clave-nueva">Nueva contraseña</label>
          <input id="clave-nueva" name="nueva" type="password" autoComplete="new-password" minLength={12} maxLength={72}
            required disabled={busy} aria-describedby="clave-nota" />
          <p id="clave-nota" className="login-hint">Al menos 12 caracteres.</p>
          <label htmlFor="clave-confirmacion">Confirmar nueva contraseña</label>
          <input id="clave-confirmacion" name="confirmacion" type="password" autoComplete="new-password" minLength={12} maxLength={72}
            required disabled={busy} />
          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="login-submit" type="submit" disabled={busy || closing}>{busy ? "Guardando…" : "Guardar contraseña"}</button>
        </form>
        <button className="login-text-button" type="button" disabled={busy || closing}
          onClick={() => { setClosing(true); void logout().finally(() => setClosing(false)); }}>Cerrar sesión</button>
      </section>
      <p className="login-copy">© {new Date().getFullYear()} SIGAT. Todos los derechos reservados.</p>
    </div>
  </main>;
}
