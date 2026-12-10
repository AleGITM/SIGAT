import { useEffect, useState } from "react";
import { ROLE_LABELS } from "../config/permissions";

export default function LocalDevelopmentAccounts({ disabled, onSelect }) {
  const [accounts, setAccounts] = useState([]);
  useEffect(() => {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return;
    const controller = new AbortController();
    fetch("/__sigat/cuentas-locales", {
      headers: { "X-SIGAT-Local-Login": "1" },
      cache: "no-store",
      signal: controller.signal,
    }).then((response) => {
      if (response.ok && response.headers.get("Content-Type")?.includes("application/json")) return response.json();
      return [];
    }).then((data) => {
      if (Array.isArray(data)) setAccounts(data);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  return accounts.length > 0 && <details className="login-local-accounts" open>
    <summary>Cuentas de prueba locales</summary>
    <ul>
      {accounts.map((account) => <li key={account.email}>
        <button type="button" disabled={disabled} onClick={() => onSelect(account)}>
          <strong>{account.name} · {ROLE_LABELS[account.role]}</strong>
          <span>{account.email}</span>
          <span>Contraseña <code>{account.password}</code></span>
        </button>
      </li>)}
    </ul>
  </details>;
}
