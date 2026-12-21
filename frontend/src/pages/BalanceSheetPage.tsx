import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, Trash2, Printer, Edit2, Truck, ArrowRight, Calculator } from 'lucide-react';
import { api } from '../api';

interface CashBreakdown {
  capital_in: number;
  sales_cash_in: number;
  customer_due_in: number;
  purchase_return_in: number;
  mobile_cash_in: number;
  card_cash_in: number;
  purchases_paid_out: number;
  supplier_due_out: number;
  operating_expenses_out: number;
  fixed_assets_out: number;
  security_deposit_out: number;
  owner_drawings_out: number;
  sale_return_out: number;
  mobile_cash_out: number;
  card_cash_out: number;
  reconciliation_adj: number;
  total_in: number;
  total_out: number;
  net_cash: number;
}

interface CashSummary {
  date: string;
  opening_cash: number;
  closing_cash: number;
  day_net_cash: number;
  opening_mfs: number;
  closing_mfs: number;
  opening_total_liquid: number;
  closing_total_liquid: number;
  accounts: Array<{
    id: number;
    name: string;
    type: string;
    opening_balance: number;
    day_change: number;
    closing_balance: number;
  }>;
  opening_breakdown: CashBreakdown;
  closing_breakdown: CashBreakdown;
}

interface SupplierPayRow {
  id: number;
  name: string;
  shop: string;
  phone: string;
  memo_count: number;
  opening_due: number;
  total_purchased: number;
  memo_paid: number;
  due_paid: number;
  total_paid: number;
  remaining_due: number;
}

interface CapitalRow {
  id: number;
  date: string;
  source: string;
  amount: number;
  account_id?: number;
  account_name: string | null;
  note: string;
}

interface BalanceSheet {
  assets: {
    cash_and_mfs: number;
    cash_and_bank?: number;
    mfs_wallets?: number;
    stock_value: number;
    customer_due: number;
    fixed_assets: number;
    security_deposits: number;
    total_assets: number;
  };
  liabilities_equity: {
    supplier_due: number;
    total_capital: number;
    net_profit: number;
    owner_drawings: number;
    total_liabilities_equity: number;
  };
  fund_utilization: {
    purchases_paid: number;
    fixed_assets: number;
    security_deposits: number;
    operating_expenses: number;
  };
  supplier_summary?: {
    opening_due: number;
    total_purchased: number;
    total_paid: number;
    remaining_due: number;
    paid_pct: number;
    suppliers: SupplierPayRow[];
  };
}

export default function BalanceSheetPage() {
  const [capItems, setCapItems] = useState<CapitalRow[]>([]);
  const [capTotal, setCapTotal] = useState(0);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [bs, setBs] = useState<BalanceSheet | null>(null);
  const [editingCap, setEditingCap] = useState<CapitalRow | null>(null);
  const [supFilter, setSupFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [supSearch, setSupSearch] = useState('');
  const [cashDate, setCashDate] = useState(new Date().toISOString().slice(0, 10));
  const [cashSummary, setCashSummary] = useState<CashSummary | null>(null);
  const [cashViewMode, setCashViewMode] = useState<'opening' | 'closing'>('closing');

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    source: '',
    amount: '',
    account_id: '1',
    note: '',
  });

  const loadCashSummary = async (d = cashDate) => {
    const res = await api<CashSummary>(`/api/accounting/cash-summary?date=${d}`);
    setCashSummary(res);
  };

  const loadAll = async () => {
    const [capRes, bsRes, accRes] = await Promise.all([
      api<{ items: CapitalRow[]; total: number }>('/api/expenses/capital'),
      api<BalanceSheet>('/api/expenses/balance-sheet'),
      api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
    ]);
    setCapItems(capRes.items || []);
    setCapTotal(capRes.total || 0);
    setBs(bsRes);
    setAccounts(accRes.accounts || []);
    loadCashSummary(cashDate);
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    loadCashSummary(cashDate);
  }, [cashDate]);

  const setCashDateDaysAgo = (daysAgo: number) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - daysAgo);
    setCashDate(dt.toISOString().slice(0, 10));
  };

  const handleAddCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.source.trim() || Number(form.amount) <= 0) return;
    await api('/api/expenses/capital', {
      method: 'POST',
      body: JSON.stringify({
        date: form.date,
        source: form.source.trim(),
        amount: Number(form.amount),
        account_id: Number(form.account_id),
        note: form.note.trim(),
      }),
    });
    setForm({ ...form, source: '', amount: '', note: '' });
    loadAll();
  };

  const nafisaReceived = capItems
    .filter((c) => c.source.toLowerCase().includes('nafisa') || c.source.toLowerCase().includes('nafiza'))
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const nafisaTarget = 672000;
  const nafisaRemaining = Math.max(0, nafisaTarget - nafisaReceived);
  const nafisaPct = Math.min(100, Math.round((nafisaReceived / nafisaTarget) * 100));

  const remainingFromCapital = bs
    ? capTotal -
      bs.fund_utilization.purchases_paid -
      bs.fund_utilization.fixed_assets -
      bs.fund_utilization.security_deposits -
      bs.fund_utilization.operating_expenses
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Capital &amp; Balance Sheet</h1>
          <p className="text-sm text-slate-500">Track capital sources (Ijma Foundation, Nafisa Enterprise, etc.), fund utilization &amp; complete Balance Sheet</p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium print:hidden">
          <Printer className="w-4 h-4" /> Print Balance Sheet
        </button>
      </div>

      {/* Nafisa Enterprise Receivable Progress Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-800 uppercase">Nafisa Enterprise (Cement) — Investment Receivable</h2>
            <p className="text-xs text-slate-500">Total Investment: ৳ 672,000</p>
          </div>
          <div className="flex gap-4 text-sm">
            <div><span className="text-slate-500 text-xs block">Received</span><b className="text-emerald-600">৳ {nafisaReceived.toLocaleString()}</b></div>
            <div><span className="text-slate-500 text-xs block">Remaining</span><b className="text-rose-600">৳ {nafisaRemaining.toLocaleString()}</b></div>
          </div>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div style={{ width: `${nafisaPct}%` }} className="h-full bg-emerald-600 rounded-full transition-all" />
        </div>
      </div>

      {/* Add Capital Form */}
      <form onSubmit={handleAddCapital} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end print:hidden">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Capital Source / From *</label>
          <select
            required
            value={['Nafisa Enterprise (Cement)', 'Ijma Foundation', 'Ijma Foundation Member Deposit', 'Owner Personal'].includes(form.source) ? form.source : form.source ? '__custom__' : ''}
            onChange={(e) => {
              const v = e.target.value;
              setForm({ ...form, source: v === '__custom__' ? ' ' : v });
            }}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">Select capital source...</option>
            <option value="Nafisa Enterprise (Cement)">Nafisa Enterprise (Cement)</option>
            <option value="Ijma Foundation">Ijma Foundation</option>
            <option value="Ijma Foundation Member Deposit">Ijma Foundation Member Deposit</option>
            <option value="Owner Personal">Owner Personal</option>
            <option value="__custom__">Other (Type Custom)...</option>
          </select>
          {form.source !== '' && !['Nafisa Enterprise (Cement)', 'Ijma Foundation', 'Ijma Foundation Member Deposit', 'Owner Personal'].includes(form.source) && (
            <input
              type="text"
              required
              placeholder="Enter custom source name..."
              value={form.source.trimStart()}
              onChange={(e) => setForm({ ...form, source: e.target.value || ' ' })}
              className="w-full mt-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
          )}
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label>
          <input type="number" step="0.01" required placeholder="100000" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
          <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium">
          + Add Capital
        </button>
        <div className="sm:col-span-6">
          <input type="text" placeholder="Note (optional)..." value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
        </div>
      </form>

      {/* Complete Balance Sheet (Notebook T-Account Table View) */}
      {bs && (
        <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-center">
            Balance Sheet
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                  <th className="px-4 py-2.5 text-left border-r border-slate-300 w-1/3">Assets (What Business Owns)</th>
                  <th className="px-4 py-2.5 text-right border-r border-slate-300 w-1/6">Amount (৳)</th>
                  <th className="px-4 py-2.5 text-left border-r border-slate-300 w-1/3">Liabilities &amp; Equity (Sources)</th>
                  <th className="px-4 py-2.5 text-right w-1/6">Amount (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">
                    Cash &amp; MFS Balances
                    {bs.assets.cash_and_bank !== undefined && (
                      <div className="text-[11px] text-slate-400">
                        Cash/Bank: ৳ {bs.assets.cash_and_bank.toLocaleString()} · MFS/SIM: ৳ {(bs.assets.mfs_wallets || 0).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td className={`px-4 py-2.5 border-r border-slate-300 text-right font-semibold ${bs.assets.cash_and_mfs < 0 ? 'text-rose-600' : ''}`}>৳ {bs.assets.cash_and_mfs.toLocaleString()}</td>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Supplier Due (Payable)</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-rose-600">৳ {bs.liabilities_equity.supplier_due.toLocaleString()}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Inventory Stock Value</td>
                  <td className="px-4 py-2.5 border-r border-slate-300 text-right font-semibold">৳ {bs.assets.stock_value.toLocaleString()}</td>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Total Capital Received</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-blue-600">৳ {bs.liabilities_equity.total_capital.toLocaleString()}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Customer Due (Receivable)</td>
                  <td className="px-4 py-2.5 border-r border-slate-300 text-right font-semibold">৳ {bs.assets.customer_due.toLocaleString()}</td>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Retained Net Profit</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">৳ {bs.liabilities_equity.net_profit.toLocaleString()}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Fixed Assets (Decoration, Table, Chair, Lighting)</td>
                  <td className="px-4 py-2.5 border-r border-slate-300 text-right font-semibold">৳ {bs.assets.fixed_assets.toLocaleString()}</td>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Less: Owner Drawings</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-amber-600">− ৳ {bs.liabilities_equity.owner_drawings.toLocaleString()}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-700">Shop Security Deposit &amp; Advance Rent</td>
                  <td className="px-4 py-2.5 border-r border-slate-300 text-right font-semibold">৳ {bs.assets.security_deposits.toLocaleString()}</td>
                  <td className="px-4 py-2.5 border-r border-slate-200 text-slate-400">—</td>
                  <td className="px-4 py-2.5 text-right text-slate-400">—</td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td className="px-4 py-3 border-r border-slate-200">Total Assets</td>
                  <td className="px-4 py-3 border-r border-slate-300 text-right text-emerald-700">৳ {bs.assets.total_assets.toLocaleString()}</td>
                  <td className="px-4 py-3 border-r border-slate-200">Total Liabilities &amp; Equity</td>
                  <td className="px-4 py-3 text-right text-slate-900">৳ {bs.liabilities_equity.total_liabilities_equity.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Cash in Hand Formula & Historical Date Checker */}
      {cashSummary && (() => {
        const bd = cashViewMode === 'opening' ? cashSummary.opening_breakdown : cashSummary.closing_breakdown;
        const headingLabel = cashViewMode === 'opening' ? `Opening Cash on ${cashSummary.date} (Before ${cashSummary.date})` : `Closing Cash on ${cashSummary.date} (Up to ${cashSummary.date})`;
        return (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-600" />
                  Cash in Hand Calculator (Forward Ledger by Date)
                </h2>
                <p className="text-xs text-slate-500">
                  Check exact Opening &amp; Closing Cash on any date — calculated forward from Capital &amp; Fund Sources
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                <button type="button" onClick={() => setCashDateDaysAgo(0)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50">Today</button>
                <button type="button" onClick={() => setCashDateDaysAgo(1)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50">Yesterday</button>
                <button type="button" onClick={() => setCashDateDaysAgo(10)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50">10 Days Ago</button>
                <button type="button" onClick={() => setCashDate(new Date().toISOString().slice(0, 8) + '01')} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50">1st of Month</button>
                <input
                  type="date"
                  value={cashDate}
                  onChange={(e) => setCashDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-3.5">
                <div className="text-xs text-blue-700">Opening Cash ({cashSummary.date})</div>
                <div className={`text-lg font-bold mt-0.5 tabular-nums ${cashSummary.opening_cash < 0 ? 'text-rose-700' : 'text-blue-900'}`}>
                  ৳ {cashSummary.opening_cash.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-blue-600 mt-0.5">All cash flows strictly before {cashSummary.date}</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <div className="text-xs text-slate-600">Net Change on {cashSummary.date}</div>
                <div className={`text-lg font-bold mt-0.5 tabular-nums ${cashSummary.day_net_cash >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {cashSummary.day_net_cash >= 0 ? '+' : '−'}৳ {Math.abs(cashSummary.day_net_cash).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Receipts minus payments on this day</div>
              </div>
              <div className="rounded-lg bg-slate-900 text-white p-3.5">
                <div className="text-xs text-slate-300">Closing Cash ({cashSummary.date})</div>
                <div className={`text-lg font-bold mt-0.5 tabular-nums ${cashSummary.closing_cash < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                  ৳ {cashSummary.closing_cash.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">Opening + Day Change</div>
              </div>
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3.5">
                <div className="text-xs text-emerald-700">MFS / SIM Wallets ({cashSummary.date})</div>
                <div className="text-lg font-bold text-emerald-900 mt-0.5 tabular-nums">
                  ৳ {cashSummary.closing_mfs.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-emerald-600 mt-0.5">Total Liquid: ৳ {cashSummary.closing_total_liquid.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="text-xs font-semibold text-slate-700">{headingLabel} — Formula Proof</div>
              <div className="flex gap-1 print:hidden">
                <button
                  type="button"
                  onClick={() => setCashViewMode('opening')}
                  className={`px-2.5 py-1 rounded text-xs font-medium border ${cashViewMode === 'opening' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                >
                  Opening Formula
                </button>
                <button
                  type="button"
                  onClick={() => setCashViewMode('closing')}
                  className={`px-2.5 py-1 rounded text-xs font-medium border ${cashViewMode === 'closing' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                >
                  Closing Formula
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-1.5">
                <div className="font-bold text-emerald-900 uppercase border-b border-emerald-200 pb-1 flex justify-between">
                  <span>Cash In (+)</span>
                  <span className="tabular-nums">+৳ {bd.total_in.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between"><span>Capital &amp; Fund Sources</span><b className="tabular-nums">৳ {bd.capital_in.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Sales Cash Received</span><b className="tabular-nums">৳ {bd.sales_cash_in.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Customer Due Received</span><b className="tabular-nums">৳ {bd.customer_due_in.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Purchase Return (Cash Refund)</span><b className="tabular-nums">৳ {bd.purchase_return_in.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Mobile Recharge / Bill Pay / Card Cash In</span><b className="tabular-nums">৳ {(bd.mobile_cash_in + bd.card_cash_in).toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
              </div>

              <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3.5 space-y-1.5">
                <div className="font-bold text-rose-900 uppercase border-b border-rose-200 pb-1 flex justify-between">
                  <span>Cash Out (−)</span>
                  <span className="tabular-nums">−৳ {bd.total_out.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between"><span>Product Purchases Paid</span><b className="tabular-nums">৳ {bd.purchases_paid_out.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Supplier Due Paid</span><b className="tabular-nums">৳ {bd.supplier_due_out.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Operating Expenses (Costing)</span><b className="tabular-nums">৳ {bd.operating_expenses_out.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Fixed Assets + Security Deposit</span><b className="tabular-nums">৳ {(bd.fixed_assets_out + bd.security_deposit_out).toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Owner Drawings + Sale Return Refunds</span><b className="tabular-nums">৳ {(bd.owner_drawings_out + bd.sale_return_out).toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
                <div className="flex justify-between"><span>Mobile SIM/bKash Loads &amp; Cash-Out</span><b className="tabular-nums">৳ {(bd.mobile_cash_out + bd.card_cash_out).toLocaleString(undefined, { minimumFractionDigits: 2 })}</b></div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fund Utilization Summary */}
      {bs && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 print:hidden">
          <h2 className="text-sm font-bold text-slate-800 uppercase">Where Your Cash Went (Fund Utilization)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
            <div className="bg-slate-50 rounded-lg p-3">
              <span className="text-xs text-slate-500 block">Product Purchases Paid</span>
              <b>৳ {bs.fund_utilization.purchases_paid.toLocaleString()}</b>
              {bs.supplier_summary && (
                <span className="text-[11px] text-rose-600 block mt-0.5">
                  Due: ৳ {bs.supplier_summary.remaining_due.toLocaleString()}
                </span>
              )}
            </div>
            <div className="bg-slate-50 rounded-lg p-3"><span className="text-xs text-slate-500 block">Fixed Assets (Decor, Table...)</span><b>৳ {bs.fund_utilization.fixed_assets.toLocaleString()}</b></div>
            <div className="bg-slate-50 rounded-lg p-3"><span className="text-xs text-slate-500 block">Security &amp; Advance Rent</span><b>৳ {bs.fund_utilization.security_deposits.toLocaleString()}</b></div>
            <div className="bg-slate-50 rounded-lg p-3"><span className="text-xs text-slate-500 block">Operating Expenses (Rent, Bills)</span><b>৳ {bs.fund_utilization.operating_expenses.toLocaleString()}</b></div>
            <div className="bg-slate-900 text-white rounded-lg p-3"><span className="text-xs text-slate-300 block">Remaining Cash from Capital</span><b>৳ {remainingFromCapital.toLocaleString()}</b></div>
          </div>
        </div>
      )}

      {/* Supplier Product Payments & Remaining Due */}
      {bs?.supplier_summary && (() => {
        const ss = bs.supplier_summary;
        const filteredSups = ss.suppliers.filter((s) => {
          if (supFilter === 'due' && s.remaining_due <= 0) return false;
          if (supFilter === 'paid' && s.remaining_due > 0) return false;
          if (supSearch.trim()) {
            const q = supSearch.toLowerCase();
            return s.name.toLowerCase().includes(q) || s.shop.toLowerCase().includes(q);
          }
          return true;
        });
        const dueCount = ss.suppliers.filter((s) => s.remaining_due > 0).length;
        return (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 uppercase flex items-center gap-2">
                    <Truck className="w-4 h-4 text-blue-600" />
                    Supplier Product Payments &amp; Remaining Due
                  </h2>
                  <p className="text-xs text-slate-500">
                    Total product purchases billed, amount paid to suppliers (memo + due payments), and remaining due
                  </p>
                </div>
                <Link
                  to="/customers"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium print:hidden"
                >
                  Pay Supplier Due <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                  <div className="text-xs text-slate-500">Total Product Purchased</div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">৳ {ss.total_purchased.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                  {ss.opening_due > 0 && (
                    <div className="text-[11px] text-slate-500 mt-0.5">+ Opening Due: ৳ {ss.opening_due.toLocaleString()}</div>
                  )}
                </div>
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3.5">
                  <div className="text-xs text-emerald-700">Paid to Suppliers ({ss.paid_pct}%)</div>
                  <div className="text-lg font-bold text-emerald-700 mt-0.5">৳ {ss.total_paid.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                  <div className="text-[11px] text-emerald-600 mt-0.5">Cash paid on purchase memos &amp; due settlements</div>
                </div>
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-3.5">
                  <div className="text-xs text-rose-700">Remaining Due to Suppliers ({dueCount})</div>
                  <div className="text-lg font-bold text-rose-700 mt-0.5">৳ {ss.remaining_due.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                  <div className="text-[11px] text-rose-600 mt-0.5">Payable balance across all suppliers</div>
                </div>
              </div>

              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div style={{ width: `${ss.paid_pct}%` }} className="h-full bg-emerald-600 rounded-full transition-all" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: 'all', label: `All (${ss.suppliers.length})` },
                      { key: 'due', label: `Due Remaining (${dueCount})` },
                      { key: 'paid', label: `Fully Paid (${ss.suppliers.length - dueCount})` },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => setSupFilter(btn.key)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                        supFilter === btn.key
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Search supplier..."
                  value={supSearch}
                  onChange={(e) => setSupSearch(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs w-56"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5 text-center">Memos</th>
                    <th className="px-4 py-2.5 text-right">Product Purchased (৳)</th>
                    <th className="px-4 py-2.5 text-right">Paid to Supplier (৳)</th>
                    <th className="px-4 py-2.5 text-right">Remaining Due (৳)</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSups.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{s.name}</div>
                        {s.shop && s.shop !== s.name && <div className="text-[11px] text-slate-500">{s.shop}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-center text-xs text-slate-600">{s.memo_count}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        ৳ {s.total_purchased.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        {s.opening_due > 0 && (
                          <div className="text-[10px] text-slate-400">+৳{s.opening_due.toLocaleString()} open</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                        ৳ {s.total_paid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        {s.due_paid > 0 && (
                          <div className="text-[10px] text-emerald-600">incl. ৳{s.due_paid.toLocaleString()} due paid</div>
                        )}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-bold tabular-nums ${s.remaining_due > 0 ? 'text-rose-600' : s.remaining_due < 0 ? 'text-blue-600' : 'text-emerald-600'}`}>
                        {s.remaining_due < 0
                          ? `Adv ৳ ${Math.abs(s.remaining_due).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                          : `৳ ${s.remaining_due.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            s.remaining_due <= 0
                              ? 'bg-emerald-100 text-emerald-700'
                              : s.total_paid > 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {s.remaining_due < 0 ? 'Advance' : s.remaining_due === 0 ? 'Paid' : s.total_paid > 0 ? 'Partial' : 'Unpaid'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredSups.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">No matching suppliers.</td></tr>
                  )}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <tr>
                    <td className="px-4 py-2.5">Total ({filteredSups.length})</td>
                    <td className="px-4 py-2.5 text-center">{filteredSups.reduce((a, x) => a + x.memo_count, 0)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      ৳ {filteredSups.reduce((a, x) => a + x.total_purchased, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 tabular-nums">
                      ৳ {filteredSups.reduce((a, x) => a + x.total_paid, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-rose-700 tabular-nums">
                      ৳ {filteredSups.reduce((a, x) => a + x.remaining_due, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Capital Sources List */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto print:hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="font-semibold text-slate-800 text-sm flex items-center gap-2">
            <Landmark className="w-4 h-4 text-emerald-600" /> Capital &amp; Fund Sources ({capItems.length})
          </div>
          <div className="text-sm font-bold text-emerald-700">Total: ৳ {capTotal.toLocaleString()}</div>
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Source / From</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3 text-right">Amount (৳)</th>
              <th className="px-4 py-3">Note</th>
              <th className="px-4 py-3 text-right print:hidden">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {capItems.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 text-slate-600">{c.date}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{c.source}</td>
                <td className="px-4 py-2.5 text-slate-600">{c.account_name || 'Cash'}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">+৳ {Number(c.amount).toLocaleString()}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{c.note || '—'}</td>
                <td className="px-4 py-2.5 text-right print:hidden space-x-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setEditingCap({ ...c })}
                    className="p-1.5 rounded text-blue-600 hover:bg-blue-50"
                    title="Edit"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm('Delete this capital entry and reverse account balance?')) return;
                      await api(`/api/expenses/capital/${c.id}`, { method: 'DELETE' });
                      loadAll();
                    }}
                    className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
            {capItems.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No capital entries yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editingCap && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api(`/api/expenses/capital/${editingCap.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                  date: editingCap.date,
                  source: editingCap.source,
                  amount: Number(editingCap.amount),
                  account_id: Number(editingCap.account_id || 1),
                  note: editingCap.note || '',
                }),
              });
              setEditingCap(null);
              loadAll();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Edit Capital Entry #{editingCap.id}</h3>
              <button type="button" onClick={() => setEditingCap(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
              <input type="date" required value={editingCap.date} onChange={(e) => setEditingCap({ ...editingCap, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source / From *</label>
              <input type="text" required value={editingCap.source} onChange={(e) => setEditingCap({ ...editingCap, source: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳)</label>
                <input type="number" step="0.01" required value={editingCap.amount} onChange={(e) => setEditingCap({ ...editingCap, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
                <select value={editingCap.account_id || 1} onChange={(e) => setEditingCap({ ...editingCap, account_id: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Note</label>
              <input type="text" value={editingCap.note || ''} onChange={(e) => setEditingCap({ ...editingCap, note: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingCap(null)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Save Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
