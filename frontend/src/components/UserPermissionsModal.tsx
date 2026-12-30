import { useState } from 'react';
import {
  ShieldCheck,
  X,
  LayoutGrid,
  Wallet,
  Eye,
  Lock,
  Check,
  RotateCcw,
} from 'lucide-react';
import {
  ROLE_LABELS,
  ROLE_PRESETS,
  type BoolPermKey,
  type Role,
  type UserPermissions,
} from '../lib/permissions';

interface AccountOption {
  id: number;
  name: string;
  type: string;
}

interface MenuGroupDef {
  key: BoolPermKey;
  label: string;
  tabs?: Array<{ key: BoolPermKey; label: string }>;
}

const MENU_TREE: MenuGroupDef[] = [
  { key: 'page_dashboard', label: 'Dashboard' },
  {
    key: 'page_sales',
    label: 'Sales / Challan',
    tabs: [
      { key: 'tab_sales_memo', label: 'Sales Memo' },
      { key: 'tab_sales_counter', label: 'Cash Counter (নগদ)' },
      { key: 'tab_sales_drafts', label: 'Drafts / Quotes' },
    ],
  },
  { key: 'page_purchases', label: 'Purchases' },
  { key: 'page_returns', label: 'Returns' },
  { key: 'page_mobile', label: 'Flexiload & MFS' },
  { key: 'page_products', label: 'Products & Stock' },
  {
    key: 'page_customers',
    label: 'Customers & Khata',
    tabs: [
      { key: 'tab_khata_customers', label: 'Customers' },
      { key: 'tab_khata_suppliers', label: 'Suppliers' },
      { key: 'tab_khata_technicians', label: 'Technicians' },
    ],
  },
  { key: 'page_expenses', label: 'Expenses & Assets' },
  { key: 'page_cash', label: 'Cash & Bank Book' },
  {
    key: 'page_capital',
    label: 'Capital & Balance',
    tabs: [
      { key: 'tab_capital_balance', label: 'Balance Sheet' },
      { key: 'tab_capital_sources', label: 'Capital & Suppliers' },
      { key: 'tab_capital_funds', label: 'Member Deposits' },
    ],
  },
  {
    key: 'page_reports',
    label: 'Reports & Insights',
    tabs: [
      { key: 'tab_reports_monthly', label: 'Monthly Statement' },
      { key: 'tab_reports_growth', label: 'Profit & Growth' },
      { key: 'tab_reports_analytics', label: 'Sales Analytics' },
      { key: 'tab_reports_ledger', label: 'Product History' },
      { key: 'tab_reports_opening', label: 'Opening Check' },
    ],
  },
  {
    key: 'page_settings',
    label: 'Settings',
    tabs: [
      { key: 'tab_settings_shop', label: 'Shop & Print' },
      { key: 'tab_settings_pricing', label: 'Pricing & Rules' },
      { key: 'tab_settings_accounts', label: 'Accounts' },
      { key: 'tab_settings_catalog', label: 'Groups & Brands' },
      { key: 'tab_settings_users', label: 'Team & Passwords' },
      { key: 'tab_settings_shared', label: 'Shared Links' },
      { key: 'tab_settings_controls', label: 'Backup & Audit' },
    ],
  },
];

export default function UserPermissionsModal({
  user,
  accounts,
  saving,
  onClose,
  onSave,
}: {
  user: { id: number; name: string; username: string; role: Role; permissions: UserPermissions };
  accounts: AccountOption[];
  saving: boolean;
  onClose: () => void;
  onSave: (role: Role, perms: UserPermissions) => Promise<void>;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [perms, setPerms] = useState<UserPermissions>(() => ({
    ...ROLE_PRESETS[user.role],
    ...(user.permissions || {}),
  }));

  const isAdmin = role === 'admin';

  const applyPreset = (presetRole: Role) => {
    setRole(presetRole);
    setPerms({ ...ROLE_PRESETS[presetRole] });
  };

  const toggleBool = (key: BoolPermKey) => {
    if (isAdmin) return;
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleMenuWithTabs = (menu: MenuGroupDef) => {
    if (isAdmin) return;
    setPerms((prev) => {
      const nextVal = !prev[menu.key];
      const next = { ...prev, [menu.key]: nextVal };
      if (menu.tabs) {
        for (const t of menu.tabs) next[t.key] = nextVal;
      }
      return next;
    });
  };

  const toggleAccountMode = (allMode: boolean) => {
    if (isAdmin) return;
    if (allMode) {
      setPerms((prev) => ({ ...prev, allowed_account_ids: null }));
    } else {
      // Default to Cash (id=1) or first account so at least one account is picked
      const fallback = accounts.find((a) => a.id === 1)?.id ?? accounts[0]?.id;
      setPerms((prev) => ({
        ...prev,
        allowed_account_ids: fallback ? [fallback] : [],
      }));
    }
  };

  const toggleAccountId = (id: number) => {
    if (isAdmin) return;
    setPerms((prev) => {
      const cur = prev.allowed_account_ids ?? accounts.map((a) => a.id);
      const exists = cur.includes(id);
      const next = exists ? cur.filter((x) => x !== id) : [...cur, id];
      return { ...prev, allowed_account_ids: next };
    });
  };

  const allAccountsMode = perms.allowed_account_ids === null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-[#eef0f6] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#f1f3f9] bg-gradient-to-r from-[#fafbff] to-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                Access &amp; Permissions — {user.name} <span className="text-slate-400 font-semibold">(@{user.username})</span>
              </h3>
              <p className="text-xs text-slate-500">
                Choose exact sidebar menus, sub-tabs, payment accounts, Cost/Profit visibility &amp; Price/Margin locks
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* 1-Click Role Presets */}
          <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs font-bold text-slate-700">Role Preset Template:</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['manager', 'accounts', 'sales'] as Role[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applyPreset(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    role === r
                      ? 'bg-indigo-500 text-white shadow-xs'
                      : 'bg-white border border-[#e2e6f0] text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                  }`}
                >
                  {ROLE_LABELS[r]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPerms({ ...ROLE_PRESETS[role] })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-white"
                title="Reset to default permissions for this role"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>
          </div>

          {/* SECTION 1: SIDEBAR MENUS & SUB-TABS */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>1. Sidebar Menus &amp; Sub-Tabs Visibility</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {MENU_TREE.map((menu) => {
                const checked = Boolean(perms[menu.key]);
                return (
                  <div
                    key={menu.key}
                    className={`rounded-xl border p-3 transition ${
                      checked ? 'border-indigo-200 bg-indigo-50/25' : 'border-[#eef0f6] bg-white'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="text-xs font-bold text-slate-800">{menu.label}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isAdmin}
                        onChange={() => toggleMenuWithTabs(menu)}
                        className="w-4 h-4 rounded accent-indigo-600"
                      />
                    </label>
                    {menu.tabs && checked && (
                      <div className="mt-2.5 pt-2 border-t border-indigo-100/80 flex flex-wrap gap-1.5">
                        {menu.tabs.map((tb) => {
                          const tOn = Boolean(perms[tb.key]);
                          return (
                            <button
                              key={tb.key}
                              type="button"
                              disabled={isAdmin}
                              onClick={() => toggleBool(tb.key)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                                tOn
                                  ? 'bg-indigo-500 text-white border-indigo-500'
                                  : 'bg-white text-slate-500 border-[#dce2ee] hover:border-indigo-300'
                              }`}
                            >
                              {tOn && <Check className="w-3 h-3" />}
                              <span>{tb.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION 2: ALLOWED PAYMENT ACCOUNTS */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                <Wallet className="w-3.5 h-3.5" />
                <span>2. Allowed Payment Accounts (Cash / Bank / MFS / SIM)</span>
              </div>
              <div className="inline-flex rounded-lg bg-[#f4f5fb] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => toggleAccountMode(true)}
                  className={`px-2.5 py-1 rounded-md font-bold transition ${
                    allAccountsMode ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  All Accounts
                </button>
                <button
                  type="button"
                  onClick={() => toggleAccountMode(false)}
                  className={`px-2.5 py-1 rounded-md font-bold transition ${
                    !allAccountsMode ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Select Specific
                </button>
              </div>
            </div>

            {allAccountsMode ? (
              <div className="rounded-xl border border-[#eef0f6] bg-[#fafbff] px-3.5 py-2.5 text-xs text-slate-500">
                This user can see and record transactions in <b>all active accounts</b>. Switch to <b>Select Specific</b> to restrict which Cash, Bank, MFS, or SIM accounts they can use.
              </div>
            ) : (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/20 p-3 flex flex-wrap gap-2">
                {accounts.map((acc) => {
                  const selected = (perms.allowed_account_ids || []).includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => toggleAccountId(acc.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        selected
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-600 border-[#dce2ee] hover:border-indigo-300'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                      <span>{acc.name}</span>
                      <span className={`text-[9.5px] uppercase px-1.5 py-0.2 rounded ${selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-400'}`}>
                        {acc.type}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION 3: SENSITIVE FINANCIAL VISIBILITY */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
              <Eye className="w-3.5 h-3.5" />
              <span>3. Sensitive Financial Visibility (Server-Enforced)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    key: 'view_cost' as BoolPermKey,
                    title: 'View Cost Price / WAC',
                    desc: 'Shows Cost/WAC in Products & live Cost badge on Sales Memo after product select',
                  },
                  {
                    key: 'view_profit' as BoolPermKey,
                    title: 'View Profit & Margin',
                    desc: 'Shows Profit cards & columns in Dashboard, Sales, Customer Khata & Reports',
                  },
                  {
                    key: 'view_cash_balance' as BoolPermKey,
                    title: 'View Cash & Bank Balances',
                    desc: 'Shows Shop Cash in Hand, Bank & MFS live balance amounts',
                  },
                ]
              ).map((item) => (
                <label
                  key={item.key}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-2 cursor-pointer transition ${
                    perms[item.key] ? 'border-emerald-200 bg-emerald-50/40' : 'border-[#eef0f6] bg-white'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(perms[item.key])}
                    disabled={isAdmin}
                    onChange={() => toggleBool(item.key)}
                    className="w-4 h-4 rounded accent-emerald-600 mt-0.5 shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* SECTION 4: PRICING, MARGIN & HIGH-RISK CONTROLS */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
              <Lock className="w-3.5 h-3.5" />
              <span>4. Pricing, Margin &amp; Action Locks</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    key: 'edit_price_margin' as BoolPermKey,
                    title: 'Edit Selling Price & Margin %',
                    desc: 'When OFF: Sales Memo unit price is strictly locked to catalog Sale Price; cannot edit Price/Margin in Products or Purchases',
                  },
                  {
                    key: 'manage_discount' as BoolPermKey,
                    title: 'Give Extra Discount / Less Commission',
                    desc: 'When OFF: Cannot apply item % discount or bill-level Less on Sales Memos',
                  },
                  {
                    key: 'edit_delete_records' as BoolPermKey,
                    title: 'Edit / Delete Saved Memos & Adjustments',
                    desc: 'When OFF: Can create new bills, but cannot edit/delete saved memos, reverse payments, or adjust stock',
                  },
                  {
                    key: 'share_links' as BoolPermKey,
                    title: 'Share Public Portal Links',
                    desc: 'Allows sharing Customer/Supplier Khata, Memos & Capital links via WhatsApp/Messenger/SMS/Email',
                  },
                ]
              ).map((item) => (
                <label
                  key={item.key}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-2 cursor-pointer transition ${
                    perms[item.key] ? 'border-amber-200 bg-amber-50/35' : 'border-[#eef0f6] bg-white'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(perms[item.key])}
                    disabled={isAdmin}
                    onChange={() => toggleBool(item.key)}
                    className="w-4 h-4 rounded accent-indigo-600 mt-0.5 shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#f1f3f9] bg-[#fafbff] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Changes apply <b>immediately</b> on the user&apos;s next click (no re-login required).
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#dce2ee] bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(role, perms)}
              className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold shadow-sm shadow-indigo-500/20"
            >
              {saving ? 'Saving...' : 'Save Permissions'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
