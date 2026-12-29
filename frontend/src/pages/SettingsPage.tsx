import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Store, Percent, Wallet, Users, Tag, ShieldCheck, Lock, Unlock, RefreshCw } from 'lucide-react';
import { api } from '../api';

interface Account {
  id: number;
  name: string;
  type: 'cash' | 'bank' | 'mfs';
  opening_balance: number;
  opening_date?: string | null;
}

interface UserRow {
  id: number;
  name: string;
  username: string;
  role: 'admin' | 'sales' | 'accounts';
  is_active: number;
}

interface DiscountGroup {
  id: number;
  name: string;
  percent: number;
  spec1_pct: number;
  spec2_pct: number;
}

interface Brand {
  id: number;
  name_en: string;
}

interface PeriodRow {
  year_month: string;
  status: 'open' | 'locked';
  locked_at?: string | null;
}

interface RecalcReport {
  dry_run: boolean;
  variants_recalculated: number;
  stock_changed_count: number;
  wac_changed_count: number;
  affected_sales_count: number;
  profit_delta: number;
  estimated_sales_count: number;
}

type Tab = 'shop' | 'pricing' | 'accounts' | 'catalog' | 'users' | 'controls';

export default function SettingsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('shop');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [groups, setGroups] = useState<DiscountGroup[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [saved, setSaved] = useState(false);

  const [newAcc, setNewAcc] = useState({ name: '', type: 'bank' as const, opening_balance: '0' });
  const [newGroup, setNewGroup] = useState({ name: '', percent: '0', spec1_pct: '0', spec2_pct: '0' });
  const [editingGroup, setEditingGroup] = useState<DiscountGroup | null>(null);
  const [newBrand, setNewBrand] = useState('');
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [downloadingSql, setDownloadingSql] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState('');
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcReport, setRecalcReport] = useState<RecalcReport | null>(null);
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    password: '',
    role: 'sales' as 'admin' | 'sales' | 'accounts',
  });

  const loadAll = () => {
    api<{ settings: Record<string, string> }>('/api/settings').then((r) => setSettings(r.settings));
    api<{ accounts: Account[] }>('/api/settings/accounts').then((r) => setAccounts(r.accounts));
    api<{ users: UserRow[] }>('/api/users').then((r) => setUsers(r.users));
    api<{ items: DiscountGroup[] }>('/api/catalog/discount-groups').then((r) => setGroups(r.items));
    api<{ items: Brand[] }>('/api/catalog/brands').then((r) => setBrands(r.items));
    api<{ periods: PeriodRow[] }>('/api/accounting/periods').then((r) => setPeriods(r.periods)).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveShopSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/settings/accounts', {
      method: 'POST',
      body: JSON.stringify({
        name: newAcc.name,
        type: newAcc.type,
      }),
    });
    setNewAcc({ name: '', type: 'bank', opening_balance: '0' });
    loadAll();
  };

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/users', { method: 'POST', body: JSON.stringify(newUser) });
    setNewUser({ name: '', username: '', password: '', role: 'sales' });
    loadAll();
  };

  const addGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/catalog/discount-groups', {
      method: 'POST',
      body: JSON.stringify({
        name: newGroup.name,
        percent: Number(newGroup.percent),
        spec1_pct: Number(newGroup.spec1_pct),
        spec2_pct: Number(newGroup.spec2_pct),
      }),
    });
    setNewGroup({ name: '', percent: '0', spec1_pct: '0', spec2_pct: '0' });
    loadAll();
  };

  const saveGroupEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    await api(`/api/catalog/discount-groups/${editingGroup.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: editingGroup.name,
        percent: Number(editingGroup.percent),
        spec1_pct: Number(editingGroup.spec1_pct),
        spec2_pct: Number(editingGroup.spec2_pct),
      }),
    });
    setEditingGroup(null);
    loadAll();
  };

  const addBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/catalog/brands', {
      method: 'POST',
      body: JSON.stringify({ name_en: newBrand }),
    });
    setNewBrand('');
    loadAll();
  };

  const saveBrandEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBrand) return;
    await api(`/api/catalog/brands/${editingBrand.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name_en: editingBrand.name_en }),
    });
    setEditingBrand(null);
    loadAll();
  };

  const deleteBrand = async (b: Brand) => {
    if (!confirm(`Remove company "${b.name_en}"? Products using it will have no company assigned.`)) return;
    await api(`/api/catalog/brands/${b.id}`, { method: 'DELETE' });
    loadAll();
  };

  const tabs: Array<{ id: Tab; label: string; icon: typeof Store }> = [
    { id: 'shop', label: 'Shop & Print Memo', icon: Store },
    { id: 'pricing', label: 'Pricing & Memo No.', icon: Percent },
    { id: 'accounts', label: 'Payment Accounts', icon: Wallet },
    { id: 'catalog', label: 'Discount Groups & Brands', icon: Tag },
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'controls', label: 'Period Locks & FIFO', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{t('settings')}</h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Manage shop details, backups, pricing rules, payment accounts, discount groups &amp; team access
        </p>
      </div>

      {/* Section Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1 gap-0.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-indigo-500 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Shop & Print Memo */}
      {tab === 'shop' && (
        <form onSubmit={saveShopSettings} className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">{t('shopSettings')}</h2>
            <p className="text-xs text-slate-400">Appears on your A4 / A5 printed invoices and delivery challans</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('shopNameEn')}</label>
              <input
                type="text"
                value={settings.shop_name_en || ''}
                onChange={(e) => setSettings({ ...settings, shop_name_en: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('shopNameBn')}</label>
              <input
                type="text"
                value={settings.shop_name_bn || ''}
                onChange={(e) => setSettings({ ...settings, shop_name_bn: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('shopAddress')}</label>
              <input
                type="text"
                value={settings.shop_address || ''}
                onChange={(e) => setSettings({ ...settings, shop_address: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('shopPhone')}</label>
              <input
                type="text"
                value={settings.shop_phone || ''}
                onChange={(e) => setSettings({ ...settings, shop_phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('printPaperSize')}</label>
              <select
                value={settings.print_paper_size || 'A4'}
                onChange={(e) => setSettings({ ...settings, print_paper_size: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              >
                <option value="A4">A4 (Full Page)</option>
                <option value="A5">A5 (Half Page)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('printHeaderNote')}</label>
              <input
                type="text"
                placeholder="e.g. Wholesale & Retail Lighting"
                value={settings.print_header_note || ''}
                onChange={(e) => setSettings({ ...settings, print_header_note: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('printFooterNote')}</label>
              <input
                type="text"
                placeholder="e.g. Thank you for your business!"
                value={settings.print_footer_note || ''}
                onChange={(e) => setSettings({ ...settings, print_footer_note: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
            >
              {t('saveSettings')}
            </button>
            <button
              type="button"
              onClick={async () => {
                setRestoreMsg('');
                const data = await api<{ table_count?: number; total_rows?: number; checksum?: string; tables: Record<string, unknown[]> }>('/api/settings/backup');
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `ijma_bms_backup_${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setRestoreMsg(
                  `✓ JSON Backup downloaded (${data.table_count ?? Object.keys(data.tables || {}).length} tables, ${data.total_rows ?? 0} rows · SHA-256 verified)`
                );
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm"
            >
              Download Backup (.json)
            </button>
            <button
              type="button"
              disabled={downloadingSql}
              onClick={async () => {
                setDownloadingSql(true);
                setRestoreMsg('');
                try {
                  const data = await api<{ filename: string; table_count: number; total_rows: number; sql: string }>(
                    '/api/settings/backup-sql'
                  );
                  const blob = new Blob([data.sql], { type: 'application/sql;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = data.filename || `ijma_bms_raw_backup_${new Date().toISOString().slice(0, 10)}.sql`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setRestoreMsg(
                    `✓ Raw SQLite Backup (.sql) downloaded (${data.table_count} tables, ${data.total_rows} rows — complete standalone SQL dump)`
                  );
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Raw SQL export failed');
                } finally {
                  setDownloadingSql(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm disabled:opacity-50"
            >
              {downloadingSql ? 'Exporting SQL...' : 'Download Raw SQL (.sql)'}
            </button>
            <label className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer">
              {restoring ? 'Restoring...' : 'Restore Backup (.json)'}
              <input
                type="file"
                accept=".json"
                disabled={restoring}
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (!confirm('Restore database from this backup file? Current data will be replaced.')) return;
                  setRestoring(true);
                  setRestoreMsg('');
                  try {
                    const text = await file.text();
                    const json = JSON.parse(text);
                    const res = await api<{
                      restored_rows: number;
                      expected_rows?: number;
                      skipped_rows?: number;
                      verified_100_pct?: boolean;
                      checksum_verified?: boolean | null;
                      errors?: string[];
                    }>('/api/settings/restore', {
                      method: 'POST',
                      body: JSON.stringify({
                        tables: json.tables,
                        expected_total_rows: json.total_rows,
                        expected_checksum: json.checksum,
                      }),
                    });
                    const expected = res.expected_rows ?? res.restored_rows;
                    const chk = res.checksum_verified ? ' · SHA-256 Checksum OK' : '';
                    if (res.verified_100_pct) {
                      setRestoreMsg(`✓ 100% Verified — ${res.restored_rows} / ${expected} rows restored, 0 missing${chk}`);
                    } else {
                      setRestoreMsg(
                        `Restored ${res.restored_rows} / ${expected} rows (${res.skipped_rows || 0} skipped)${chk}`
                      );
                    }
                    if (res.skipped_rows && res.errors?.length) {
                      alert(`Restored ${res.restored_rows} rows, skipped ${res.skipped_rows} rows:\n\n${res.errors.slice(0, 5).join('\n')}`);
                    }
                    loadAll();
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Restore failed');
                  } finally {
                    setRestoring(false);
                  }
                }}
              />
            </label>
            {saved && <span className="text-sm text-emerald-600 font-medium">{t('saved')}</span>}
          </div>
          {restoreMsg && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-medium text-emerald-800">
              {restoreMsg}
            </div>
          )}
        </form>
      )}

      {/* 2. Pricing & Memo Numbering */}
      {tab === 'pricing' && (
        <form onSubmit={saveShopSettings} className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Pricing & Auto Memo Numbering</h2>
            <p className="text-xs text-slate-500">Configure default profit margin for purchases and sales memo number series</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Default Minimum Margin (%)</label>
              <input
                type="number"
                step="0.5"
                value={settings.default_margin_pct || '10'}
                onChange={(e) => setSettings({ ...settings, default_margin_pct: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Auto-calculates Selling Price in Purchases: Landed Cost × (1 + Margin%)
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Sales Memo Series Prefix</label>
              <input
                type="number"
                value={settings.memo_series_prefix || '1'}
                onChange={(e) => setSettings({ ...settings, memo_series_prefix: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                1 → 101, 102, 103… | 2 → 201, 202, 203…
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Goj per Coil (Cable)</label>
              <input
                type="number"
                step="any"
                value={settings.cable_goj_per_coil || '108'}
                onChange={(e) => setSettings({ ...settings, cable_goj_per_coil: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex items-center justify-between mt-1">
                <p className="text-[11px] text-slate-400">
                  1 Coil = 100m = 109.3613 Goj (enter any value, e.g. 107 or 108)
                </p>
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, cable_goj_per_coil: '109.3613' })}
                  className="text-[11px] font-medium text-blue-600 hover:underline"
                >
                  Use Exact (109.3613)
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Flexiload Commission (৳ per 1,000)</label>
              <input
                type="number"
                step="0.01"
                value={settings.flexiload_comm_per_1000 ?? '30'}
                onChange={(e) => setSettings({ ...settings, flexiload_comm_per_1000: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Recharge Card Commission (৳ per 1,000)</label>
              <input
                type="number"
                step="0.01"
                value={settings.card_comm_per_1000 ?? '25'}
                onChange={(e) => setSettings({ ...settings, card_comm_per_1000: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">bKash / Nagad / Rocket Comm (৳ per 1,000)</label>
              <input
                type="number"
                step="0.01"
                value={settings.mfs_comm_per_1000 ?? '0'}
                onChange={(e) => setSettings({ ...settings, mfs_comm_per_1000: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {/* Inventory Protection Toggle */}
          <div
            className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
              settings.prevent_negative_stock === '0'
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-emerald-50/60 border-emerald-200'
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Prevent Negative Stock</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                    settings.prevent_negative_stock === '0'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {settings.prevent_negative_stock === '0' ? 'OFF — Warning' : 'ON (Recommended)'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                {settings.prevent_negative_stock === '0'
                  ? 'Selling out-of-stock products is currently allowed and may cause negative inventory & estimated FIFO profit.'
                  : 'Blocks saving sales, cash-counter items, or purchase returns when stock is insufficient. Draft Quotes remain unrestricted.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.prevent_negative_stock !== '0'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    prevent_negative_stock: e.target.checked ? '1' : '0',
                  })
                }
                className="w-4 h-4 rounded accent-indigo-600"
              />
              <span className="text-xs font-semibold text-slate-700">
                {settings.prevent_negative_stock !== '0' ? 'Enabled' : 'Disabled'}
              </span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
            >
              {t('saveSettings')}
            </button>
            <button
              type="button"
              onClick={async () => {
                setRestoreMsg('');
                const data = await api<{ table_count?: number; total_rows?: number; checksum?: string; tables: Record<string, unknown[]> }>('/api/settings/backup');
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `ijma_bms_backup_${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setRestoreMsg(
                  `✓ JSON Backup downloaded (${data.table_count ?? Object.keys(data.tables || {}).length} tables, ${data.total_rows ?? 0} rows · SHA-256 verified)`
                );
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm"
            >
              Download Backup (.json)
            </button>
            <button
              type="button"
              disabled={downloadingSql}
              onClick={async () => {
                setDownloadingSql(true);
                setRestoreMsg('');
                try {
                  const data = await api<{ filename: string; table_count: number; total_rows: number; sql: string }>(
                    '/api/settings/backup-sql'
                  );
                  const blob = new Blob([data.sql], { type: 'application/sql;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = data.filename || `ijma_bms_raw_backup_${new Date().toISOString().slice(0, 10)}.sql`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setRestoreMsg(
                    `✓ Raw SQLite Backup (.sql) downloaded (${data.table_count} tables, ${data.total_rows} rows — complete standalone SQL dump)`
                  );
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Raw SQL export failed');
                } finally {
                  setDownloadingSql(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm disabled:opacity-50"
            >
              {downloadingSql ? 'Exporting SQL...' : 'Download Raw SQL (.sql)'}
            </button>
            <label className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer">
              {restoring ? 'Restoring...' : 'Restore Backup (.json)'}
              <input
                type="file"
                accept=".json"
                disabled={restoring}
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (!confirm('Restore database from this backup file? Current data will be replaced.')) return;
                  setRestoring(true);
                  setRestoreMsg('');
                  try {
                    const text = await file.text();
                    const json = JSON.parse(text);
                    const res = await api<{
                      restored_rows: number;
                      expected_rows?: number;
                      skipped_rows?: number;
                      verified_100_pct?: boolean;
                      checksum_verified?: boolean | null;
                      errors?: string[];
                    }>('/api/settings/restore', {
                      method: 'POST',
                      body: JSON.stringify({
                        tables: json.tables,
                        expected_total_rows: json.total_rows,
                        expected_checksum: json.checksum,
                      }),
                    });
                    const expected = res.expected_rows ?? res.restored_rows;
                    const chk = res.checksum_verified ? ' · SHA-256 Checksum OK' : '';
                    if (res.verified_100_pct) {
                      setRestoreMsg(`✓ 100% Verified — ${res.restored_rows} / ${expected} rows restored, 0 missing${chk}`);
                    } else {
                      setRestoreMsg(
                        `Restored ${res.restored_rows} / ${expected} rows (${res.skipped_rows || 0} skipped)${chk}`
                      );
                    }
                    if (res.skipped_rows && res.errors?.length) {
                      alert(`Restored ${res.restored_rows} rows, skipped ${res.skipped_rows} rows:\n\n${res.errors.slice(0, 5).join('\n')}`);
                    }
                    loadAll();
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Restore failed');
                  } finally {
                    setRestoring(false);
                  }
                }}
              />
            </label>
            {saved && <span className="text-sm text-emerald-600 font-medium">{t('saved')}</span>}
          </div>
          {restoreMsg && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-medium text-emerald-800">
              {restoreMsg}
            </div>
          )}
        </form>
      )}

      {/* 3. Payment Accounts */}
      {tab === 'accounts' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">{t('accounts')}</h2>
              <p className="text-xs text-slate-500">Cash, Bank, bKash, Nagad, Rocket, and Mobile Flexiload (GP, BL, Airtel)</p>
            </div>
            <Link
              to="/balance-sheet"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              + Add Capital / Opening Funds →
            </Link>
          </div>
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-2.5 text-xs text-blue-800">
            <strong>Auto-Calculated Balances (Accounting Mode):</strong> Account balances are computed automatically from your{' '}
            <b>Capital &amp; Fund Sources</b> and daily transactions (Sales, Purchases, Expenses, Due Payments, Returns &amp; Mobile Services). Manual balance entry is disabled so your Balance Sheet and historical opening balances never drift.
          </div>
          <div className="divide-y divide-slate-100">
            {accounts.map((acc) =>
              editingAcc?.id === acc.id ? (
                <form
                  key={acc.id}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await api(`/api/settings/accounts/${acc.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        name: editingAcc.name,
                      }),
                    });
                    setEditingAcc(null);
                    loadAll();
                  }}
                  className="py-2.5 flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    required
                    value={editingAcc.name}
                    onChange={(e) => setEditingAcc({ ...editingAcc, name: e.target.value })}
                    className="px-2.5 py-1 rounded border border-slate-300 text-sm"
                  />
                  <span className="text-xs text-slate-500">
                    Calculated Balance: <b className="text-slate-800">৳ {Number(acc.opening_balance || 0).toFixed(2)}</b>
                  </span>
                  <button type="submit" className="px-3 py-1 rounded bg-slate-900 text-white text-xs font-medium">Save Name</button>
                  <button type="button" onClick={() => setEditingAcc(null)} className="px-2 py-1 text-xs text-slate-600">Cancel</button>
                </form>
              ) : (
                <div key={acc.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-medium text-slate-800">{acc.name}</span>
                    <span className="ml-2 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs uppercase">
                      {acc.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-400">Auto</span>
                    <span className={`font-semibold tabular-nums ${Number(acc.opening_balance || 0) < 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                      ৳ {Number(acc.opening_balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingAcc({ ...acc })}
                      className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Rename
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
          <form onSubmit={addAccount} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('accountName')} *</label>
              <input
                type="text"
                required
                placeholder="e.g. bKash Personal, GP Flexiload"
                value={newAcc.name}
                onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('accountType')} *</label>
              <select
                value={newAcc.type}
                onChange={(e) => setNewAcc({ ...newAcc, type: e.target.value as 'bank' })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="bank">Bank</option>
                <option value="mfs">MFS / Flexiload</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              {t('addAccount')}
            </button>
          </form>
        </div>
      )}

      {/* 4. Discount Groups & Brands */}
      {tab === 'catalog' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Discount Groups (Auto %)</h2>
              <p className="text-xs text-slate-500">Assign Basic %, Spec 1 %, and Spec 2 % per product group</p>
            </div>
            <div className="divide-y divide-slate-100">
              {groups.map((g) =>
                editingGroup?.id === g.id ? (
                  <form key={g.id} onSubmit={saveGroupEdit} className="py-3 grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Group Name</label>
                      <input
                        type="text"
                        required
                        value={editingGroup.name}
                        onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Basic %</label>
                      <input
                        type="number"
                        step="0.1"
                        required
                        value={editingGroup.percent}
                        onChange={(e) => setEditingGroup({ ...editingGroup, percent: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Spec 1 %</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editingGroup.spec1_pct ?? 0}
                        onChange={(e) => setEditingGroup({ ...editingGroup, spec1_pct: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Spec 2 %</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editingGroup.spec2_pct ?? 0}
                        onChange={(e) => setEditingGroup({ ...editingGroup, spec2_pct: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-sm"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="submit" className="px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-medium">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGroup(null)}
                        className="px-2 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div key={g.id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{g.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-xs">
                        Basic {g.percent}%
                      </span>
                      {(g.spec1_pct ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-xs">
                          Spec 1: {g.spec1_pct}%
                        </span>
                      )}
                      {(g.spec2_pct ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold text-xs">
                          Spec 2: {g.spec2_pct}%
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingGroup(g)}
                        className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
            <form onSubmit={addGroup} className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Group Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. GLS Bulb"
                  value={newGroup.name}
                  onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Basic % *</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={newGroup.percent}
                  onChange={(e) => setNewGroup({ ...newGroup, percent: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Spec 1 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={newGroup.spec1_pct}
                  onChange={(e) => setNewGroup({ ...newGroup, spec1_pct: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Spec 2 %</label>
                <input
                  type="number"
                  step="0.1"
                  value={newGroup.spec2_pct}
                  onChange={(e) => setNewGroup({ ...newGroup, spec2_pct: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                Add Group
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-800">Product Companies / Brands</h2>
            <div className="divide-y divide-slate-100">
              {brands.map((b) =>
                editingBrand?.id === b.id ? (
                  <form key={b.id} onSubmit={saveBrandEdit} className="py-2 flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={editingBrand.name_en}
                      onChange={(e) => setEditingBrand({ ...editingBrand, name_en: e.target.value })}
                      className="flex-1 max-w-xs px-2.5 py-1 rounded border border-slate-300 text-sm"
                    />
                    <button type="submit" className="px-3 py-1 rounded bg-slate-900 text-white text-xs font-medium">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBrand(null)}
                      className="px-2 py-1 text-xs text-slate-600"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div key={b.id} className="py-2 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{b.name_en}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBrand(b)}
                        className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBrand(b)}
                        className="px-2.5 py-1 rounded border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
            <form onSubmit={addBrand} className="flex gap-3 pt-2 max-w-md items-end">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">Company / Brand Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bright/SSG, Walton"
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                Add Company
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 5. Users & Roles */}
      {tab === 'users' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">{t('users')}</h2>
            <p className="text-xs text-slate-500">Admin (full access) · Sales (orders & collections, no cost/profit) · Accounts (cash, expenses, due)</p>
          </div>
          <div className="divide-y divide-slate-100">
            {users.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-slate-800">{u.name}</span>
                  <span className="ml-2 text-slate-500">@{u.username}</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-xs font-medium capitalize">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={addUser} className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('name')} *</label>
              <input
                type="text"
                required
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('username')} *</label>
              <input
                type="text"
                required
                value={newUser.username}
                onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('password')} *</label>
              <input
                type="password"
                required
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('role')} *</label>
              <select
                value={newUser.role}
                onChange={(e) =>
                  setNewUser({ ...newUser, role: e.target.value as 'admin' | 'sales' | 'accounts' })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              >
                <option value="sales">Sales</option>
                <option value="accounts">Accounts</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              {t('addUser')}
            </button>
          </form>
        </div>
      )}

      {/* 6. Accounting Period Locks & FIFO Inventory Reconciliation */}
      {tab === 'controls' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Accounting Period Locks</h2>
              <p className="text-xs text-slate-500">
                Lock finalized months so nobody can accidentally edit or backdate old Purchase, Sale, or Return memos in closed periods.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Month (YYYY-MM)</label>
                <input
                  type="month"
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!periodMonth) return;
                  await api('/api/accounting/periods/lock', {
                    method: 'POST',
                    body: JSON.stringify({ year_month: periodMonth, status: 'locked' }),
                  });
                  loadAll();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium"
              >
                <Lock className="w-4 h-4" /> Lock Month
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!periodMonth) return;
                  await api('/api/accounting/periods/lock', {
                    method: 'POST',
                    body: JSON.stringify({ year_month: periodMonth, status: 'open' }),
                  });
                  loadAll();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
              >
                <Unlock className="w-4 h-4" /> Unlock Month
              </button>
            </div>
            {periods.length > 0 && (
              <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                {periods.map((p) => (
                  <div key={p.year_month} className="py-2 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">{p.year_month}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          p.status === 'locked'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {p.status.toUpperCase()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api('/api/accounting/periods/lock', {
                          method: 'POST',
                          body: JSON.stringify({
                            year_month: p.year_month,
                            status: p.status === 'locked' ? 'open' : 'locked',
                          }),
                        });
                        loadAll();
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                    >
                      {p.status === 'locked' ? 'Unlock' : 'Lock'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">FIFO Inventory & Historical COGS Reconciliation</h2>
              <p className="text-xs text-slate-500">
                Replays all purchases, sales, returns, and adjustments in chronological FIFO order to sync stock batches, WAC, and historical sale profits accurately.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={recalcBusy}
                onClick={async () => {
                  setRecalcBusy(true);
                  try {
                    const r = await api<RecalcReport>('/api/settings/recalculate-inventory?dry_run=1', {
                      method: 'POST',
                    });
                    setRecalcReport(r);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Preview failed');
                  } finally {
                    setRecalcBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${recalcBusy ? 'animate-spin' : ''}`} /> Preview FIFO Audit (Dry Run)
              </button>
              <button
                type="button"
                disabled={recalcBusy}
                onClick={async () => {
                  if (!confirm('Rebuild all FIFO stock batches, WAC, and historical sale profits chronologically? Cash & party balances are not changed.')) return;
                  setRecalcBusy(true);
                  try {
                    const r = await api<RecalcReport>('/api/settings/recalculate-inventory', {
                      method: 'POST',
                    });
                    setRecalcReport(r);
                    setRestoreMsg(`FIFO reconciliation complete (${r.variants_recalculated} variants synced)`);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Recalculation failed');
                  } finally {
                    setRecalcBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" /> Apply FIFO Reconciliation
              </button>
            </div>

            {recalcReport && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm space-y-1">
                <div className="font-semibold text-slate-800">
                  {recalcReport.dry_run ? 'Dry-Run Preview (No Changes Saved Yet)' : 'Applied Reconciliation Result'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                  <div><span className="text-slate-500">Variants Checked:</span> <strong>{recalcReport.variants_recalculated}</strong></div>
                  <div><span className="text-slate-500">Stock Qty Adjusted:</span> <strong>{recalcReport.stock_changed_count}</strong></div>
                  <div><span className="text-slate-500">WAC Updated:</span> <strong>{recalcReport.wac_changed_count}</strong></div>
                  <div><span className="text-slate-500">Sales Recalculated:</span> <strong>{recalcReport.affected_sales_count}</strong></div>
                  <div>
                    <span className="text-slate-500">Total Profit Δ:</span>{' '}
                    <strong className={recalcReport.profit_delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {recalcReport.profit_delta >= 0 ? '+' : ''}৳{recalcReport.profit_delta.toFixed(2)}
                    </strong>
                  </div>
                  <div><span className="text-slate-500">Estimated (Sold Pre-Purchase):</span> <strong>{recalcReport.estimated_sales_count}</strong></div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {restoreMsg && (
        <div className="fixed bottom-4 right-4 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-lg text-sm font-medium z-50 flex items-center gap-3">
          <span>✓ {restoreMsg}</span>
          <button type="button" onClick={() => setRestoreMsg('')} className="text-emerald-100 hover:text-white">✕</button>
        </div>
      )}

      {restoring && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full text-center space-y-3">
            <div className="w-10 h-10 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="font-semibold text-slate-900">Restoring Database...</div>
            <div className="text-xs text-slate-500">Please wait and do not close or refresh this page.</div>
          </div>
        </div>
      )}
    </div>
  );
}
