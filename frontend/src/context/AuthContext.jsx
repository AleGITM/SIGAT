import { useEffect, useRef, useState } from "react";
import { AuthContext } from "./authState";
import { authService } from "../services/authService";
import { canAccessRecord, canModifyRecord, hasPermission } from "../config/permissions";

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const operation = useRef(0);
  useEffect(() => {
    let active = true;
    const current = ++operation.current;
    authService.getSession().then((session) => {
      if (active && current === operation.current) { setUser(session); setLoading(false); }
    }).catch(() => {
      if (active && current === operation.current) { setUser(null); setLoading(false); }
    });
    return () => { active = false; };
  }, []);
  async function login(credentials) {
    const current = ++operation.current;
    const session = await authService.login(credentials);
    if (current === operation.current) { setUser(session); setLoading(false); }
    return session;
  }
  async function logout() {
    operation.current++;
    await authService.logout();
    setUser(null);
    setLoading(false);
  }
  return <AuthContext.Provider value={{ user, loading, isAuthenticated: Boolean(user), login, logout, hasPermission: (permission) => hasPermission(user, permission), canAccessRecord: (permission, record) => canAccessRecord(user, permission, record), canModifyRecord: (permission, original, destination) => canModifyRecord(user, permission, original, destination) }}>{children}</AuthContext.Provider>;
}
