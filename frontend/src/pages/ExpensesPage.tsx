import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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

const fmt2 = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

export default function ExpensesPage() {
  const [tab, setTab] = useState<'ledger' | 'staff' | 'bills'>('ledger');
  const [items, setItems] = useState<ExpenseRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [summary, setSummary] = useState({ total_operating_expense: 0, total_fixed_asset: 0, grand_total: 0 });
  const [filterType, setFilterType] = useState<'all' | AccountingType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: 'Rent',
    accounting_type: 'operating_expense' as AccountingType,
    amount: '',
    account_id: '1',
    note: '',
  });

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCat, setNewCat] = useState({ name: '', accounting_type: 'operating_expense' as AccountingType });
  const [editingExp, setEditingExp] = useState<ExpenseRow | null>(null);

  // Staff state
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffForm, setStaffForm] = useState({ name: '', phone: '', role: '', monthly_salary: '' });
  const [payStaff, setPayStaff] = useState<{ id: number; name: string } | null>(null);
  const [staffPayForm, setStaffPayForm] = useState({ amount: '', payment_type: 'advance', account_id: '1', note: '' });

  // Bills state
  const [bills, setBills] = useState<RecurringBill[]>([]);
  const [currentMonth, setCurrentMonth] = useState('');
  const [billForm, setBillForm] = useState({ name: '', category: 'Rent', amount: '', account_id: '1', due_day: '1' });

  const loadAll = async () => {
    const [expRes, catRes, accRes, staffRes, billRes] = await Promise.all([
      api<{ items: ExpenseRow[]; summary: typeof summary }>('/api/expenses'),
      api<{ items: Category[] }>('/api/expenses/categories'),
      api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
      api<{ staff: StaffMember[] }>('/api/expenses/staff'),
      api<{ items: RecurringBill[]; current_month: string }>('/api/expenses/bills'),
    ]);
    setItems(expRes.items || []);
    setSummary(expRes.summary || { total_operating_expense: 0, total_fixed_asset: 0, grand_total: 0 });
    setCategories(catRes.items || []);
    setAccounts(accRes.accounts || []);
    setStaff(staffRes.staff || []);
    setBills(billRes.items || []);
    setCurrentMonth(billRes.current_month || new Date().toISOString().slice(0, 7));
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
    if (!form.amount || Number(form.amount) <= 0) return;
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
    loadAll();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    await api('/api/expenses/categories', {
      method: 'POST',
      body: JSON.stringify(newCat),
    });
    await loadAll();
    setForm({ ...form, category: newCat.name.trim(), accounting_type: newCat.accounting_type });
    setNewCat({ name: '', accounting_type: 'operating_expense' });
    setShowNewCat(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this record and reverse its account balance?')) return;
    await api(`/api/expenses/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const printVoucher = (r: ExpenseRow) => {
    const w = window.open('', '_blank', 'width=420,height=520');
    if (!w) return;
    w.document.write(`
      <html><head><title>Voucher #${r.id}</title>
      <style>body{font-family:sans-serif;padding:20px;font-size:13px}h2{margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:12px}td{padding:6px 0;border-bottom:1px solid #eee}</style>
      </head><body>
      <h2>PAYMENT VOUCHER</h2>
      <div>Voucher #EXP-${r.id} · Date: ${r.date}</div>
      <table>
        <tr><td>Category</td><td align="right"><b>${r.category}</b></td></tr>
        <tr><td>Type</td><td align="right">${r.accounting_type.replace('_', ' ')}</td></tr>
        <tr><td>Account</td><td align="right">${r.account_name || 'Cash'}</td></tr>
        <tr><td>Amount</td><td align="right"><b>৳ ${Number(r.amount).toFixed(2)}</b></td></tr>
        <tr><td>Note</td><td align="right">${r.note || '—'}</td></tr>
      </table>
      <div style="margin-top:40px;display:flex;justify-content:space-between">
        <span>Prepared By</span><span>Received By</span>
      </div>
      <script>window.print();</script>
      </body></html>
    `);
    w.document.close();
  };

  const securityTotal = useMemo(
    () => items.filter((r) => r.accounting_type === 'security_deposit').reduce((s, r) => s + Number(r.amount || 0), 0),
    [items]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((r) => {
      if (filterType !== 'all' && r.accounting_type !== filterType) return false;
      if (!q) return true;
      return (
        r.category.toLowerCase().includes(q) ||
        (r.note || '').toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [items, filterType, searchQuery]);

  const filteredSum = useMemo(() => filtered.reduce((s, r) => s + Number(r.amount || 0), 0), [filtered]);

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
              { id: 'staff', label: 'Staff & Salary', icon: Users },
              { id: 'bills', label: 'Recurring Bills', icon: CalendarClock },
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

      {tab === 'ledger' && (
        <>
          {/* 4 Clean KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Operating Expenses</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  ৳ {fmt2(summary.total_operating_expense)}
                </div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Fixed Assets</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  ৳ {fmt2(summary.total_fixed_asset)}
                </div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Security Deposit</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  ৳ {fmt2(securityTotal)}
                </div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Total Outflow</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  ৳ {fmt2(summary.grand_total)}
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
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                {form.accounting_type.replace('_', ' ')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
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
                    className="px-3 py-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 text-slate-600 transition"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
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
              <div>
                <button
                  type="submit"
                  className="w-full px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20 transition"
                >
                  Save Record
                </button>
              </div>
              <div className="sm:col-span-6">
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

          {/* Transaction History Table */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="font-bold text-slate-900 text-sm">Transaction History</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#f4f5fb] text-slate-600 tabular-nums">
                  {filtered.length} · ৳ {fmt2(filteredSum)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search category or note..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700 w-44 focus:outline-none focus:bg-white focus:border-indigo-400"
                  />
                </div>
                <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1">
                  {(['all', 'operating_expense', 'fixed_asset', 'security_deposit', 'owner_drawing', 'owner_capital'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setFilterType(t)}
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
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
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
                  {filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 text-slate-500 text-xs whitespace-nowrap">{r.date}</td>
                      <td className="px-3 py-3 font-semibold text-slate-800">{r.category}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${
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
                      <td className="px-3 py-3 text-slate-500 text-xs">{r.account_name || 'Cash'}</td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {fmt2(r.amount)}</td>
                      <td className="px-3 py-3 text-slate-500 text-xs max-w-[260px] truncate">{r.note || '—'}</td>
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
                          onClick={() => handleDelete(r.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                          title="Delete & Reverse"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-xs text-slate-400">
                        No records match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'staff' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api('/api/expenses/staff', {
                method: 'POST',
                body: JSON.stringify({ ...staffForm, monthly_salary: Number(staffForm.monthly_salary || 0) }),
              });
              setStaffForm({ name: '', phone: '', role: '', monthly_salary: '' });
              loadAll();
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
              <input type="number" value={staffForm.monthly_salary} onChange={(e) => setStaffForm({ ...staffForm, monthly_salary: e.target.value })} className={inputCls} />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
              Add Staff
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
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
                    <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {fmt2(s.monthly_salary)}</td>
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
      )}

      {tab === 'bills' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api('/api/expenses/bills', {
                method: 'POST',
                body: JSON.stringify({ ...billForm, amount: Number(billForm.amount), account_id: Number(billForm.account_id), due_day: Number(billForm.due_day) }),
              });
              setBillForm({ name: '', category: 'Rent', amount: '', account_id: '1', due_day: '1' });
              loadAll();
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
              <input type="number" required value={billForm.amount} onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
              <select value={billForm.account_id} onChange={(e) => setBillForm({ ...billForm, account_id: e.target.value })} className={inputCls}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
              Add Monthly Bill
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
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
                      <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {fmt2(b.amount)}</td>
                      <td className="px-3 py-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${isPaid ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
                          {isPaid ? 'Paid' : 'Unpaid'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/expenses/bills/${b.id}/pay`, { method: 'POST' });
                            loadAll();
                          }}
                          className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold"
                        >
                          Pay Now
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
      )}

      {/* Edit Expense Modal */}
      {editingExp && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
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
              loadAll();
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Edit Record #{editingExp.id}</h3>
              <button type="button" onClick={() => setEditingExp(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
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
                <input type="number" step="0.01" required value={editingExp.amount} onChange={(e) => setEditingExp({ ...editingExp, amount: Number(e.target.value) })} className={inputCls} />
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
              <button type="button" onClick={() => setEditingExp(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">Save Changes</button>
            </div>
          </form>
        </div>
      )}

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
              <input type="text" required placeholder="e.g. Shop Rent, Table Purchase, Decoration" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Accounting Type *</label>
              <select value={newCat.accounting_type} onChange={(e) => setNewCat({ ...newCat, accounting_type: e.target.value as AccountingType })} className={inputCls}>
                <option value="operating_expense">Operating Expense (Rent, Tea, Electricity, Internet...)</option>
                <option value="fixed_asset">Fixed Asset / Capital (Table, Furniture, Decoration...)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewCat(false)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">Save Category</button>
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
              await api(`/api/expenses/staff/${payStaff.id}/pay`, {
                method: 'POST',
                body: JSON.stringify({ ...staffPayForm, amount: Number(staffPayForm.amount), account_id: Number(staffPayForm.account_id) }),
              });
              setPayStaff(null);
              setStaffPayForm({ amount: '', payment_type: 'advance', account_id: '1', note: '' });
              loadAll();
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Pay {payStaff.name}</h3>
              <button type="button" onClick={() => setPayStaff(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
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
              <input type="number" required value={staffPayForm.amount} onChange={(e) => setStaffPayForm({ ...staffPayForm, amount: e.target.value })} className={inputCls} />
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
              <button type="button" onClick={() => setPayStaff(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">Confirm Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
