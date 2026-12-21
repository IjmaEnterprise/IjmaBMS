import React, { createContext, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, clearToken, getToken, setToken } from './api';

export interface User {
  id: number;
  name: string;
  username: string;
  role: 'admin' | 'sales' | 'accounts';
  lang: 'en' | 'bn';
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  toggleLang: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
        setUser(res.user);
        i18n.changeLanguage(res.user.lang);
        localStorage.setItem('bms_lang', res.user.lang);
      })
      .catch(() => {
        clearToken();
      })
      .finally(() => setLoading(false));
  }, [i18n]);

  const login = async (username: string, password: string) => {
    const res = await api<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setToken(res.token);
    setUser(res.user);
    i18n.changeLanguage(res.user.lang);
    localStorage.setItem('bms_lang', res.user.lang);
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

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, toggleLang }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
