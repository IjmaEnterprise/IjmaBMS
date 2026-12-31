import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Plus,
  Trash2,
  Wallet,
  Building2,
  Receipt,
  Users,
  CalendarClock,
  TrendingUp,
  Printer,
  Edit2,
  Search,
  ShieldCheck,
  X,
  Download,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api';

type AccountingType = 'operating_expense' | 'fixed_asset' | 'security_deposit' | 'owner_drawing' | 'owner_capital';

interface Category {
  id: number;
  name: string;
  accounting_type: AccountingType;
}

interface ExpenseRow {
  id: number;
  date: string;
  category: string;
  accounting_type: AccountingType;
  amount: number;
  account_id: number;
  account_name: string | null;
  note: string;
}

interface StaffMember {
  id: number;
  name: string;
  phone: string;
  role: string;
  monthly_salary: number;
}

interface StaffPaymentRow {
  id: number;
  staff_id: number;
  date: string;
  payment_type: string;
  amount: number;
  account_name: string | null;
  note: string;
}

interface RecurringBill {
  id: number;
  name: string;
  category: string;
  amount: number;
  account_id: number;
  account_name: string | null;
  due_day: number;
  last_paid_month: string | null;
}

const fmt2 = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

export default function ExpensesPage() {
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmt2(n)}`);

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const [tab, setTab] = useState<'ledger' | 'staff' | 'bills'>('ledger');
  const [items, setItems] = useState<ExpenseRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [summary, setSummary] = useState({
    total_operating_expense: 0,
    total_fixed_asset: 0,
    total_security_deposit: 0,
    total_owner_drawing: 0,
    grand_total: 0,
  });
  const [filterType, setFilterType] = useState<'all' | AccountingType>('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'month' | 'custom'>('all');
  const [dateFrom, setDateFrom] = useState(`${monthPrefix}-01`);
  const [dateTo, setDateTo] = useState(todayStr);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [savingExp, setSavingExp] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRow | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [form, setForm] = useState({
    date: todayStr,
    category: 'Rent',
    accounting_type: 'operating_expense' as AccountingType,
    amount: '',
    account_id: '1',
    note: '',
  });

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCat, setNewCat] = useState({ name: '', accounting_type: 'operating_expense' as AccountingType });
  const [catSaving, setCatSaving] = useState(false);
  const [editingExp, setEditingExp] = useState<ExpenseRow | null>(null);

  // Staff state
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffPayments, setStaffPayments] = useState<StaffPaymentRow[]>([]);
  const [staffMonth, setStaffMonth] = useState(monthPrefix);
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffForm, setStaffForm] = useState({ name: '', phone: '', role: '', monthly_salary: '' });
  const [payStaff, setPayStaff] = useState<{ id: number; name: string } | null>(null);
  const [staffPaySaving, setStaffPaySaving] = useState(false);
  const [staffPayForm, setStaffPayForm] = useState({ amount: '', payment_type: 'advance', account_id: '1', note: '' });

  // Bills state
  const [bills, setBills] = useState<RecurringBill[]>([]);
  const [currentMonth, setCurrentMonth] = useState(monthPrefix);
  const [billSaving, setBillSaving] = useState(false);
  const [payingBillId, setPayingBillId] = useState<number | null>(null);
  const [billForm, setBillForm] = useState({ name: '', category: 'Rent', amount: '', account_id: '1', due_day: '1' });

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    if (type === 'ok') setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 3500);
  };

  const loadAll = async () => {
    const [expRes, catRes, accRes, staffRes, billRes] = await Promise.all([
      api<{ items: ExpenseRow[]; summary: typeof summary }>('/api/expenses'),
      api<{ items: Category[] }>('/api/expenses/categories'),
      api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
      api<{ staff: StaffMember[]; payments?: StaffPaymentRow[]; month?: string }>('/api/expenses/staff'),
      api<{ items: RecurringBill[]; current_month: string }>('/api/expenses/bills'),
    ]);
    setItems(expRes.items || []);
    setSummary(
      expRes.summary || {
        total_operating_expense: 0,
        total_fixed_asset: 0,
        total_security_deposit: 0,
        total_owner_drawing: 0,
        grand_total: 0,
      }
    );
    setCategories(catRes.items || []);
    setAccounts(accRes.accounts || []);
    setStaff(staffRes.staff || []);
    setStaffPayments(staffRes.payments || []);
    setStaffMonth(staffRes.month || monthPrefix);
    setBills(billRes.items || []);
    setCurrentMonth(billRes.current_month || monthPrefix);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCategoryChange = (catName: string) => {
    if (catName === 'Owner Drawing') {
      setForm({ ...form, category: catName, accounting_type: 'owner_drawing' });
      return;
    }
    if (catName === 'Owner Capital') {
      setForm({ ...form, category: catName, accounting_type: 'owner_capital' });
      return;
    }
    const found = categories.find((c) => c.name === catName);
    setForm({
      ...form,
      category: catName,
      accounting_type: found ? found.accounting_type : form.accounting_type,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingExp || !form.amount || Number(form.amount) <= 0) return;
    setSavingExp(true);
    try {
      await api('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          date: form.date,
          category: form.category,
          accounting_type: form.accounting_type,
          amount: Number(form.amount),
          account_id: Number(form.account_id),
          note: form.note,
        }),
      });
      setForm({ ...form, amount: '', note: '' });
      flash('ok', `Saved ${form.category} (৳${fmt2(Number(form.amount))}) and synced Cash Book.`);
      await loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save record');
    } finally {
      setSavingExp(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (catSaving || !newCat.name.trim()) return;
    setCatSaving(true);
    try {
      await api('/api/expenses/categories', {
        method: 'POST',
        body: JSON.stringify(newCat),
      });
      await loadAll();
      setForm({ ...form, category: newCat.name.trim(), accounting_type: newCat.accounting_type });
      setNewCat({ name: '', accounting_type: 'operating_expense' });
      setShowNewCat(false);
      flash('ok', `Category "${newCat.name.trim()}" created.`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to create category');
    } finally {
      setCatSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api(`/api/expenses/${deleteTarget.id}`, { method: 'DELETE' });
      flash('ok', `Deleted #EXP-${deleteTarget.id} (${deleteTarget.category}) and synced account balance.`);
      setDeleteTarget(null);
      setDeleteConfirm('');
      await loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to delete record');
    } finally {
      setDeleteBusy(false);
    }
  };

  const printVoucher = (r: ExpenseRow) => {
    const w = window.open('', '_blank', 'width=440,height=540');
    if (!w) return;
    const escHtml = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Voucher #EXP-${Number(r.id)}</title>
      <style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;font-size:13px;color:#0f172a}h2{margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:14px}td{padding:8px 0;border-bottom:1px solid #e2e8f0}</style>
      </head><body>
      <h2>PAYMENT VOUCHER</h2>
      <div style="color:#64748b;font-size:12px">Voucher #EXP-${Number(r.id)} · Date: ${escHtml(r.date)}</div>
      <table>
        <tr><td>Category</td><td align="right"><b>${escHtml(r.category)}</b></td></tr>
        <tr><td>Type</td><td align="right" style="text-transform:capitalize">${escHtml(r.accounting_type.replace('_', ' '))}</td></tr>
        <tr><td>Account</td><td align="right">${escHtml(r.account_name || 'Cash')}</td></tr>
        <tr><td>Amount</td><td align="right"><b>৳ ${fmt2(r.amount)}</b></td></tr>
        <tr><td>Note</td><td align="right">${escHtml(r.note || '—')}</td></tr>
      </table>
      <div style="margin-top:44px;display:flex;justify-content:space-between;font-size:12px;color:#475569">
        <span>Prepared By</span><span>Received By</span>
      </div>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    w.document.close();
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((r) => {
      if (filterType !== 'all' && r.accounting_type !== filterType) return false;
      if (datePreset === 'today' && r.date !== todayStr) return false;
      if (datePreset === 'month' && !r.date.startsWith(monthPrefix)) return false;
      if (datePreset === 'custom') {
        if (dateFrom && r.date < dateFrom) return false;
        if (dateTo && r.date > dateTo) return false;
      }
      if (!q) return true;
      return (
        r.category.toLowerCase().includes(q) ||
        (r.note || '').toLowerCase().includes(q) ||
        (r.account_name || '').toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [items, filterType, datePreset, dateFrom, dateTo, searchQuery, todayStr, monthPrefix]);

  const filteredSum = useMemo(() => filtered.reduce((s, r) => s + Number(r.amount || 0), 0), [filtered]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filtered.slice((safePage - 1) * perPage, safePage * perPage),
    [filtered, safePage, perPage]
  );

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      'id,date,category,accounting_type,account,amount,note',
      ...filtered.map((r) =>
        [r.id, r.date, esc(r.category), r.accounting_type, esc(r.account_name || 'Cash'), Number(r.amount).toFixed(2), esc(r.note || '')].join(',')
      ),
    ].join('\n');
    const blob = new Blob(['\uFEFF' + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expenses_assets_${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const staffNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of staff) map.set(s.id, s.name);
    return map;
  }, [staff]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Expenses &amp; Assets</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Operating costs, fixed assets, security deposits, staff salary &amp; recurring bills
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1">
            {[
              { id: 'ledger', label: 'Expenses & Assets', icon: Receipt },
              { id: 'staff', label: `Staff (${staff.length})`, icon: Users },
              { id: 'bills', label: `Bills (${bills.length})`, icon: CalendarClock },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tab === t.id
                      ? 'bg-indigo-500 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
          <Link
            to="/cash?view=profit"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-xs font-semibold transition-colors"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Profit &amp; Loss</span>
          </Link>
        </div>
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
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {tab === 'ledger' && (
        <>
          {/* 4 Clean KPI Cards (Exact Accounting Split + Privacy Mode) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Operating Expenses</div>
                <div className="text-xl font-extrabold text-slate-900 mt-0.5">{m(summary.total_operating_expense)}</div>
                <div className="text-[10.5px] text-slate-400">Affects Profit &amp; Loss</div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Fixed Assets</div>
                <div className="text-xl font-extrabold text-slate-900 mt-0.5">{m(summary.total_fixed_asset)}</div>
                <div className="text-[10.5px] text-slate-400">Shop equipment &amp; furniture</div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Security Deposit</div>
                <div className="text-xl font-extrabold text-slate-900 mt-0.5">{m(summary.total_security_deposit)}</div>
                <div className="text-[10.5px] text-slate-400">Refundable shop advance</div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Total Outflow</div>
                <div className="text-xl font-extrabold text-slate-900 mt-0.5">{m(summary.grand_total)}</div>
                <div className="text-[10.5px] text-slate-400">
                  {summary.total_owner_drawing > 0 ? `Includes ${m(summary.total_owner_drawing)} drawings` : 'All non-inventory outflows'}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Entry Card */}
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-[13.5px] font-bold text-slate-900">Record New Expense / Asset</div>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600 capitalize">
                {form.accounting_type.replace('_', ' ')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category *</label>
                <div className="flex gap-1.5">
                  <select
                    value={form.category}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className={`flex-1 ${inputCls}`}
                  >
                    <optgroup label="Operating Expenses">
                      {categories.filter((c) => c.accounting_type === 'operating_expense').map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Fixed Assets (Capital)">
                      {categories.filter((c) => c.accounting_type === 'fixed_asset').map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Security & Advance Rent (Assets)">
                      {categories.filter((c) => c.accounting_type === 'security_deposit').map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Owner Equity (Personal)">
                      <option value="Owner Drawing">Owner Drawing (Cash Out)</option>
                      <option value="Owner Capital">Owner Capital (Cash In)</option>
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowNewCat(true)}
                    title="Create New Category"
                    className="px-3 py-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 text-slate-600 transition shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                <select
                  value={form.account_id}
                  onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                  className={inputCls}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingExp}
                  className="w-full px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20 transition"
                >
                  {savingExp ? 'Saving...' : 'Save Record'}
                </button>
              </div>
              <div className="sm:col-span-12">
                <input
                  type="text"
                  placeholder="Note / Details (e.g. Shop rent, Tea & Snacks, Electricity bill)..."
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </form>

          {/* Transaction History Table (10-Row Paginated + Date Presets + CSV) */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#f1f3f9] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-bold text-slate-900 text-sm">Transaction History</span>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#f4f5fb] text-slate-600 tabular-nums">
                    {filtered.length} · {m(filteredSum)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-[11px]">
                    {(
                      [
                        { id: 'all', label: 'All Dates' },
                        { id: 'today', label: 'Today' },
                        { id: 'month', label: 'This Month' },
                        { id: 'custom', label: 'Range' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setDatePreset(d.id);
                          setPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                          datePreset === d.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  {datePreset === 'custom' && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="px-2 py-1 rounded-lg border border-[#eceef5] bg-[#f8f9fc] text-xs" />
                      <span className="text-slate-400">–</span>
                      <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="px-2 py-1 rounded-lg border border-[#eceef5] bg-[#f8f9fc] text-xs" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-500" /> CSV
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1">
                  {(['all', 'operating_expense', 'fixed_asset', 'security_deposit', 'owner_drawing', 'owner_capital'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setFilterType(t);
                        setPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                        filterType === t ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {t === 'all'
                        ? 'All'
                        : t === 'operating_expense'
                        ? 'Operating'
                        : t === 'fixed_asset'
                        ? 'Fixed Assets'
                        : t === 'security_deposit'
                        ? 'Deposit'
                        : t === 'owner_drawing'
                        ? 'Drawings'
                        : 'Capital'}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search category, note, date..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700 w-52 focus:outline-none focus:bg-white focus:border-indigo-400"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Account</th>
                    <th className="px-3 py-3 text-right">Amount (৳)</th>
                    <th className="px-3 py-3">Note</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {pagedItems.map((r) => (
                    <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 text-slate-500 text-xs font-mono whitespace-nowrap">{r.date}</td>
                      <td className="px-3 py-3 font-semibold text-slate-800">{r.category}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg text-[10.5px] font-semibold capitalize ${
                            r.accounting_type === 'fixed_asset'
                              ? 'bg-indigo-50 text-indigo-600'
                              : r.accounting_type === 'security_deposit'
                              ? 'bg-amber-50 text-amber-700'
                              : r.accounting_type === 'owner_capital'
                              ? 'bg-emerald-50 text-emerald-600'
                              : r.accounting_type === 'owner_drawing'
                              ? 'bg-orange-50 text-orange-600'
                              : 'bg-rose-50 text-rose-600'
                          }`}
                        >
                          {r.accounting_type.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-500 text-xs whitespace-nowrap">{r.account_name || 'Cash'}</td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900 whitespace-nowrap">{m(r.amount)}</td>
                      <td className="px-3 py-3 text-slate-500 text-xs max-w-[260px] truncate" title={r.note || ''}>
                        {r.note || '—'}
                      </td>
                      <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingExp({ ...r })}
                          className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => printVoucher(r)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                          title="Print Voucher"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(r);
                            setDeleteConfirm('');
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                          title="Delete & Reverse"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {pagedItems.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-xs text-slate-400">
                        No records match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* 10-Row Pagination Footer */}
            <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span>Rows</span>
                <select
                  value={perPage}
                  onChange={(e) => {
                    setPerPage(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span>
                  Showing {filtered.length === 0 ? 0 : (safePage - 1) * perPage + 1}–{Math.min(safePage * perPage, filtered.length)} of {filtered.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(Math.max(1, safePage - 1))}
                  className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold hover:bg-[#f8f9fc]"
                >
                  Prev
                </button>
                <span className="px-2 font-semibold text-slate-700 tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                  className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold hover:bg-[#f8f9fc]"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'staff' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (staffSaving || !staffForm.name.trim()) return;
              setStaffSaving(true);
              try {
                await api('/api/expenses/staff', {
                  method: 'POST',
                  body: JSON.stringify({ ...staffForm, monthly_salary: Number(staffForm.monthly_salary || 0) }),
                });
                setStaffForm({ name: '', phone: '', role: '', monthly_salary: '' });
                flash('ok', 'Staff member added.');
                await loadAll();
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Failed to add staff');
              } finally {
                setStaffSaving(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Staff Name *</label>
              <input type="text" required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
              <input type="text" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Role</label>
              <input type="text" placeholder="Salesman / Helper" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Monthly Salary (৳)</label>
              <input type="number" min="0" value={staffForm.monthly_salary} onChange={(e) => setStaffForm({ ...staffForm, monthly_salary: e.target.value })} className={inputCls} />
            </div>
            <button type="submit" disabled={staffSaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
              {staffSaving ? 'Adding...' : 'Add Staff'}
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#f1f3f9] text-sm font-bold text-slate-900">
              Staff Directory ({staff.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-3 py-3">Role</th>
                    <th className="px-3 py-3">Phone</th>
                    <th className="px-3 py-3 text-right">Monthly Salary</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {staff.map((s) => (
                    <tr key={s.id} className="hover:bg-[#f8f9fc]">
                      <td className="px-5 py-3 font-semibold text-slate-800">{s.name}</td>
                      <td className="px-3 py-3 text-slate-500">{s.role || '—'}</td>
                      <td className="px-3 py-3 text-slate-500">{s.phone || '—'}</td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">{m(s.monthly_salary)}</td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPayStaff({ id: s.id, name: s.name })}
                          className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold"
                        >
                          Pay Salary / Advance
                        </button>
                      </td>
                    </tr>
                  ))}
                  {staff.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-400">
                        No staff members added yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {staffPayments.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#f1f3f9] text-sm font-bold text-slate-900">
                Payments This Month ({staffMonth})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr>
                      <th className="px-5 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Staff</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Account</th>
                      <th className="px-3 py-2.5">Note</th>
                      <th className="px-5 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {staffPayments.map((sp) => (
                      <tr key={sp.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-2.5 font-mono text-slate-500">{sp.date}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">{staffNameById.get(sp.staff_id) || `Staff #${sp.staff_id}`}</td>
                        <td className="px-3 py-2.5 capitalize">{sp.payment_type}</td>
                        <td className="px-3 py-2.5 text-slate-500">{sp.account_name || 'Cash'}</td>
                        <td className="px-3 py-2.5 text-slate-500">{sp.note || '—'}</td>
                        <td className="px-5 py-2.5 text-right font-bold text-slate-900">{m(sp.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'bills' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (billSaving || !billForm.name.trim() || Number(billForm.amount) <= 0) return;
              setBillSaving(true);
              try {
                await api('/api/expenses/bills', {
                  method: 'POST',
                  body: JSON.stringify({
                    ...billForm,
                    amount: Number(billForm.amount),
                    account_id: Number(billForm.account_id),
                    due_day: Number(billForm.due_day),
                  }),
                });
                setBillForm({ name: '', category: 'Rent', amount: '', account_id: '1', due_day: '1' });
                flash('ok', 'Recurring monthly bill added.');
                await loadAll();
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Failed to add bill');
              } finally {
                setBillSaving(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Bill Name *</label>
              <input type="text" required placeholder="e.g. Shop Rent" value={billForm.name} onChange={(e) => setBillForm({ ...billForm, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category</label>
              <input type="text" value={billForm.category} onChange={(e) => setBillForm({ ...billForm, category: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
              <input type="number" step="0.01" min="0.01" required value={billForm.amount} onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
              <select value={billForm.account_id} onChange={(e) => setBillForm({ ...billForm, account_id: e.target.value })} className={inputCls}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <button type="submit" disabled={billSaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
              {billSaving ? 'Adding...' : 'Add Monthly Bill'}
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Bill</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Account</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-3 py-3 text-center">Status ({currentMonth})</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {bills.map((b) => {
                    const isPaid = b.last_paid_month === currentMonth;
                    return (
                      <tr key={b.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-3 font-semibold text-slate-800">{b.name}</td>
                        <td className="px-3 py-3 text-slate-500">{b.category}</td>
                        <td className="px-3 py-3 text-slate-500">{b.account_name || 'Cash'}</td>
                        <td className="px-3 py-3 text-right font-bold text-slate-900">{m(b.amount)}</td>
                        <td className="px-3 py-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${isPaid ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
                            {isPaid ? 'Paid' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={payingBillId === b.id}
                            onClick={async () => {
                              if (isPaid && !confirm(`"${b.name}" is already marked Paid for ${currentMonth}. Record another payment anyway?`)) {
                                return;
                              }
                              setPayingBillId(b.id);
                              try {
                                await api(`/api/expenses/bills/${b.id}/pay`, { method: 'POST' });
                                flash('ok', `Paid "${b.name}" (${m(b.amount)}) and synced Cash Book.`);
                                await loadAll();
                              } catch (err) {
                                flash('error', err instanceof Error ? err.message : 'Bill payment failed');
                              } finally {
                                setPayingBillId(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold"
                          >
                            {payingBillId === b.id ? '...' : isPaid ? 'Pay Again' : 'Pay Now'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`Remove recurring bill "${b.name}"? Past paid expenses remain in history.`)) return;
                              await api(`/api/expenses/bills/${b.id}`, { method: 'DELETE' });
                              flash('ok', `Removed recurring bill "${b.name}".`);
                              await loadAll();
                            }}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                            title="Delete Recurring Bill"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {bills.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                        No recurring bills set up yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editingExp && (
        <div
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => !editSaving && setEditingExp(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (editSaving) return;
              setEditSaving(true);
              try {
                await api(`/api/expenses/${editingExp.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    date: editingExp.date,
                    category: editingExp.category,
                    accounting_type: editingExp.accounting_type,
                    amount: Number(editingExp.amount),
                    account_id: Number(editingExp.account_id),
                    note: editingExp.note,
                  }),
                });
                setEditingExp(null);
                flash('ok', 'Record updated and Cash Book synced.');
                await loadAll();
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Failed to update record');
              } finally {
                setEditSaving(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Edit Record #EXP-{editingExp.id}</h3>
              <button type="button" disabled={editSaving} onClick={() => setEditingExp(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
              <input type="date" required value={editingExp.date} onChange={(e) => setEditingExp({ ...editingExp, date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category</label>
              <select
                value={editingExp.category}
                onChange={(e) => {
                  const val = e.target.value;
                  const found = categories.find((c) => c.name === val);
                  const accType: AccountingType =
                    val === 'Owner Drawing'
                      ? 'owner_drawing'
                      : val === 'Owner Capital'
                      ? 'owner_capital'
                      : found
                      ? found.accounting_type
                      : editingExp.accounting_type;
                  setEditingExp({ ...editingExp, category: val, accounting_type: accType });
                }}
                className={inputCls}
              >
                <optgroup label="Operating Expenses">
                  {categories.filter((c) => c.accounting_type === 'operating_expense').map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Fixed Assets (Capital)">
                  {categories.filter((c) => c.accounting_type === 'fixed_asset').map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Security & Advance Rent (Assets)">
                  {categories.filter((c) => c.accounting_type === 'security_deposit').map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Owner Equity (Personal)">
                  <option value="Owner Drawing">Owner Drawing</option>
                  <option value="Owner Capital">Owner Capital</option>
                </optgroup>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳)</label>
                <input type="number" step="0.01" min="0.01" required value={editingExp.amount} onChange={(e) => setEditingExp({ ...editingExp, amount: Number(e.target.value) })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                <select value={editingExp.account_id} onChange={(e) => setEditingExp({ ...editingExp, account_id: Number(e.target.value) })} className={inputCls}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
              <input type="text" value={editingExp.note || ''} onChange={(e) => setEditingExp({ ...editingExp, note: e.target.value })} className={inputCls} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={editSaving} onClick={() => setEditingExp(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={editSaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete Confirmation Modal (with past-date CONFIRM guard) */}
      {deleteTarget && (() => {
        const isPast = deleteTarget.date < todayStr;
        const canDelete = !isPast || deleteConfirm.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/45 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">Delete Record #EXP-{deleteTarget.id}?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {deleteTarget.category} · <b>{m(deleteTarget.amount)}</b> ({deleteTarget.date})
                  </p>
                </div>
                <button type="button" disabled={deleteBusy} onClick={() => setDeleteTarget(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                This will permanently remove the entry and automatically recalculate your Cash Book &amp; Account balance.
              </div>
              {isPast && (
                <div>
                  <label className="block text-[11px] font-semibold text-rose-600 mb-1">
                    Past-date record — type <b>CONFIRM</b> to unlock delete
                  </label>
                  <input
                    type="text"
                    placeholder="Type CONFIRM"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    className={inputCls}
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={deleteBusy} onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canDelete || deleteBusy}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold"
                >
                  {deleteBusy ? 'Deleting...' : 'Delete & Reverse'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* New Category Modal */}
      {showNewCat && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddCategory} className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Create Expense / Asset Category</h3>
              <button type="button" onClick={() => setShowNewCat(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Category Name *</label>
              <input type="text" required placeholder="e.g. Shop Rent, Tea & Snacks, Decoration" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Accounting Type *</label>
              <select value={newCat.accounting_type} onChange={(e) => setNewCat({ ...newCat, accounting_type: e.target.value as AccountingType })} className={inputCls}>
                <option value="operating_expense">Operating Expense (Rent, Tea, Electricity, Internet...)</option>
                <option value="fixed_asset">Fixed Asset / Capital (Table, Furniture, Decoration...)</option>
                <option value="security_deposit">Security Deposit / Advance Rent (Refundable Asset)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewCat(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={catSaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                {catSaving ? 'Saving...' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Staff Modal */}
      {payStaff && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (staffPaySaving) return;
              setStaffPaySaving(true);
              try {
                await api(`/api/expenses/staff/${payStaff.id}/pay`, {
                  method: 'POST',
                  body: JSON.stringify({ ...staffPayForm, amount: Number(staffPayForm.amount), account_id: Number(staffPayForm.account_id) }),
                });
                flash('ok', `Recorded ${staffPayForm.payment_type} for ${payStaff.name} and synced Cash Book.`);
                setPayStaff(null);
                setStaffPayForm({ amount: '', payment_type: 'advance', account_id: '1', note: '' });
                await loadAll();
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Staff payment failed');
              } finally {
                setStaffPaySaving(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Pay {payStaff.name}</h3>
              <button type="button" disabled={staffPaySaving} onClick={() => setPayStaff(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Type</label>
              <select value={staffPayForm.payment_type} onChange={(e) => setStaffPayForm({ ...staffPayForm, payment_type: e.target.value })} className={inputCls}>
                <option value="advance">Advance</option>
                <option value="salary">Monthly Salary</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
              <input type="number" step="0.01" min="0.01" required value={staffPayForm.amount} onChange={(e) => setStaffPayForm({ ...staffPayForm, amount: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
              <select value={staffPayForm.account_id} onChange={(e) => setStaffPayForm({ ...staffPayForm, account_id: e.target.value })} className={inputCls}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
              <input type="text" value={staffPayForm.note} onChange={(e) => setStaffPayForm({ ...staffPayForm, note: e.target.value })} className={inputCls} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={staffPaySaving} onClick={() => setPayStaff(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={staffPaySaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                {staffPaySaving ? 'Saving...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
