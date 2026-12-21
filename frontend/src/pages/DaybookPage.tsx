import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Printer, Download, ExternalLink } from 'lucide-react';
import { api } from '../api';

interface DayRow {
  date: string;
  sales_total: number;
  sales_cash: number;
  purchases_total: number;
  purchases_paid: number;
  customer_due_recv: number;
  supplier_due_paid: number;
  operating_cost: number;
  fixed_assets: number;
  owner_drawing: number;
  owner_capital: number;
  mfs_in: number;
  mfs_out: number;
  mfs_profit: number;
}

interface DaybookData {
  from: string;
  to: string;
  accounts: { id: number; name: string; type: string; opening_balance: number }[];
  opening_balance: number;
  closing_balance: number;
  total_cash_in: number;
  total_cash_out: number;
  net_cash_flow: number;
  totals: DayRow;
  days: DayRow[];
  entries?: { id: number | string; date: string; type: string; ref_no: string; details: string; total: number; cash_flow: number; route: string }[];
}

export default function DaybookPage() {
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [data, setData] = useState<DaybookData | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [viewTab, setViewTab] = useState<'entries' | 'daily'>('entries');

  const load = async (f = from, t = to) => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<DaybookData>(`/api/dashboard/daybook?from=${f}&to=${t}`);
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load Day-Book');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const setPreset = (preset: 'today' | 'week' | 'month') => {
    const now = new Date();
    let f = today;
    if (preset === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      f = d.toISOString().slice(0, 10);
    } else if (preset === 'month') {
      f = today.slice(0, 7) + '-01';
    }
    setFrom(f);
    setTo(today);
    load(f, today);
  };

  const exportCsv = () => {
    if (!data) return;
    const header = 'Date,Sales Total,Sales Cash,Purchases Total,Purchases Paid,Customer Due Recv,Supplier Due Paid,Operating Cost,MFS Profit\n';
    const rows = data.days
      .map((d) =>
        [d.date, d.sales_total, d.sales_cash, d.purchases_total, d.purchases_paid, d.customer_due_recv, d.supplier_due_paid, d.operating_cost, d.mfs_profit].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daybook_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Day-Book &amp; Cash Register</h1>
          <p className="text-sm text-slate-500">Full daily, weekly, monthly &amp; custom-range accounting summary</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button type="button" onClick={() => setPreset('today')} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium hover:bg-slate-50">Today</button>
          <button type="button" onClick={() => setPreset('week')} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium hover:bg-slate-50">Last 7 Days</button>
          <button type="button" onClick={() => setPreset('month')} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium hover:bg-slate-50">This Month</button>
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium hover:bg-slate-50">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Date Range */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3 print:hidden">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
        </div>
        <button type="button" onClick={() => load()} disabled={loading} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium disabled:opacity-50">
          <Calendar className="w-4 h-4" /> {loading ? 'Loading...' : 'Apply Range'}
        </button>
      </div>

      {err && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
          {err}
        </div>
      )}

      {data && (
        <>
          {/* Opening / In / Out / Closing */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Opening Balance (Cash + MFS)</div>
              <div className="text-xl font-bold text-slate-900 mt-1">৳ {data.opening_balance.toFixed(2)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">+ Total Cash In</div>
              <div className="text-xl font-bold text-emerald-600 mt-1">+৳ {data.total_cash_in.toFixed(2)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">− Total Cash Out</div>
              <div className="text-xl font-bold text-rose-600 mt-1">−৳ {data.total_cash_out.toFixed(2)}</div>
            </div>
            <div className="bg-slate-900 rounded-xl p-4 text-white">
              <div className="text-xs text-slate-300">Closing Balance (Cash + MFS)</div>
              <div className="text-xl font-bold mt-1">৳ {data.closing_balance.toFixed(2)}</div>
            </div>
          </div>

          {/* All Accounts / MFS Balances */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs font-semibold text-slate-600 uppercase mb-3">Current Cash &amp; MFS Wallet Balances</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {data.accounts.map((a) => {
                const opKey = a.name.split(' ')[0].toUpperCase();
                const opCard = (data as unknown as { cards_by_operator?: Record<string, { qty: number; face_value: number; cost_value: number }> }).cards_by_operator?.[opKey];
                return (
                  <div key={a.id} className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <div className="text-xs text-slate-500">{a.name}</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">৳ {Number(a.opening_balance || 0).toFixed(2)}</div>
                    {opCard && opCard.qty > 0 && (
                      <div className="text-[11px] text-blue-700 mt-1">
                        Card: ৳ {opCard.face_value.toFixed(0)} <span className="text-slate-500">(Cost: ৳ {opCard.cost_value.toFixed(0)})</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Period Totals Breakdown */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div><span className="text-slate-500 block text-xs">Total Sales</span><b>৳ {data.totals.sales_total.toFixed(2)}</b> <span className="text-xs text-emerald-600">(Cash: ৳{data.totals.sales_cash.toFixed(0)})</span></div>
            <div><span className="text-slate-500 block text-xs">Total Purchases</span><b>৳ {data.totals.purchases_total.toFixed(2)}</b> <span className="text-xs text-rose-600">(Paid: ৳{data.totals.purchases_paid.toFixed(0)})</span></div>
            <div><span className="text-slate-500 block text-xs">Customer Due Received</span><b className="text-emerald-600">৳ {data.totals.customer_due_recv.toFixed(2)}</b></div>
            <div><span className="text-slate-500 block text-xs">Supplier Due Paid</span><b className="text-rose-600">৳ {data.totals.supplier_due_paid.toFixed(2)}</b></div>
            <div><span className="text-slate-500 block text-xs">Operating Cost</span><b className="text-rose-600">৳ {data.totals.operating_cost.toFixed(2)}</b></div>
            <div><span className="text-slate-500 block text-xs">Fixed Assets</span><b className="text-blue-600">৳ {data.totals.fixed_assets.toFixed(2)}</b></div>
            <div><span className="text-slate-500 block text-xs">MFS / Flexiload Profit</span><b className="text-emerald-600">৳ {data.totals.mfs_profit.toFixed(2)}</b></div>
            <div><span className="text-slate-500 block text-xs">Owner Drawings</span><b className="text-amber-600">৳ {data.totals.owner_drawing.toFixed(2)}</b></div>
          </div>

          {/* View Switcher */}
          <div className="flex gap-2 print:hidden">
            <button
              type="button"
              onClick={() => setViewTab('entries')}
              className={`px-4 py-2 rounded-lg text-xs font-medium ${viewTab === 'entries' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              All Transactions ({data.entries?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('daily')}
              className={`px-4 py-2 rounded-lg text-xs font-medium ${viewTab === 'daily' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Daily Summary ({data.days.length})
            </button>
          </div>

          {viewTab === 'entries' ? (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Ref / Memo #</th>
                    <th className="px-4 py-3">Party / Details</th>
                    <th className="px-4 py-3 text-right">Bill Total (৳)</th>
                    <th className="px-4 py-3 text-right">Cash In / Out (৳)</th>
                    <th className="px-4 py-3 text-right print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.entries || []).map((e, i) => (
                    <tr key={`${e.type}-${e.id}-${i}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{e.date}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          e.cash_flow >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}>
                          {e.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{e.ref_no || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 text-xs max-w-[220px] truncate">{e.details || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-medium">৳ {Number(e.total).toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${e.cash_flow >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {e.cash_flow >= 0 ? `+৳ ${Number(e.cash_flow).toFixed(2)}` : `-৳ ${Math.abs(Number(e.cash_flow)).toFixed(2)}`}
                      </td>
                      <td className="px-4 py-2.5 text-right print:hidden">
                        <button
                          type="button"
                          onClick={() => navigate(e.route)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> View / Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(!data.entries || data.entries.length === 0) && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No transactions in this date range.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Sales (৳)</th>
                  <th className="px-4 py-3 text-right">Purchases (৳)</th>
                  <th className="px-4 py-3 text-right">Cust Due Recv</th>
                  <th className="px-4 py-3 text-right">Sup Paid</th>
                  <th className="px-4 py-3 text-right">Op. Cost</th>
                  <th className="px-4 py-3 text-right">MFS Load / Sale</th>
                  <th className="px-4 py-3 text-right">MFS Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.days.map((d) => (
                  <tr key={d.date} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{d.date}</td>
                    <td className="px-4 py-2.5 text-right">৳ {d.sales_total.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right">৳ {d.purchases_total.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-600">৳ {d.customer_due_recv.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-rose-600">৳ {d.supplier_due_paid.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-rose-600">৳ {d.operating_cost.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-xs">
                      <span className="text-blue-600">Load ৳{d.mfs_out.toFixed(0)}</span> / <span className="text-emerald-600">Sale ৳{d.mfs_in.toFixed(0)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-600">৳ {d.mfs_profit.toFixed(2)}</td>
                  </tr>
                ))}
                {data.days.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      No transactions recorded in this date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          )}
        </>
      )}
    </div>
  );
}
