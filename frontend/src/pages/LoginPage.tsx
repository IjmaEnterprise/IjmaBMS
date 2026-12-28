import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../AuthContext';

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const { login } = useAuth();

  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api<{ needsSetup: boolean }>('/api/auth/status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (needsSetup) {
        await api('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ name, username, password }),
        });
      }
      await login(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (needsSetup === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f6fa]">
        <div className="text-slate-400 text-sm font-medium">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f6fa] p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-[0_12px_40px_rgba(15,23,42,0.06)] border border-[#eef0f6] p-7 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white font-extrabold text-base flex items-center justify-center shadow-sm shadow-indigo-500/25">
              IE
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                {needsSetup ? t('setupTitle') : t('appName')}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {needsSetup ? t('setupSubtitle') : t('login')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => i18n.changeLanguage(i18n.language === 'en' ? 'bn' : 'en')}
            className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 transition"
          >
            {i18n.language === 'en' ? 'বাংলা' : 'EN'}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {needsSetup && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t('name')}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t('username')}</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t('password')}</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-sm shadow-sm shadow-indigo-500/25 transition-colors disabled:opacity-50"
          >
            {needsSetup ? t('createAdminBtn') : t('signInBtn')}
          </button>
        </form>
      </div>
    </div>
  );
}
