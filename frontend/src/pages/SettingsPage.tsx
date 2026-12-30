import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Store,
  Percent,
  Wallet,
  Users,
  Tag,
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  Database,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Search,
  Edit2,
  Trash2,
  KeyRound,
  Share2,
  ExternalLink,
  ShieldOff,
  Activity,
  Eye,
  EyeOff,
  Plus,
  Printer,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import UserPermissionsModal from '../components/UserPermissionsModal';
import {
  ROLE_LABELS,
  summarizePermissions,
  type BoolPermKey,
  type Role,
  type UserPermissions,
} from '../lib/permissions';

interface Account {
  id: number;
  name: string;
  type: 'cash' | 'bank' | 'mfs' | 'sim' | 'flexiload';
  opening_balance: number;
  opening_date?: string | null;
  is_active?: number;
}

interface UserRow {
  id: number;
  name: string;
  username: string;
  role: Role;
  is_active: number;
  permissions: UserPermissions;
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

interface ActiveShareLink {
  type: 'customer' | 'supplier' | 'sale_memo' | 'purchase_memo' | 'capital_source' | 'fund_holder';
  key: string;
  label: string;
  sublabel: string;
  url: string;
  last_synced_at: string | null;
  last_sync_status: string;
}

interface AuditLogRow {
  id: number;
  user_name: string | null;
  action: string;
  table_name: string;
  record_id?: number | null;
  details?: string | null;
  created_at: string;
}

type Tab = 'shop' | 'pricing' | 'accounts' | 'catalog' | 'users' | 'shared' | 'controls';

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const cardCls =
  'bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 sm:p-6 space-y-5';

const fmt2 = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SHARE_TYPE_LABEL: Record<ActiveShareLink['type'], string> = {
  customer: 'Customer Khata',
  supplier: 'Supplier Khata',
  sale_memo: 'Sales Memo',
  purchase_memo: 'Purchase Memo',
  capital_source: 'Capital Source',
  fund_holder: 'Member Deposit',
};

export default function SettingsPage() {
  const { t } = useTranslation();
  const { user: currentUser, can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmt2(n)}`);

  const [tab, setTab] = useState<Tab>('shop');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [savedSettingsSnapshot, setSavedSettingsSnapshot] = useState<string>('{}');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [groups, setGroups] = useState<DiscountGroup[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [activeLinks, setActiveLinks] = useState<ActiveShareLink[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditLoaded, setAuditLoaded] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Accounts state
  const [accFilter, setAccFilter] = useState<'all' | 'cash' | 'bank' | 'mfs'>('all');
  const [newAcc, setNewAcc] = useState({ name: '', type: 'bank' as Account['type'] });
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);

  // Groups & Brands state
  const [groupSearch, setGroupSearch] = useState('');
  const [groupPage, setGroupPage] = useState(1);
  const [newGroup, setNewGroup] = useState({ name: '', percent: '0', spec1_pct: '0', spec2_pct: '0' });
  const [editingGroup, setEditingGroup] = useState<DiscountGroup | null>(null);
  const [newBrand, setNewBrand] = useState('');
  const [brandSearch, setBrandSearch] = useState('');
  const [brandPage, setBrandPage] = useState(1);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);

  // Users & Password reset state
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    password: '',
    role: 'sales' as Role,
  });
  const [permUser, setPermUser] = useState<UserRow | null>(null);
  const [permSaving, setPermSaving] = useState(false);
  const [pwdUser, setPwdUser] = useState<UserRow | null>(null);
  const [pwdValue, setPwdValue] = useState('');
  const [pwdShow, setPwdShow] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);

  // Shared links state
  const [linkFilter, setLinkFilter] = useState<'all' | ActiveShareLink['type']>('all');
  const [linkBusyKey, setLinkBusyKey] = useState('');

  // Backup, Periods, FIFO & Audit state
  const [restoring, setRestoring] = useState(false);
  const [downloadingSql, setDownloadingSql] = useState(false);
  const [downloadingJson, setDownloadingJson] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcReport, setRecalcReport] = useState<RecalcReport | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    if (type === 'ok') {
      setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4000);
    }
  };

  const loadAll = () => {
    api<{ settings: Record<string, string> }>('/api/settings').then((r) => {
      const s = r.settings || {};
      setSettings(s);
      setSavedSettingsSnapshot(JSON.stringify(s));
    });
    api<{ accounts: Account[] }>('/api/settings/accounts?all=1').then((r) => setAccounts(r.accounts || []));
    api<{ users: UserRow[] }>('/api/users').then((r) => setUsers(r.users || [])).catch(() => {});
    api<{ items: DiscountGroup[] }>('/api/catalog/discount-groups').then((r) => setGroups(r.items || []));
    api<{ items: Brand[] }>('/api/catalog/brands').then((r) => setBrands(r.items || []));
    api<{ periods: PeriodRow[] }>('/api/accounting/periods').then((r) => setPeriods(r.periods || [])).catch(() => {});
    api<{ items: ActiveShareLink[] }>('/api/share/active-links').then((r) => setActiveLinks(r.items || [])).catch(() => {});
  };

  const loadAuditLogs = () => {
    api<{ items: AuditLogRow[] }>('/api/settings/audit-log')
      .then((r) => {
        setAuditLogs(r.items || []);
        setAuditLoaded(true);
      })
      .catch(() => setAuditLoaded(true));
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'controls' && !auditLoaded) {
      loadAuditLogs();
    }
  }, [tab, auditLoaded]);

  const settingsDirty = useMemo(
    () => JSON.stringify(settings) !== savedSettingsSnapshot,
    [settings, savedSettingsSnapshot]
  );

  const saveShopSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
      setSavedSettingsSnapshot(JSON.stringify(settings));
      flash('ok', 'Settings saved and synced to print templates & Share Portal.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAcc.name.trim()) return;
    try {
      await api('/api/settings/accounts', {
        method: 'POST',
        body: JSON.stringify({ name: newAcc.name.trim(), type: newAcc.type }),
      });
      setNewAcc({ name: '', type: 'bank' });
      flash('ok', 'Payment account added.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to add account');
    }
  };

  const toggleAccountActive = async (acc: Account) => {
    const nextActive = acc.is_active === 0 ? 1 : 0;
    try {
      await api(`/api/settings/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      flash('ok', nextActive ? `Activated "${acc.name}".` : `Hidden "${acc.name}" from dropdowns.`);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update account');
    }
  };

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/users', { method: 'POST', body: JSON.stringify(newUser) });
      setNewUser({ name: '', username: '', password: '', role: 'sales' });
      flash('ok', 'Team user created.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to create user');
    }
  };

  const updateUser = async (u: UserRow, patch: { role?: Role; is_active?: number; permissions?: UserPermissions }) => {
    try {
      await api(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      flash('ok', `Updated @${u.username}.`);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update user');
    }
  };

  const saveUserPermissions = async (nextRole: Role, nextPerms: UserPermissions) => {
    if (!permUser || permSaving) return;
    setPermSaving(true);
    try {
      await api(`/api/users/${permUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole, permissions: nextPerms }),
      });
      flash('ok', `Permissions updated for @${permUser.username} (${ROLE_LABELS[nextRole]}).`);
      setPermUser(null);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save permissions');
    } finally {
      setPermSaving(false);
    }
  };

  const savePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdUser || pwdValue.length < 4 || pwdSaving) return;
    setPwdSaving(true);
    try {
      await api(`/api/users/${pwdUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password: pwdValue }),
      });
      flash('ok', `Password updated for @${pwdUser.username}.`);
      setPwdUser(null);
      setPwdValue('');
      setPwdShow(false);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setPwdSaving(false);
    }
  };

  const addGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/catalog/discount-groups', {
        method: 'POST',
        body: JSON.stringify({
          name: newGroup.name.trim(),
          percent: Number(newGroup.percent),
          spec1_pct: Number(newGroup.spec1_pct),
          spec2_pct: Number(newGroup.spec2_pct),
        }),
      });
      setNewGroup({ name: '', percent: '0', spec1_pct: '0', spec2_pct: '0' });
      flash('ok', 'Discount group added.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to add group');
    }
  };

  const saveGroupEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    try {
      await api(`/api/catalog/discount-groups/${editingGroup.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingGroup.name.trim(),
          percent: Number(editingGroup.percent),
          spec1_pct: Number(editingGroup.spec1_pct),
          spec2_pct: Number(editingGroup.spec2_pct),
        }),
      });
      setEditingGroup(null);
      flash('ok', 'Discount group updated.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update group');
    }
  };

  const addBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBrand.trim()) return;
    try {
      await api('/api/catalog/brands', { method: 'POST', body: JSON.stringify({ name_en: newBrand.trim() }) });
      setNewBrand('');
      flash('ok', 'Company / Brand added.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to add brand');
    }
  };

  const saveBrandEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBrand) return;
    try {
      await api(`/api/catalog/brands/${editingBrand.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name_en: editingBrand.name_en.trim() }),
      });
      setEditingBrand(null);
      flash('ok', 'Brand updated.');
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update brand');
    }
  };

  const deleteBrand = async (b: Brand) => {
    if (!confirm(`Remove company "${b.name_en}"? Products using it will have no company assigned.`)) return;
    try {
      await api(`/api/catalog/brands/${b.id}`, { method: 'DELETE' });
      flash('ok', `Removed "${b.name_en}".`);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to remove brand');
    }
  };

  const handleSyncActiveLink = async (item: ActiveShareLink) => {
    const k = `${item.type}:${item.key}`;
    setLinkBusyKey(k);
    try {
      await api('/api/share/enable', {
        method: 'POST',
        body: JSON.stringify({ type: item.type, key: item.key }),
      });
      flash('ok', `Re-synced "${item.label}" to Cloudflare Portal.`);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setLinkBusyKey('');
    }
  };

  const handleRevokeActiveLink = async (item: ActiveShareLink) => {
    if (!confirm(`Disable shared link for "${item.label}"?\n\nAnyone opening it will immediately see "Link Disabled".`)) return;
    const k = `${item.type}:${item.key}`;
    setLinkBusyKey(k);
    try {
      await api(`/api/share/revoke?type=${encodeURIComponent(item.type)}&key=${encodeURIComponent(item.key)}`, {
        method: 'DELETE',
      });
      flash('ok', `Disabled shared link for "${item.label}".`);
      loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Revoke failed');
    } finally {
      setLinkBusyKey('');
    }
  };

  const handleDownloadJsonBackup = async () => {
    setDownloadingJson(true);
    try {
      const data = await api<{ table_count?: number; total_rows?: number; checksum?: string; tables: Record<string, unknown[]> }>('/api/settings/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ijma_bms_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash(
        'ok',
        `JSON Backup downloaded (${data.table_count ?? Object.keys(data.tables || {}).length} tables, ${data.total_rows ?? 0} rows · SHA-256 verified).`
      );
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'JSON backup failed');
    } finally {
      setDownloadingJson(false);
    }
  };

  const handleDownloadSqlBackup = async () => {
    setDownloadingSql(true);
    try {
      const data = await api<{ filename: string; table_count: number; total_rows: number; sql: string }>('/api/settings/backup-sql');
      const blob = new Blob([data.sql], { type: 'application/sql;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.filename || `ijma_bms_raw_backup_${new Date().toISOString().slice(0, 10)}.sql`;
      a.click();
      URL.revokeObjectURL(url);
      flash('ok', `Raw SQLite Backup (.sql) downloaded (${data.table_count} tables, ${data.total_rows} rows).`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Raw SQL export failed');
    } finally {
      setDownloadingSql(false);
    }
  };

  // Filtered & paginated lists
  const accountStats = useMemo(() => {
    let cashBank = 0;
    let mfsSim = 0;
    let activeCount = 0;
    for (const a of accounts) {
      const bal = Number(a.opening_balance || 0);
      if (a.type === 'cash' || a.type === 'bank') cashBank += bal;
      else mfsSim += bal;
      if (a.is_active !== 0) activeCount++;
    }
    return { cashBank, mfsSim, activeCount };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((a) => {
      if (accFilter === 'all') return true;
      if (accFilter === 'mfs') return a.type === 'mfs' || a.type === 'sim' || a.type === 'flexiload';
      return a.type === accFilter;
    });
  }, [accounts, accFilter]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    return q ? groups.filter((g) => g.name.toLowerCase().includes(q)) : groups;
  }, [groups, groupSearch]);
  const perPage = 10;
  const groupTotalPages = Math.max(1, Math.ceil(filteredGroups.length / perPage));
  const safeGroupPage = Math.min(groupPage, groupTotalPages);
  const pagedGroups = filteredGroups.slice((safeGroupPage - 1) * perPage, safeGroupPage * perPage);

  const filteredBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return q ? brands.filter((b) => b.name_en.toLowerCase().includes(q)) : brands;
  }, [brands, brandSearch]);
  const brandTotalPages = Math.max(1, Math.ceil(filteredBrands.length / perPage));
  const safeBrandPage = Math.min(brandPage, brandTotalPages);
  const pagedBrands = filteredBrands.slice((safeBrandPage - 1) * perPage, safeBrandPage * perPage);

  const filteredLinks = useMemo(
    () => (linkFilter === 'all' ? activeLinks : activeLinks.filter((l) => l.type === linkFilter)),
    [activeLinks, linkFilter]
  );

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (r) =>
        (r.user_name || '').toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q) ||
        r.table_name.toLowerCase().includes(q) ||
        (r.details || '').toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);
  const auditTotalPages = Math.max(1, Math.ceil(filteredAudit.length / perPage));
  const safeAuditPage = Math.min(auditPage, auditTotalPages);
  const pagedAudit = filteredAudit.slice((safeAuditPage - 1) * perPage, safeAuditPage * perPage);

  const allNavItems: Array<{ id: Tab; perm: BoolPermKey; label: string; desc: string; icon: typeof Store; badge?: number }> = [
    { id: 'shop', perm: 'tab_settings_shop', label: 'Shop & Print', desc: 'Store info & memo header', icon: Store },
    { id: 'pricing', perm: 'tab_settings_pricing', label: 'Pricing & Rules', desc: 'Margins, Goj & stock guard', icon: Percent },
    { id: 'accounts', perm: 'tab_settings_accounts', label: 'Accounts', desc: 'Cash, Bank, MFS & SIMs', icon: Wallet, badge: accounts.length },
    { id: 'catalog', perm: 'tab_settings_catalog', label: 'Groups & Brands', desc: 'Discount tiers & companies', icon: Tag },
    { id: 'users', perm: 'tab_settings_users', label: 'Team & Passwords', desc: 'Roles, permissions & logins', icon: Users, badge: users.length },
    { id: 'shared', perm: 'tab_settings_shared', label: 'Shared Links', desc: 'Live Cloudflare portal links', icon: Share2, badge: activeLinks.length },
    { id: 'controls', perm: 'tab_settings_controls', label: 'Backup & Audit', desc: 'SQL/JSON, locks & activity', icon: ShieldCheck },
  ];
  const navItems = allNavItems.filter((it) => can(it.perm));
  const activeTabId: Tab = navItems.some((it) => it.id === tab) ? tab : (navItems[0]?.id ?? 'shop');

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{t('settings')}</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure shop identity, pricing rules, payment accounts, team access, shared portal links &amp; backups
          </p>
        </div>
        {settingsDirty && (tab === 'shop' || tab === 'pricing') && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            ● Unsaved changes
          </span>
        )}
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Modern Two-Column Settings Shell (Left Nav on lg+, Pill bar on mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-[235px_minmax(0,1fr)] gap-5 items-start">
        {/* Sidebar Navigation */}
        <aside className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-2 lg:sticky lg:top-20">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition shrink-0 lg:shrink lg:w-full ${
                    active
                      ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/20'
                      : 'text-slate-600 hover:bg-[#f6f7fb] hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight whitespace-nowrap">{item.label}</div>
                      <div className={`hidden lg:block text-[10.5px] truncate mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                        {item.desc}
                      </div>
                    </div>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        active ? 'bg-white/20 text-white' : 'bg-[#f1f3f9] text-slate-500'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Settings Content Panel */}
        <div className="min-w-0 space-y-5">
          {/* =============================================================== */}
          {/* 1. SHOP & PRINT MEMO (with Live Letterhead Preview)             */}
          {/* =============================================================== */}
          {activeTabId === 'shop' && (
            <form onSubmit={saveShopSettings} className={cardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{t('shopSettings')}</h2>
                  <p className="text-xs text-slate-400">
                    Used on A4 / A5 printed memos, delivery challans &amp; your isolated Cloudflare Share Portal
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f4f5fb] text-slate-600 text-[11px] font-semibold">
                  <Printer className="w-3.5 h-3.5 text-indigo-500" /> {settings.print_paper_size || 'A4'}
                </span>
              </div>

              {/* Live Letterhead Preview */}
              <div className="rounded-2xl border border-dashed border-indigo-200 bg-gradient-to-r from-[#fafbff] via-white to-[#fafbff] p-4 text-center space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-500">Live Print &amp; Portal Header Preview</div>
                <div className="text-base font-extrabold text-slate-900">
                  {settings.shop_name_en || 'Ijma Enterprise'}
                  {settings.shop_name_bn ? <span className="text-slate-500 font-semibold"> · {settings.shop_name_bn}</span> : null}
                </div>
                {settings.print_header_note && (
                  <div className="text-xs font-medium text-indigo-600">{settings.print_header_note}</div>
                )}
                <div className="text-[11.5px] text-slate-500">
                  {[settings.shop_address, settings.shop_phone ? `Phone: ${settings.shop_phone}` : ''].filter(Boolean).join(' · ') || 'Add shop address and phone below'}
                </div>
                {settings.print_footer_note && (
                  <div className="pt-1.5 mt-1.5 border-t border-[#eef0f6] text-[11px] italic text-slate-400">
                    Footer: “{settings.print_footer_note}”
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('shopNameEn')}</label>
                  <input
                    type="text"
                    value={settings.shop_name_en || ''}
                    onChange={(e) => setSettings({ ...settings, shop_name_en: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('shopNameBn')}</label>
                  <input
                    type="text"
                    value={settings.shop_name_bn || ''}
                    onChange={(e) => setSettings({ ...settings, shop_name_bn: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('shopAddress')}</label>
                  <input
                    type="text"
                    value={settings.shop_address || ''}
                    onChange={(e) => setSettings({ ...settings, shop_address: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('shopPhone')}</label>
                  <input
                    type="text"
                    value={settings.shop_phone || ''}
                    onChange={(e) => setSettings({ ...settings, shop_phone: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('printPaperSize')}</label>
                  <select
                    value={settings.print_paper_size || 'A4'}
                    onChange={(e) => setSettings({ ...settings, print_paper_size: e.target.value })}
                    className={inputCls}
                  >
                    <option value="A4">A4 (Full Page)</option>
                    <option value="A5">A5 (Half Page)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('printHeaderNote')}</label>
                  <input
                    type="text"
                    placeholder="e.g. Wholesale & Retail Electrical & Hardware"
                    value={settings.print_header_note || ''}
                    onChange={(e) => setSettings({ ...settings, print_header_note: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('printFooterNote')}</label>
                  <input
                    type="text"
                    placeholder="e.g. Thank you for your business!"
                    value={settings.print_footer_note || ''}
                    onChange={(e) => setSettings({ ...settings, print_footer_note: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#f1f3f9]">
                <button
                  type="button"
                  onClick={() => setTab('controls')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  <Database className="w-3.5 h-3.5" /> Backup or Restore Database →
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
                >
                  {savingSettings ? 'Saving...' : t('saveSettings')}
                </button>
              </div>
            </form>
          )}

          {/* =============================================================== */}
          {/* 2. PRICING, COMMISSIONS & INVENTORY PROTECTION                  */}
          {/* =============================================================== */}
          {activeTabId === 'pricing' && (
            <form onSubmit={saveShopSettings} className={cardCls}>
              <div>
                <h2 className="text-base font-bold text-slate-900">Pricing, Commissions &amp; Stock Rules</h2>
                <p className="text-xs text-slate-400">Default margin, memo numbering series, cable Goj/Coil conversion &amp; inventory guard</p>
              </div>

              <div className="space-y-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sales &amp; Purchase Defaults</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Default Minimum Margin (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={settings.default_margin_pct || '10'}
                      onChange={(e) => setSettings({ ...settings, default_margin_pct: e.target.value })}
                      className={inputCls}
                    />
                    <p className="text-[10.5px] text-slate-400 mt-1">Auto-suggests Sale Price from Purchase cost</p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sales Memo Series Prefix</label>
                    <input
                      type="number"
                      value={settings.memo_series_prefix || '1'}
                      onChange={(e) => setSettings({ ...settings, memo_series_prefix: e.target.value })}
                      className={inputCls}
                    />
                    <p className="text-[10.5px] text-slate-400 mt-1">1 → 101, 102… | 2 → 201, 202…</p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Goj per Coil (Cable)</label>
                    <input
                      type="number"
                      step="any"
                      value={settings.cable_goj_per_coil || '108'}
                      onChange={(e) => setSettings({ ...settings, cable_goj_per_coil: e.target.value })}
                      className={inputCls}
                    />
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-[10.5px] text-slate-400">100m = 109.3613 Goj</span>
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, cable_goj_per_coil: '109.3613' })}
                        className="text-[10.5px] font-semibold text-indigo-600 hover:underline"
                      >
                        Exact
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-2 border-t border-[#f1f3f9]">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">MFS &amp; Flexiload Commission Rates (৳ per 1,000)</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Flexiload (৳ / 1,000)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={settings.flexiload_comm_per_1000 ?? '30'}
                      onChange={(e) => setSettings({ ...settings, flexiload_comm_per_1000: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Recharge Card (৳ / 1,000)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={settings.card_comm_per_1000 ?? '25'}
                      onChange={(e) => setSettings({ ...settings, card_comm_per_1000: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">bKash / Nagad / Rocket (৳ / 1,000)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={settings.mfs_comm_per_1000 ?? '0'}
                      onChange={(e) => setSettings({ ...settings, mfs_comm_per_1000: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {/* Inventory Protection Switch */}
              <div
                className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  settings.prevent_negative_stock === '0'
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-emerald-50/60 border-emerald-200'
                }`}
              >
                <div className="max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">Prevent Negative Stock</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        settings.prevent_negative_stock === '0'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {settings.prevent_negative_stock === '0' ? 'OFF — Warning' : 'ON (Protected)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {settings.prevent_negative_stock === '0'
                      ? 'Selling out-of-stock products is currently allowed and may cause negative inventory & estimated FIFO profit.'
                      : 'Blocks saving sales, cash-counter items, or purchase returns when stock is insufficient. Draft Quotes remain unrestricted.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.prevent_negative_stock !== '0'}
                  onClick={() =>
                    setSettings({
                      ...settings,
                      prevent_negative_stock: settings.prevent_negative_stock === '0' ? '1' : '0',
                    })
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    settings.prevent_negative_stock !== '0' ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      settings.prevent_negative_stock !== '0' ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex justify-end pt-3 border-t border-[#f1f3f9]">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
                >
                  {savingSettings ? 'Saving...' : t('saveSettings')}
                </button>
              </div>
            </form>
          )}

          {/* =============================================================== */}
          {/* 3. PAYMENT ACCOUNTS                                             */}
          {/* =============================================================== */}
          {activeTabId === 'accounts' && (
            <div className={cardCls}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{t('accounts')}</h2>
                  <p className="text-xs text-slate-400">Cash, Bank, bKash, Nagad, Rocket &amp; Mobile Flexiload SIMs</p>
                </div>
                <Link
                  to="/balance-sheet"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition"
                >
                  + Add Capital / Opening Funds →
                </Link>
              </div>

              {/* Account Balance KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5">
                  <div className="text-[11px] font-semibold text-slate-400">Cash &amp; Bank Total</div>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">{m(accountStats.cashBank)}</div>
                </div>
                <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/60 p-3.5">
                  <div className="text-[11px] font-semibold text-indigo-600">MFS &amp; SIM Wallets</div>
                  <div className="text-base font-extrabold text-indigo-700 mt-0.5">{m(accountStats.mfsSim)}</div>
                </div>
                <div className="rounded-xl bg-emerald-50/50 border border-emerald-200/60 p-3.5">
                  <div className="text-[11px] font-semibold text-emerald-700">Active Accounts</div>
                  <div className="text-base font-extrabold text-emerald-700 mt-0.5">
                    {accountStats.activeCount} <span className="text-xs font-semibold text-slate-400">/ {accounts.length}</span>
                  </div>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                  {(
                    [
                      { k: 'all', label: `All (${accounts.length})` },
                      { k: 'cash', label: 'Cash' },
                      { k: 'bank', label: 'Bank' },
                      { k: 'mfs', label: 'MFS / SIM' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.k}
                      type="button"
                      onClick={() => setAccFilter(f.k)}
                      className={`px-3 py-1 rounded-lg font-semibold transition ${
                        accFilter === f.k ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-400">Balances auto-sync from Capital &amp; Cash Book</span>
              </div>

              <div className="divide-y divide-[#f1f3f9]">
                {filteredAccounts.map((acc) =>
                  editingAcc?.id === acc.id ? (
                    <form
                      key={acc.id}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api(`/api/settings/accounts/${acc.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ name: editingAcc.name.trim() }),
                        });
                        setEditingAcc(null);
                        flash('ok', 'Account renamed.');
                        loadAll();
                      }}
                      className="py-3 flex flex-wrap items-center gap-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={editingAcc.name}
                        onChange={(e) => setEditingAcc({ ...editingAcc, name: e.target.value })}
                        className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm focus:outline-none focus:bg-white focus:border-indigo-400"
                      />
                      <span className="text-xs text-slate-500 tabular-nums">
                        Balance: <b className="text-slate-800">{m(acc.opening_balance)}</b>
                      </span>
                      <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold">
                        Save
                      </button>
                      <button type="button" onClick={() => setEditingAcc(null)} className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div key={acc.id} className={`py-3 flex flex-wrap items-center justify-between gap-2 text-sm ${acc.is_active === 0 ? 'opacity-55' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">{acc.name}</span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#f4f5fb] text-slate-500 text-[10px] font-bold uppercase">
                          {acc.type}
                        </span>
                        {acc.is_active === 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-semibold">Hidden</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className={`font-bold tabular-nums ${Number(acc.opening_balance || 0) < 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                          {m(acc.opening_balance)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingAcc({ ...acc })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-[#f8f9fc]"
                        >
                          <Edit2 className="w-3 h-3" /> Rename
                        </button>
                        {acc.id !== 1 && (
                          <button
                            type="button"
                            onClick={() => toggleAccountActive(acc)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                              acc.is_active === 0
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            {acc.is_active === 0 ? 'Show' : 'Hide'}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )}
                {filteredAccounts.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-400">No accounts in this category.</div>
                )}
              </div>

              <form onSubmit={addAccount} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#f1f3f9] items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('accountName')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. bKash Personal, City Bank"
                    value={newAcc.name}
                    onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('accountType')} *</label>
                  <select
                    value={newAcc.type}
                    onChange={(e) => setNewAcc({ ...newAcc, type: e.target.value as Account['type'] })}
                    className={inputCls}
                  >
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                    <option value="mfs">MFS (bKash / Nagad / Rocket)</option>
                    <option value="flexiload">Flexiload SIM</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20"
                >
                  <Plus className="w-4 h-4" /> {t('addAccount')}
                </button>
              </form>
            </div>
          )}

          {/* =============================================================== */}
          {/* 4. DISCOUNT GROUPS & BRANDS                                     */}
          {/* =============================================================== */}
          {activeTabId === 'catalog' && (
            <div className="space-y-5">
              {/* Discount Groups */}
              <div className={cardCls}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Discount Groups ({groups.length})</h2>
                    <p className="text-xs text-slate-400">Basic %, Spec 1 %, and Spec 2 % presets used during Purchase entry</p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search group..."
                      value={groupSearch}
                      onChange={(e) => { setGroupSearch(e.target.value); setGroupPage(1); }}
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-44 focus:outline-none focus:bg-white focus:border-indigo-400"
                    />
                  </div>
                </div>

                <div className="divide-y divide-[#f1f3f9]">
                  {pagedGroups.map((g) =>
                    editingGroup?.id === g.id ? (
                      <form key={g.id} onSubmit={saveGroupEdit} className="py-3 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Group Name</label>
                          <input type="text" required value={editingGroup.name} onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })} className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Basic %</label>
                          <input type="number" step="0.1" required value={editingGroup.percent} onChange={(e) => setEditingGroup({ ...editingGroup, percent: Number(e.target.value) })} className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Spec 1 %</label>
                          <input type="number" step="0.1" value={editingGroup.spec1_pct ?? 0} onChange={(e) => setEditingGroup({ ...editingGroup, spec1_pct: Number(e.target.value) })} className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Spec 2 %</label>
                          <input type="number" step="0.1" value={editingGroup.spec2_pct ?? 0} onChange={(e) => setEditingGroup({ ...editingGroup, spec2_pct: Number(e.target.value) })} className={inputCls} />
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="submit" className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold">Save</button>
                          <button type="button" onClick={() => setEditingGroup(null)} className="px-2.5 py-2 text-xs text-slate-500">Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <div key={g.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-slate-800">{g.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold text-xs tabular-nums">
                            Basic {g.percent}%
                          </span>
                          {(g.spec1_pct ?? 0) > 0 && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs tabular-nums">
                              Spec 1: {g.spec1_pct}%
                            </span>
                          )}
                          {(g.spec2_pct ?? 0) > 0 && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-purple-50 text-purple-700 font-semibold text-xs tabular-nums">
                              Spec 2: {g.spec2_pct}%
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingGroup({ ...g })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-[#f8f9fc]"
                          >
                            <Edit2 className="w-3 h-3" /> Edit
                          </button>
                        </div>
                      </div>
                    )
                  )}
                  {pagedGroups.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">No matching discount groups.</div>
                  )}
                </div>

                {filteredGroups.length > perPage && (
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>
                      Showing {(safeGroupPage - 1) * perPage + 1}–{Math.min(safeGroupPage * perPage, filteredGroups.length)} of {filteredGroups.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeGroupPage <= 1} onClick={() => setGroupPage(Math.max(1, safeGroupPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeGroupPage} / {groupTotalPages}</span>
                      <button type="button" disabled={safeGroupPage >= groupTotalPages} onClick={() => setGroupPage(Math.min(groupTotalPages, safeGroupPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}

                <form onSubmit={addGroup} className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-4 border-t border-[#f1f3f9] items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Group Name *</label>
                    <input type="text" required placeholder="e.g. GLS Bulb" value={newGroup.name} onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Basic % *</label>
                    <input type="number" step="0.1" required value={newGroup.percent} onChange={(e) => setNewGroup({ ...newGroup, percent: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Spec 1 %</label>
                    <input type="number" step="0.1" value={newGroup.spec1_pct} onChange={(e) => setNewGroup({ ...newGroup, spec1_pct: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Spec 2 %</label>
                    <input type="number" step="0.1" value={newGroup.spec2_pct} onChange={(e) => setNewGroup({ ...newGroup, spec2_pct: e.target.value })} className={inputCls} />
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                    Add Group
                  </button>
                </form>
              </div>

              {/* Brands / Companies */}
              <div className={cardCls}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Product Companies / Brands ({brands.length})</h2>
                    <p className="text-xs text-slate-400">Used across Products, Purchases &amp; Sales Analytics</p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search company..."
                      value={brandSearch}
                      onChange={(e) => { setBrandSearch(e.target.value); setBrandPage(1); }}
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-44 focus:outline-none focus:bg-white focus:border-indigo-400"
                    />
                  </div>
                </div>

                <div className="divide-y divide-[#f1f3f9]">
                  {pagedBrands.map((b) =>
                    editingBrand?.id === b.id ? (
                      <form key={b.id} onSubmit={saveBrandEdit} className="py-2.5 flex items-center gap-2">
                        <input
                          type="text"
                          required
                          value={editingBrand.name_en}
                          onChange={(e) => setEditingBrand({ ...editingBrand, name_en: e.target.value })}
                          className="flex-1 max-w-xs px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm focus:outline-none focus:bg-white focus:border-indigo-400"
                        />
                        <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold">Save</button>
                        <button type="button" onClick={() => setEditingBrand(null)} className="px-2.5 py-1.5 text-xs text-slate-500">Cancel</button>
                      </form>
                    ) : (
                      <div key={b.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-800">{b.name_en}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingBrand({ ...b })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-[#f8f9fc]"
                          >
                            <Edit2 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteBrand(b)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                            title="Remove Brand"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  )}
                  {pagedBrands.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">No matching brands.</div>
                  )}
                </div>

                {filteredBrands.length > perPage && (
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>
                      Showing {(safeBrandPage - 1) * perPage + 1}–{Math.min(safeBrandPage * perPage, filteredBrands.length)} of {filteredBrands.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeBrandPage <= 1} onClick={() => setBrandPage(Math.max(1, safeBrandPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeBrandPage} / {brandTotalPages}</span>
                      <button type="button" disabled={safeBrandPage >= brandTotalPages} onClick={() => setBrandPage(Math.min(brandTotalPages, safeBrandPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}

                <form onSubmit={addBrand} className="flex flex-wrap gap-3 pt-4 border-t border-[#f1f3f9] max-w-md items-end">
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Company / Brand Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Bright/SSG, Walton"
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20"
                  >
                    Add Company
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 5. TEAM USERS, ROLES & PASSWORD RESET                           */}
          {/* =============================================================== */}
          {activeTabId === 'users' && (
            <div className={cardCls}>
              <div>
                <h2 className="text-base font-bold text-slate-900">Team Users, Roles &amp; Granular Permissions</h2>
                <p className="text-xs text-slate-400">
                  Create Admin, Manager, Accounts, or Salesman accounts — click <b>Permissions</b> on any user to choose exact menus, tabs, accounts, Cost/Profit &amp; Price locks
                </p>
              </div>

              <div className="divide-y divide-[#f1f3f9]">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const isResetting = pwdUser?.id === u.id;
                  return (
                    <div key={u.id} className="py-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 font-bold text-xs flex items-center justify-center shrink-0">
                            {(u.name || 'U').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 flex flex-wrap items-center gap-1.5">
                              <span>{u.name}</span>
                              <span className="text-xs text-slate-400 font-normal">@{u.username}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 text-[10px] font-bold">You</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {summarizePermissions(u.role, u.permissions)}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={u.role}
                            disabled={isSelf || (u.role === 'admin' && currentUser?.role !== 'admin')}
                            onChange={(e) => updateUser(u, { role: e.target.value as Role })}
                            className="px-2.5 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs font-semibold text-slate-700 disabled:opacity-60"
                          >
                            {currentUser?.role === 'admin' && <option value="admin">Admin</option>}
                            <option value="manager">Manager</option>
                            <option value="accounts">Accounts</option>
                            <option value="sales">Salesman</option>
                          </select>
                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => setPermUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-500 text-indigo-700 hover:text-white text-xs font-bold transition"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> Permissions
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isResetting) {
                                setPwdUser(null);
                                setPwdValue('');
                              } else {
                                setPwdUser(u);
                                setPwdValue('');
                                setPwdShow(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-semibold transition"
                          >
                            <KeyRound className="w-3 h-3" /> {isSelf ? 'Change Password' : 'Password'}
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => updateUser(u, { is_active: u.is_active ? 0 : 1 })}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${
                              u.is_active
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                            }`}
                          >
                            {u.is_active ? 'Active' : 'Disabled'}
                          </button>
                        </div>
                      </div>

                      {isResetting && (
                        <form onSubmit={savePasswordReset} className="ml-11 flex flex-wrap items-center gap-2 bg-[#fafbff] border border-indigo-100 rounded-xl p-3">
                          <div className="relative flex-1 min-w-[200px]">
                            <input
                              type={pwdShow ? 'text' : 'password'}
                              required
                              minLength={4}
                              placeholder={`New password for @${u.username} (min 4 chars)`}
                              value={pwdValue}
                              onChange={(e) => setPwdValue(e.target.value)}
                              className="w-full pl-3 pr-9 py-1.5 rounded-lg bg-white border border-[#dce2ee] text-xs focus:outline-none focus:border-indigo-400"
                            />
                            <button
                              type="button"
                              onClick={() => setPwdShow((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            >
                              {pwdShow ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <button
                            type="submit"
                            disabled={pwdSaving || pwdValue.length < 4}
                            className="px-3.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold"
                          >
                            {pwdSaving ? 'Updating...' : 'Save Password'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setPwdUser(null); setPwdValue(''); }}
                            className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                          >
                            Cancel
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>

              <form onSubmit={addUser} className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-4 border-t border-[#f1f3f9] items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('name')} *</label>
                  <input type="text" required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('username')} *</label>
                  <input type="text" required value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('password')} *</label>
                  <input type="password" required minLength={4} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('role')} *</label>
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}
                    className={inputCls}
                  >
                    <option value="sales">Salesman</option>
                    <option value="manager">Manager</option>
                    <option value="accounts">Accounts</option>
                    {currentUser?.role === 'admin' && <option value="admin">Admin</option>}
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20"
                >
                  {t('addUser')}
                </button>
              </form>
            </div>
          )}

          {/* =============================================================== */}
          {/* 6. ACTIVE SHARED LINKS (ISOLATED CLOUDFLARE PORTAL MANAGER)     */}
          {/* =============================================================== */}
          {activeTabId === 'shared' && (
            <div className={cardCls}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Active Shared Portal Links ({activeLinks.length})</h2>
                  <p className="text-xs text-slate-400">
                    All live read-only links published to your isolated Cloudflare Portal — audit, re-sync, or revoke anytime
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>

              {activeLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'customer', 'supplier', 'sale_memo', 'purchase_memo', 'capital_source', 'fund_holder'] as const).map((k) => {
                    const cnt = k === 'all' ? activeLinks.length : activeLinks.filter((l) => l.type === k).length;
                    if (k !== 'all' && cnt === 0) return null;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setLinkFilter(k)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                          linkFilter === k ? 'bg-indigo-500 text-white' : 'bg-[#f4f5fb] text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {k === 'all' ? 'All' : SHARE_TYPE_LABEL[k]} ({cnt})
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredLinks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#dce2ee] bg-[#fafbff] p-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-500 mx-auto flex items-center justify-center">
                    <Share2 className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-bold text-slate-800">No Active Shared Links</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    You can share any Customer Khata, Supplier Khata, Sales Memo, Purchase Memo, Capital Source (like Nafisa Enterprise), or Member Deposit using the green <b>Share</b> button on those pages. Active links appear here for instant control.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#f1f3f9]">
                  {filteredLinks.map((item) => {
                    const k = `${item.type}:${item.key}`;
                    const busy = linkBusyKey === k;
                    return (
                      <div key={k} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">{item.label}</span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 text-[10.5px] font-bold">
                              {SHARE_TYPE_LABEL[item.type]}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                              ● Live
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-lg font-mono">
                            {item.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.url && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e6f0] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-indigo-500" /> Open
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSyncActiveLink(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-700 text-xs font-semibold disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Sync
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRevokeActiveLink(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold disabled:opacity-50"
                          >
                            <ShieldOff className="w-3.5 h-3.5" /> Disable
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* 7. BACKUP, PERIOD LOCKS, FIFO RECONCILIATION & AUDIT LOG        */}
          {/* =============================================================== */}
          {activeTabId === 'controls' && (
            <div className="space-y-5">
              {/* Database Backup & Verified Restore */}
              <div className={cardCls}>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Database Backup &amp; Verified Restore</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Download a complete standalone SQLite dump (.sql) or SHA-256 verified JSON snapshot (.json) covering every table and row.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingSql}
                    onClick={handleDownloadSqlBackup}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingSql ? 'Exporting SQL...' : 'Download Raw SQL (.sql)'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingJson}
                    onClick={handleDownloadJsonBackup}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-semibold text-xs transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingJson ? 'Exporting JSON...' : 'Download Backup (.json)'}
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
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
                          const chk = res.checksum_verified ? ' · SHA-256 OK' : '';
                          if (res.verified_100_pct) {
                            flash('ok', `100% Verified — ${res.restored_rows} / ${expected} rows restored, 0 missing${chk}`);
                          } else {
                            flash('ok', `Restored ${res.restored_rows} / ${expected} rows (${res.skipped_rows || 0} skipped)${chk}`);
                          }
                          if (res.skipped_rows && res.errors?.length) {
                            alert(`Restored ${res.restored_rows} rows, skipped ${res.skipped_rows} rows:\n\n${res.errors.slice(0, 5).join('\n')}`);
                          }
                          loadAll();
                        } catch (err) {
                          flash('error', err instanceof Error ? err.message : 'Restore failed');
                        } finally {
                          setRestoring(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Accounting Period Locks */}
              <div className={cardCls}>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Accounting Period Locks</h2>
                  <p className="text-xs text-slate-400">
                    Lock finalized months so nobody can accidentally edit or backdate old Sales, Purchases, Expenses, Capital, or Return records.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Month (YYYY-MM)</label>
                    <input
                      type="month"
                      value={periodMonth}
                      onChange={(e) => setPeriodMonth(e.target.value)}
                      className={inputCls}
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
                      flash('ok', `Locked period ${periodMonth}.`);
                      loadAll();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    <Lock className="w-3.5 h-3.5" /> Lock Month
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!periodMonth) return;
                      await api('/api/accounting/periods/lock', {
                        method: 'POST',
                        body: JSON.stringify({ year_month: periodMonth, status: 'open' }),
                      });
                      flash('ok', `Unlocked period ${periodMonth}.`);
                      loadAll();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Unlock Month
                  </button>
                </div>
                {periods.length > 0 && (
                  <div className="divide-y divide-[#f1f3f9] border-t border-[#f1f3f9] pt-2">
                    {periods.map((p) => (
                      <div key={p.year_month} className="py-2.5 flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-800">{p.year_month}</span>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold uppercase ${
                              p.status === 'locked' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {p.status}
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
                            flash('ok', `${p.status === 'locked' ? 'Unlocked' : 'Locked'} ${p.year_month}.`);
                            loadAll();
                          }}
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          {p.status === 'locked' ? 'Unlock' : 'Lock'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* FIFO Inventory & Historical COGS Reconciliation */}
              <div className={cardCls}>
                <div>
                  <h2 className="text-base font-bold text-slate-900">FIFO Inventory &amp; Historical COGS Reconciliation</h2>
                  <p className="text-xs text-slate-400">
                    Replays all purchases, sales, returns, and adjustments in chronological FIFO order to sync stock batches, WAC, and historical sale profits.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={recalcBusy}
                    onClick={async () => {
                      setRecalcBusy(true);
                      try {
                        const r = await api<RecalcReport>('/api/settings/recalculate-inventory?dry_run=1', { method: 'POST' });
                        setRecalcReport(r);
                      } catch (err) {
                        flash('error', err instanceof Error ? err.message : 'Preview failed');
                      } finally {
                        setRecalcBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#dce2ee] bg-white hover:bg-[#f8f9fc] text-slate-800 text-xs font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${recalcBusy ? 'animate-spin' : ''}`} /> Preview FIFO Audit (Dry Run)
                  </button>
                  <button
                    type="button"
                    disabled={recalcBusy}
                    onClick={async () => {
                      if (!confirm('Rebuild all FIFO stock batches, WAC, and historical sale profits chronologically? Cash & party balances are not changed.')) return;
                      setRecalcBusy(true);
                      try {
                        const r = await api<RecalcReport>('/api/settings/recalculate-inventory', { method: 'POST' });
                        setRecalcReport(r);
                        flash('ok', `FIFO reconciliation complete (${r.variants_recalculated} variants synced).`);
                      } catch (err) {
                        flash('error', err instanceof Error ? err.message : 'Recalculation failed');
                      } finally {
                        setRecalcBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Apply FIFO Reconciliation
                  </button>
                </div>

                {recalcReport && (
                  <div className="rounded-xl border border-[#eef0f6] bg-[#f8f9fc] p-4 text-sm space-y-2 tabular-nums">
                    <div className="font-bold text-slate-800 text-xs">
                      {recalcReport.dry_run ? 'Dry-Run Preview (No Changes Saved Yet)' : 'Applied Reconciliation Result'}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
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
                      <div><span className="text-slate-500">Estimated (Pre-Purchase):</span> <strong>{recalcReport.estimated_sales_count}</strong></div>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Activity & Audit Log (10-Row Paginated) */}
              <div className={cardCls}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Recent Activity &amp; Audit Log ({filteredAudit.length})</h2>
                      <p className="text-xs text-slate-400">Tracks creates, edits, deletes, share links &amp; setting changes</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search user, action, table..."
                        value={auditSearch}
                        onChange={(e) => { setAuditSearch(e.target.value); setAuditPage(1); }}
                        className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-48 focus:outline-none focus:bg-white focus:border-indigo-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={loadAuditLogs}
                      className="p-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-600 hover:text-indigo-600"
                      title="Refresh audit log"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-3.5 py-2.5">Time</th>
                        <th className="px-3 py-2.5">User</th>
                        <th className="px-3 py-2.5">Action</th>
                        <th className="px-3 py-2.5">Module</th>
                        <th className="px-3.5 py-2.5">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      {pagedAudit.map((row) => (
                        <tr key={row.id} className="hover:bg-[#fafbff]">
                          <td className="px-3.5 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {String(row.created_at || '').slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                            {row.user_name || 'System'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                row.action.includes('delete') || row.action.includes('revoke')
                                  ? 'bg-rose-50 text-rose-600'
                                  : row.action.includes('create') || row.action.includes('enable')
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-indigo-50 text-indigo-700'
                              }`}
                            >
                              {row.action}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {row.table_name}
                          </td>
                          <td className="px-3.5 py-2 text-slate-500 max-w-xs truncate" title={row.details || ''}>
                            {row.details || '—'}
                          </td>
                        </tr>
                      ))}
                      {pagedAudit.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            {auditLoaded ? 'No activity logs match.' : 'Loading recent activity...'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredAudit.length > perPage && (
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>
                      Showing {(safeAuditPage - 1) * perPage + 1}–{Math.min(safeAuditPage * perPage, filteredAudit.length)} of {filteredAudit.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeAuditPage <= 1} onClick={() => setAuditPage(Math.max(1, safeAuditPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeAuditPage} / {auditTotalPages}</span>
                      <button type="button" disabled={safeAuditPage >= auditTotalPages} onClick={() => setAuditPage(Math.min(auditTotalPages, safeAuditPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {permUser && (
        <UserPermissionsModal
          user={permUser}
          accounts={accounts}
          saving={permSaving}
          onClose={() => !permSaving && setPermUser(null)}
          onSave={saveUserPermissions}
        />
      )}

      {restoring && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-6 max-w-sm w-full text-center space-y-3">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="font-bold text-slate-900">Restoring Database...</div>
            <div className="text-xs text-slate-500">Please wait and do not close or refresh this page.</div>
          </div>
        </div>
      )}
    </div>
  );
}
