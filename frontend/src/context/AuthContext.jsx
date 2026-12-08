import { useEffect, useRef, useState } from "react";
import { AuthContext } from "./authState";
import { authService } from "../services/authService";
import { beginSessionChange, sessionSignals } from "../services/api";
import { canAccessRecord, canModifyRecord, hasPermission } from "../config/permissions";

export default function AuthProvider({ children }) {
  const [{ user, loading, sessionEnded }, setSession] = useState({ user: null, loading: true, sessionEnded: false });
  const operation = useRef(0);
  const changing = useRef(false);
  const read = useRef(null);
  useEffect(() => {
    function expired() {
      if (changing.current) return;
      operation.current++;
      beginSessionChange();
      read.current?.abort();
      setSession((previous) => ({ user: null, loading: false, sessionEnded: previous.sessionEnded || Boolean(previous.user) }));
    }
    async function refresh() {
      if (changing.current) return;
      read.current?.abort();
      const controller = new AbortController();
      read.current = controller;
      const current = operation.current;
      try {
        const session = await authService.getSession(controller.signal);
        if (controller.signal.aborted || current !== operation.current) return;
        if (!session) {
          expired();
        } else {
          setSession((previous) => {
            const prior = previous.user;
            const unchanged = prior && Object.keys(session).every((key) => session[key] === prior[key]);
            return unchanged ? previous : { user: session, loading: false, sessionEnded: false };
          });
        }
      } catch {
        if (!controller.signal.aborted && current === operation.current) {
          setSession((previous) => previous.loading ? { ...previous, loading: false } : previous);
        }
      }
    }
    const onFocus = () => { if (user) refresh(); };
    sessionSignals.addEventListener("expired", expired);
    window.addEventListener("focus", onFocus);
    if (loading) refresh();
    const interval = user ? window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30_000) : null;
    return () => {
      read.current?.abort();
      window.removeEventListener("focus", onFocus);
      sessionSignals.removeEventListener("expired", expired);
      if (interval !== null) window.clearInterval(interval);
    };
  }, [loading, user]);

  async function changeSession(action) {
    const current = ++operation.current;
    changing.current = true;
    beginSessionChange();
    read.current?.abort();
    try {
      const user = await action();
      if (current === operation.current) {
        beginSessionChange();
        setSession({ user, loading: false, sessionEnded: false });
      }
      return user;
    } finally {
      if (current === operation.current) changing.current = false;
    }
  }
  const login = (credentials) => changeSession(() => authService.login(credentials));
  const logout = () => changeSession(async () => { await authService.logout(); return null; });
  return <AuthContext.Provider value={{ user, loading, sessionEnded, isAuthenticated: Boolean(user), login, logout, hasPermission: (permission) => hasPermission(user, permission), canAccessRecord: (permission, record) => canAccessRecord(user, permission, record), canModifyRecord: (permission, original, destination) => canModifyRecord(user, permission, original, destination) }}>{children}</AuthContext.Provider>;
}
