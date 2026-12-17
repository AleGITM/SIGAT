import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { setAnalysisUser } from "../services/analysisStore";
import { AuthContext } from "./authState";
import { authService } from "../services/authService";
import { beginSessionChange, sessionSignals } from "../services/api";
import { canAccessRecord, canModifyRecord, hasPermission } from "../config/permissions";

export default function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: true, sessionEnded: false, suspended: false, connectionError: false, sessionVersion: 0 });
  const active = useRef(null);
  const operation = useRef(0);
  const changing = useRef(false);
  const read = useRef(null);
  const timer = useRef(null);
  const retry = useRef(null);
  const needsVerification = useRef(false);

  const isSessionUsable = useCallback((version) =>
    Boolean(!changing.current && active.current && active.current.version === version
      && !active.current.suspended && Date.now() < active.current.deadline), []);

  useEffect(() => {
    function suspend() {
      if (!active.current || Date.now() < active.current.deadline) return;
      if (!active.current.suspended) {
        active.current.suspended = true;
        beginSessionChange();
        setState((previous) => ({ ...previous, suspended: true }));
      }
    }
    function expired() {
      if (changing.current) return;
      operation.current++;
      beginSessionChange();
      read.current?.abort();
      clearTimeout(timer.current);
      active.current = null;
      needsVerification.current = false;
      setState((previous) => ({ user: null, loading: false, sessionEnded: previous.sessionEnded || Boolean(previous.user),
        suspended: false, connectionError: false, sessionVersion: operation.current }));
    }
    async function refresh() {
      if (changing.current) return;
      suspend();
      read.current?.abort();
      const controller = new AbortController();
      read.current = controller;
      const current = operation.current;
      try {
        const session = await authService.getSession(controller.signal);
        if (controller.signal.aborted || current !== operation.current) return;
        if (!session) expired();
        else accept(session, current);
      } catch {
        if (!controller.signal.aborted && current === operation.current) {
          needsVerification.current = true;
          suspend();
          setState((previous) => ({ ...previous, loading: false, connectionError: true }));
        }
      }
    }
    function onDeadline() {
      suspend();
      void refresh();
    }
    function accept({ user, deadline }, version) {
      clearTimeout(timer.current);
      needsVerification.current = false;
      active.current = { deadline, version, suspended: deadline <= Date.now() };
      if (!active.current.suspended) timer.current = setTimeout(onDeadline, Math.max(0, deadline - Date.now()));
      setState({ user, loading: false, sessionEnded: false, suspended: active.current.suspended, connectionError: false, sessionVersion: version });
    }
    const onFocus = () => { if (active.current || needsVerification.current) void refresh(); };
    const onVisibility = () => { if (document.visibilityState === "visible") onFocus(); };
    const onOffline = () => {
      if (!active.current) return;
      suspend();
      setState((previous) => ({ ...previous, connectionError: true }));
    };
    retry.current = { refresh, accept };
    sessionSignals.addEventListener("expired", expired);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    // StrictMode desmonta el primer efecto antes de iniciar la lectura.
    let mounted = true;
    queueMicrotask(() => { if (mounted) void refresh(); });
    const interval = window.setInterval(onVisibility, 30_000);
    return () => {
      mounted = false;
      read.current?.abort();
      clearTimeout(timer.current);
      sessionSignals.removeEventListener("expired", expired);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, []);

  async function changeSession(action) {
    const current = ++operation.current;
    changing.current = true;
    beginSessionChange();
    read.current?.abort();
    try {
      const session = await action();
      if (current === operation.current) {
        beginSessionChange();
        if (session) retry.current.accept(session, current);
        else {
          clearTimeout(timer.current);
          active.current = null;
          needsVerification.current = false;
          setState({ user: null, loading: false, sessionEnded: false, suspended: false, connectionError: false, sessionVersion: current });
        }
      }
      return session?.user ?? null;
    } finally {
      if (current === operation.current) changing.current = false;
    }
  }
  const login = (credentials) => changeSession(() => authService.login(credentials));
  const logout = () => changeSession(async () => { await authService.logout(); return null; });
  const changePassword = (body) => changeSession(() => authService.changePassword(body));
  const user = state.suspended ? null : state.user;
  useLayoutEffect(() => {
    if (!state.loading) setAnalysisUser(user?.id);
  }, [state.loading, user?.id]);
  return <AuthContext.Provider value={{ ...state, user, isAuthenticated: Boolean(user), login, logout, changePassword, isSessionUsable,
    retrySession: () => retry.current.refresh(), hasPermission: (permission) => hasPermission(user, permission),
    canAccessRecord: (permission, record) => canAccessRecord(user, permission, record),
    canModifyRecord: (permission, original, destination) => canModifyRecord(user, permission, original, destination) }}>{children}</AuthContext.Provider>;
}
