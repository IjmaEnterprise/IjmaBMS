import { useEffect, useState } from 'react';
import { Plus, Trash2, Wallet, Building2, Receipt, Users, CalendarClock, TrendingUp, Printer, Edit2 } from 'lucide-react';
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

export default function ExpensesPage() {
  const [tab, setTab] = useState<'ledger' | 'staff' | 'bills' | 'pnl'>('ledger');
  const [items, setItems] = useState<ExpenseRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [summary, setSummary] = useState({ total_operating_expense: 0, total_fixed_asset: 0, grand_total: 0 });
  const [filterType, setFilterType] = useState<'all' | AccountingType>('all');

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

  // P&L state
  const [pnlFrom, setPnlFrom] = useState(new Date().toISOString().slice(0, 7) + '-01');
  const [pnlTo, setPnlTo] = useState(new Date().toISOString().slice(0, 10));
  const [pnl, setPnl] = useState({
    total_sales: 0,
    gross_profit: 0,
    operating_expenses: 0,
    net_profit: 0,
    fixed_assets: 0,
    owner_drawings: 0,
    owner_capital: 0,
  });

  // Transfer / Flexiload state
  const [transfers, setTransfers] = useState<{ id: number; date: string; from_account: string; to_account: string; amount: number; note: string }[]>([]);
  const [transferForm, setTransferForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    from_account_id: '1',
    to_account_id: '',
    amount: '',
    note: '',
  });

  const loadAll = async () => {
    const [expRes, catRes, accRes, staffRes, billRes, trRes] = await Promise.all([
      api<{ items: ExpenseRow[]; summary: typeof summary }>('/api/expenses'),
      api<{ items: Category[] }>('/api/expenses/categories'),
      api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
      api<{ staff: StaffMember[] }>('/api/expenses/staff'),
      api<{ items: RecurringBill[]; current_month: string }>('/api/expenses/bills'),
      api<{ items: typeof transfers }>('/api/expenses/transfers'),
    ]);
    setItems(expRes.items || []);
    setSummary(expRes.summary || { total_operating_expense: 0, total_fixed_asset: 0, grand_total: 0 });
    setCategories(catRes.items || []);
    setAccounts(accRes.accounts || []);
    setStaff(staffRes.staff || []);
    setBills(billRes.items || []);
    setCurrentMonth(billRes.current_month || new Date().toISOString().slice(0, 7));
    setTransfers(trRes.items || []);
  };

  const loadPnl = async () => {
    const res = await api<typeof pnl>(`/api/expenses/pnl?from=${pnlFrom}&to=${pnlTo}`);
    setPnl(res);
  };

  useEffect(() => {
    loadAll();
    loadPnl();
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
    loadPnl();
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
    loadPnl();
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

  const filtered = items.filter((r) => filterType === 'all' || r.accounting_type === filterType);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Expenses, Assets &amp; Accounting</h1>
          <p className="text-sm text-slate-500">Operating Expenses, Fixed Assets, Owner Capital/Drawings, Staff Salary, Recurring Bills &amp; P&amp;L</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ledger', label: 'Expenses & Assets', icon: Receipt },
            { id: 'staff', label: 'Staff & Salary', icon: Users },
            { id: 'bills', label: 'Recurring Bills', icon: CalendarClock },
            { id: 'pnl', label: 'Profit & Loss (P&L)', icon: TrendingUp },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id as typeof tab);
                  if (t.id === 'pnl') loadPnl();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium ${
                  tab === t.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'ledger' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600"><Receipt className="w-5 h-5" /></div>
              <div>
                <div className="text-xs text-slate-500">Operating Expenses</div>
                <div className="text-xl font-bold text-slate-900">৳ {summary.total_operating_expense.toFixed(2)}</div>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600"><Building2 className="w-5 h-5" /></div>
              <div>
                <div className="text-xs text-slate-500">Fixed Assets (Capital)</div>
                <div className="text-xl font-bold text-slate-900">৳ {summary.total_fixed_asset.toFixed(2)}</div>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700"><Wallet className="w-5 h-5" /></div>
              <div>
                <div className="text-xs text-slate-500">Total Cash Outflow</div>
                <div className="text-xl font-bold text-slate-900">৳ {summary.grand_total.toFixed(2)}</div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date *</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Category *</label>
              <div className="flex gap-1.5">
                <select
                  value={form.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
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
                  <optgroup label="Security &amp; Advance Rent (Assets)">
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
                  className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="0.00"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
              <select
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
                Save Record
              </button>
            </div>
            <div className="sm:col-span-6">
              <input
                type="text"
                placeholder="Note / Details (e.g. October shop rent, 1 office table, electrician bill)..."
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-800 text-sm">Transaction History ({filtered.length})</div>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'operating_expense', 'fixed_asset', 'owner_drawing', 'owner_capital'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilterType(t)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      filterType === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t === 'all' ? 'All' : t === 'operating_expense' ? 'Operating' : t === 'fixed_asset' ? 'Fixed Assets' : t === 'owner_drawing' ? 'Drawings' : 'Capital'}
                  </button>
                ))}
              </div>
            </div>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Accounting Type</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3 text-right">Amount (৳)</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-600">{r.date}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.category}</td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        r.accounting_type === 'fixed_asset'
                          ? 'bg-blue-100 text-blue-700'
                          : r.accounting_type === 'owner_capital'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.accounting_type === 'owner_drawing'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}>
                        {r.accounting_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{r.account_name || 'Cash'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900">৳ {Number(r.amount).toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">{r.note || '—'}</td>
                    <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                      <button type="button" onClick={() => setEditingExp({ ...r })} className="p-1.5 rounded text-blue-600 hover:bg-blue-50" title="Edit">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => printVoucher(r)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Print Voucher">
                        <Printer className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => handleDelete(r.id)} className="p-1.5 rounded text-rose-600 hover:bg-rose-50" title="Delete & Reverse">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
            className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Staff Name *</label>
              <input type="text" required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input type="text" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <input type="text" placeholder="Salesman / Helper" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Monthly Salary (৳)</label>
              <input type="number" value={staffForm.monthly_salary} onChange={(e) => setStaffForm({ ...staffForm, monthly_salary: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Add Staff</button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Monthly Salary</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium">{s.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.role || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.phone || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">৳ {Number(s.monthly_salary).toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setPayStaff({ id: s.id, name: s.name })}
                        className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium"
                      >
                        Pay Salary / Advance
                      </button>
                    </td>
                  </tr>
                ))}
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
            className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Bill Name *</label>
              <input type="text" required placeholder="e.g. Shop Rent" value={billForm.name} onChange={(e) => setBillForm({ ...billForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <input type="text" value={billForm.category} onChange={(e) => setBillForm({ ...billForm, category: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label>
              <input type="number" required value={billForm.amount} onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
              <select value={billForm.account_id} onChange={(e) => setBillForm({ ...billForm, account_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Add Monthly Bill</button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Bill</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-center">Status ({currentMonth})</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.map((b) => {
                  const isPaid = b.last_paid_month === currentMonth;
                  return (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5 font-medium">{b.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{b.category}</td>
                      <td className="px-4 py-2.5 text-slate-600">{b.account_name || 'Cash'}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">৳ {Number(b.amount).toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {isPaid ? 'Paid' : 'Unpaid'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/expenses/bills/${b.id}/pay`, { method: 'POST' });
                            loadAll();
                          }}
                          className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium"
                        >
                          Pay Now
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
              <input type="date" value={pnlFrom} onChange={(e) => setPnlFrom(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
              <input type="date" value={pnlTo} onChange={(e) => setPnlTo(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
            </div>
            <button type="button" onClick={loadPnl} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">
              Refresh P&amp;L
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Total Sales</div>
              <div className="text-xl font-bold text-slate-900 mt-1">৳ {pnl.total_sales.toFixed(2)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Gross Profit (from Sales)</div>
              <div className="text-xl font-bold text-emerald-600 mt-1">৳ {pnl.gross_profit.toFixed(2)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Operating Expenses</div>
              <div className="text-xl font-bold text-rose-600 mt-1">− ৳ {pnl.operating_expenses.toFixed(2)}</div>
            </div>
            <div className="bg-slate-900 rounded-xl p-4 text-white">
              <div className="text-xs text-slate-300">Net Business Profit</div>
              <div className="text-xl font-bold mt-1">৳ {pnl.net_profit.toFixed(2)}</div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div><span className="text-slate-500">Fixed Assets Purchased:</span> <b className="text-blue-600">৳ {pnl.fixed_assets.toFixed(2)}</b></div>
            <div><span className="text-slate-500">Owner Drawings (Personal):</span> <b className="text-amber-600">৳ {pnl.owner_drawings.toFixed(2)}</b></div>
            <div><span className="text-slate-500">Owner Capital Added:</span> <b className="text-emerald-600">৳ {pnl.owner_capital.toFixed(2)}</b></div>
          </div>
        </div>
      )}

      {editingExp && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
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
              loadPnl();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Edit Record #{editingExp.id}</h3>
              <button type="button" onClick={() => setEditingExp(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
              <input type="date" required value={editingExp.date} onChange={(e) => setEditingExp({ ...editingExp, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <select
                value={editingExp.category}
                onChange={(e) => {
                  const val = e.target.value;
                  const found = categories.find((c) => c.name === val);
                  const accType: AccountingType = val === 'Owner Drawing' ? 'owner_drawing' : val === 'Owner Capital' ? 'owner_capital' : found ? found.accounting_type : editingExp.accounting_type;
                  setEditingExp({ ...editingExp, category: val, accounting_type: accType });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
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
                <optgroup label="Security &amp; Advance Rent (Assets)">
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳)</label>
                <input type="number" step="0.01" required value={editingExp.amount} onChange={(e) => setEditingExp({ ...editingExp, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
                <select value={editingExp.account_id} onChange={(e) => setEditingExp({ ...editingExp, account_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Note</label>
              <input type="text" value={editingExp.note || ''} onChange={(e) => setEditingExp({ ...editingExp, note: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingExp(null)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {showNewCat && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddCategory} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Create Expense / Asset Category</h3>
              <button type="button" onClick={() => setShowNewCat(false)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category Name *</label>
              <input type="text" required placeholder="e.g. Shop Rent, Table Purchase, Decoration" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Accounting Type *</label>
              <select value={newCat.accounting_type} onChange={(e) => setNewCat({ ...newCat, accounting_type: e.target.value as AccountingType })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="operating_expense">Operating Expense (Rent, Tea, Electricity, Internet...)</option>
                <option value="fixed_asset">Fixed Asset / Capital (Table, Furniture, Decoration...)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewCat(false)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Save Category</button>
            </div>
          </form>
        </div>
      )}

      {payStaff && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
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
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Pay {payStaff.name}</h3>
              <button type="button" onClick={() => setPayStaff(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
              <select value={staffPayForm.payment_type} onChange={(e) => setStaffPayForm({ ...staffPayForm, payment_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="advance">Advance</option>
                <option value="salary">Monthly Salary</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label>
              <input type="number" required value={staffPayForm.amount} onChange={(e) => setStaffPayForm({ ...staffPayForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
              <select value={staffPayForm.account_id} onChange={(e) => setStaffPayForm({ ...staffPayForm, account_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Note</label>
              <input type="text" value={staffPayForm.note} onChange={(e) => setStaffPayForm({ ...staffPayForm, note: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayStaff(null)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Confirm Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
