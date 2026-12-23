import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, session } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: !!session.token, user: null, roles: [], activeRole: session.role });

  const applySession = useCallback((data) => {
    const roleCodes = data.roles.map((r) => r.code);
    const active = roleCodes.includes(session.role) ? session.role : roleCodes[0] || null;
    session.role = active;
    setState({ loading: false, user: data.user, roles: data.roles, activeRole: active });
  }, []);

  const refresh = useCallback(async () => {
    if (!session.token) { setState({ loading: false, user: null, roles: [], activeRole: null }); return; }
    // Only an authentication failure ends the session. Network drops, rate limits or server
    // hiccups (common on mobile data) are retried with back-off instead of signing the user out.
    for (const wait of [0, 1000, 3000, 6000, 10000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try { applySession(await api.get('/auth/me')); return; } catch (e) {
        if (e?.status === 401 || e?.status === 403) { session.token = null; break; }
      }
    }
    setState({ loading: false, user: null, roles: [], activeRole: null });
  }, [applySession]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onLogout = () => setState({ loading: false, user: null, roles: [], activeRole: null });
    window.addEventListener('bjas:logout', onLogout);
    return () => window.removeEventListener('bjas:logout', onLogout);
  }, []);

  const value = useMemo(() => ({
    ...state,
    permissions: new Set(state.roles.find((r) => r.code === state.activeRole)?.permissions || []),
    signIn(data) { session.token = data.token; session.guestToken = null; applySession(data); },
    signOut() { session.token = null; session.role = null; session.guestToken = null; setState({ loading: false, user: null, roles: [], activeRole: null }); },
    switchRole(code) { session.role = code; setState((s) => ({ ...s, activeRole: code })); },
    hasRole: (...codes) => codes.includes(state.activeRole),
    can: (perm) => state.activeRole === 'SYSTEM_ADMIN' || (state.roles.find((r) => r.code === state.activeRole)?.permissions || []).includes(perm),
    refresh,
  }), [state, applySession, refresh]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
