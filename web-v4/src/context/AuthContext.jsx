import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const AuthContext = createContext(null);

const ADMIN_ROLES = new Set(['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant']);

function normalizeUser(raw) {
  if (!raw) return null;
  const roles =
    Array.isArray(raw.roles) && raw.roles.length > 0
      ? raw.roles
      : raw.role
      ? [raw.role]
      : ['membre'];
  return {
    ...raw,
    role: raw.role || roles[0] || 'membre',
    roles,
    firstName: raw.first_name ?? raw.firstName ?? '',
    lastName: raw.last_name ?? raw.lastName ?? '',
    totpEnabled: Boolean(raw.totp_enabled ?? raw.totpEnabled),
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/api/auth/me');
      setUser(normalizeUser(data?.user || data || null));
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email, password, totpCode) => {
    const payload = totpCode
      ? { email, password, totp_code: totpCode }
      : { email, password };
    const data = await api.post('/api/auth/login', payload);
    if (data?.requires2FA || data?.requires2fa) {
      return { ...data, requires2fa: true };
    }
    setUser(normalizeUser(data?.user || null));
    return data;
  }, []);

  const verify2FA = useCallback(async (code, tempToken) => {
    const data = await api.post('/api/auth/2fa/verify', {
      code,
      ...(tempToken ? { tempToken } : {}),
    });
    if (data?.user) {
      setUser(normalizeUser(data.user));
    }
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api.post('/api/auth/register', payload);
    if (data?.user) {
      setUser(normalizeUser(data.user));
    }
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setUser(null);
    }
  }, []);

  const hasRole = useCallback(
    (...roles) => {
      if (!user) return false;
      const userRoles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role];
      return userRoles.some((r) => roles.includes(r));
    },
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isAdmin: Boolean(user && (user.roles || [user.role]).some((r) => ADMIN_ROLES.has(r))),
      isSuperAdmin: Boolean(user && (user.roles || [user.role]).includes('administrateur')),
      isCoach: Boolean(user && (user.roles || [user.role]).some((r) => ['encadrant', 'administrateur', 'president'].includes(r))),
      hasRole,
      login,
      verify2FA,
      register,
      logout,
      refresh,
    }),
    [user, loading, hasRole, login, verify2FA, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
