import * as React from 'react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { setTokens } from '@/lib/api';

interface User {
  id: string; email: string; firstName: string; lastName: string;
  phone?: string; role: string; permissions: string[];
  employee?: { id: string; position?: string } | null;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasPermission: (perm: string) => boolean;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const token = localStorage.getItem('accessToken');
      if (token) {
        setTokens(token, localStorage.getItem('refreshToken'));
        await refreshUser();
      }
      setLoading(false);
    })();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    setTokens(res.data.accessToken, res.data.refreshToken);
    setUser(res.data.user);
  };

  const logout = () => {
    api.post('/auth/logout').catch(() => {});
    setTokens(null, null);
    setUser(null);
    window.location.href = '/login';
  };

  const hasPermission = (perm: string) =>
    !!user && (user.permissions.includes('*') || user.permissions.includes(perm));

  return <Ctx.Provider value={{ user, loading, login, logout, hasPermission, refreshUser }}>{children}</Ctx.Provider>;
}
