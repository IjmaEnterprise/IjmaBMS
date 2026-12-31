import React, { createContext, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, clearToken, getToken, setToken } from './api';
import {
  hasPerm,
  ROLE_PRESETS,
  type BoolPermKey,
  type Role,
  type UserPermissions,
} from './lib/permissions';

export interface User {
  id: number;
  name: string;
  username: string;
  role: Role;
  lang: 'en' | 'bn';
  permissions: UserPermissions;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  can: (perm: BoolPermKey) => boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  toggleLang: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(raw: User): User {
  return {
    ...raw,
    permissions: raw.permissions || ROLE_PRESETS[raw.role] || ROLE_PRESETS.sales,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { i18n } = useTranslation();

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }

    api<{ user: User }>('/api/auth/me')
      .then((res) => {
        const u = normalizeUser(res.user);
        setUser(u);
        i18n.changeLanguage(u.lang);
        localStorage.setItem('bms_lang', u.lang);
      })
      .catch(() => {
        clearToken();
      })
      .finally(() => setLoading(false));
  }, [i18n]);

  useEffect(() => {
    const onUnauthorized = () => {
      clearToken();
      setUser(null);
    };
    window.addEventListener('bms:unauthorized', onUnauthorized);
    return () => window.removeEventListener('bms:unauthorized', onUnauthorized);
  }, []);

  const login = async (username: string, password: string) => {
    const res = await api<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    const u = normalizeUser(res.user);
    setToken(res.token);
    setUser(u);
    i18n.changeLanguage(u.lang);
    localStorage.setItem('bms_lang', u.lang);
  };

  const logout = () => {
    clearToken();
    setUser(null);
  };

  const toggleLang = async () => {
    const next = i18n.language === 'en' ? 'bn' : 'en';
    i18n.changeLanguage(next);
    localStorage.setItem('bms_lang', next);
    if (user) {
      await api('/api/auth/lang', {
        method: 'PATCH',
        body: JSON.stringify({ lang: next }),
      }).catch(() => {});
      setUser({ ...user, lang: next });
    }
  };

  const can = (perm: BoolPermKey) => hasPerm(user, perm);

  return (
    <AuthContext.Provider value={{ user, loading, can, login, logout, toggleLang }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
