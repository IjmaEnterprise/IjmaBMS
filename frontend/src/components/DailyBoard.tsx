import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Printer, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';

interface DailyBoardDay {
  date: string;
  sold_items: Array<{
    sale_id: number; memo_no: string; customer_name: string; product_name: string; variant_name: string;
    qty: number; unit: string; rate: number; discount: number; amount: number; payment_mode: string; profit: number;
  }>;
  purchased_items: Array<{
    purchase_id: number; memo_no: string; supplier_name: string; product_name: string; variant_name: string;
    qty: number; unit: string; rate: number; amount: number; paid_status: string;
  }>;
  expenses: Array<{ id: number; category: string; description: string; amount: number; account_name: string }>;
  other_outflows: Array<{ id: number; category: string; description: string; amount: number; account_name: string }>;
  summary: {
    net_sales: number; cogs: number; gross_profit: number; gross_margin_pct: number;
    net_purchases: number; operating_expenses: number; other_outflows: number; net_day_result: number;
  };
  control_checks: { sales_match: boolean; purchases_match: boolean; profit_match: boolean };
}

interface DailyBoardData {
  from: string;
  to: string;
  days: DailyBoardDay[];
  range_summary: {
    net_sales: number; cogs: number; gross_profit: number; net_purchases: number;
    operating_expenses: number; other_outflows: number; net_result: number;
  };
}

export default function DailyBoard() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<DailyBoardData | null>(null);
  const [err, setErr] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ [today]: true });
  const [loading, setLoading] = useState(false);

  const load = async (f = from, t = to, s = search) => {
    setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ from: f, to: t });
      if (s.trim()) qs.set('search', s.trim());
      const res = await api<DailyBoardData>(`/api/dashboard/daily-board?${qs.toString()}`);
      setData(res);
      if (res.days.length > 0) {
        setExpanded((prev) => ({ [res.days[0].date]: true, ...prev }));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load Daily Board');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const setQuickRange = (daysBack: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - daysBack);
    const f = start.toISOString().slice(0, 10);
    const t = daysBack === 1 ? f : end.toISOString().slice(0, 10);
    setFrom(f);
    setTo(t);
    load(f, t, search);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Daily Board: Sales vs Purchases</h2>
          <p className="text-xs text-slate-500">Product-level daily statement with COGS &amp; operating expenses</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {[
            { label: 'Today', days: 0 },
            { label: 'Yesterday', days: 1 },
            { label: '7 Days', days: 6 },
            { label: '15 Days', days: 14 },
          ].map((q) => (
            <button key={q.label} type="button" onClick={() => setQuickRange(q.days)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50">
              {q.label}
            </button>
          ))}
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Filters */}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <input
          type="text"
          placeholder="Search product, customer, supplier, memo..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs flex-1 min-w-[200px]"
        />
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
        <button type="button" onClick={() => load()} disabled={loading} className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">
          {loading ? 'Loading...' : 'Apply'}
        </button>
      </div>

      {/* Days */}
      <div className="space-y-3">
        {data?.days.map((d) => {
          const isOpen = !!expanded[d.date];
          return (
            <div key={d.date} className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setExpanded((p) => ({ ...p, [d.date]: !isOpen }))}
                className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-left"
              >
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  <span>{d.date}</span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <span>Sales: <b className="text-slate-900">৳ {d.summary.net_sales.toLocaleString()}</b></span>
                  <span>Purchases: <b className="text-slate-900">৳ {d.summary.net_purchases.toLocaleString()}</b></span>
                  <span>Expenses: <b className="text-rose-600">৳ {d.summary.operating_expenses.toLocaleString()}</b></span>
                  <span className={`font-bold ${d.summary.net_day_result >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    Net: ৳ {d.summary.net_day_result.toLocaleString()}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* LEFT: PRODUCTS SOLD */}
                    <div className="border rounded-lg overflow-hidden">
                      <div className="bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 border-b">Products Sold ({d.sold_items.length})</div>
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-[11px]">
                          <thead className="bg-slate-50 border-b text-slate-600">
                            <tr><th className="px-2 py-1 text-left">Memo</th><th className="px-2 py-1 text-left">Product</th><th className="px-2 py-1 text-right">Qty</th><th className="px-2 py-1 text-right">Amount</th><th className="px-2 py-1 text-right">Profit</th></tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {d.sold_items.map((it, idx) => (
                              <tr key={idx}>
                                <td className="px-2 py-1">{it.memo_no} {it.payment_mode === 'Due' && <span className="text-[10px] px-1 rounded bg-amber-100 text-amber-800">Due</span>}</td>
                                <td className="px-2 py-1 font-medium">{it.product_name} <span className="text-slate-400">{it.variant_name}</span></td>
                                <td className="px-2 py-1 text-right">{it.qty} {it.unit}</td>
                                <td className="px-2 py-1 text-right font-semibold">৳ {Number(it.amount).toFixed(2)}</td>
                                <td className="px-2 py-1 text-right text-emerald-600">৳ {Number(it.profit).toFixed(2)}</td>
                              </tr>
                            ))}
                            {d.sold_items.length === 0 && <tr><td colSpan={5} className="px-2 py-3 text-center text-slate-400">No sales</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* RIGHT: PRODUCTS PURCHASED + EXPENSES */}
                    <div className="space-y-3">
                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-900 border-b">Products Purchased ({d.purchased_items.length})</div>
                        <div className="overflow-x-auto max-h-52 overflow-y-auto">
                          <table className="w-full text-[11px]">
                            <thead className="bg-slate-50 border-b text-slate-600">
                              <tr><th className="px-2 py-1 text-left">Memo</th><th className="px-2 py-1 text-left">Product</th><th className="px-2 py-1 text-right">Qty</th><th className="px-2 py-1 text-right">Amount</th><th className="px-2 py-1 text-right">Status</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {d.purchased_items.map((it, idx) => (
                                <tr key={idx}>
                                  <td className="px-2 py-1">{it.memo_no}</td>
                                  <td className="px-2 py-1 font-medium">{it.product_name} <span className="text-slate-400">{it.variant_name}</span></td>
                                  <td className="px-2 py-1 text-right">{it.qty} {it.unit}</td>
                                  <td className="px-2 py-1 text-right font-semibold">৳ {Number(it.amount).toFixed(2)}</td>
                                  <td className="px-2 py-1 text-right">{it.paid_status}</td>
                                </tr>
                              ))}
                              {d.purchased_items.length === 0 && <tr><td colSpan={5} className="px-2 py-3 text-center text-slate-400">No purchases</td></tr>}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 border-b">Operating Expenses ({d.expenses.length})</div>
                        <div className="overflow-x-auto max-h-40 overflow-y-auto">
                          <table className="w-full text-[11px]">
                            <tbody className="divide-y divide-slate-100">
                              {d.expenses.map((ex) => (
                                <tr key={ex.id}>
                                  <td className="px-2 py-1 font-medium">{ex.category}</td>
                                  <td className="px-2 py-1 text-slate-500">{ex.description || ex.account_name}</td>
                                  <td className="px-2 py-1 text-right font-semibold text-rose-600">৳ {Number(ex.amount).toFixed(2)}</td>
                                </tr>
                              ))}
                              {d.expenses.length === 0 && <tr><td colSpan={3} className="px-2 py-2 text-center text-slate-400">No operating expenses</td></tr>}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Part 2: Accounting Summary & Control Check */}
                  <div className="bg-slate-50 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs border">
                    <div className="flex flex-wrap gap-4">
                      <span>Net Sales: <b>৳ {d.summary.net_sales.toLocaleString()}</b></span>
                      <span>COGS: <b>৳ {d.summary.cogs.toLocaleString()}</b></span>
                      <span>Gross Profit: <b className="text-emerald-700">৳ {d.summary.gross_profit.toLocaleString()} ({d.summary.gross_margin_pct}%)</b></span>
                      <span>Op. Exp: <b className="text-rose-600">৳ {d.summary.operating_expenses.toLocaleString()}</b></span>
                      <span className={`font-bold ${d.summary.net_day_result >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        Net Day Result: ৳ {d.summary.net_day_result.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 font-semibold text-emerald-700">
                      {d.control_checks.profit_match ? <><CheckCircle2 className="w-3.5 h-3.5" /> Balanced</> : <><AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Check</>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {data && data.days.length === 0 && (
          <div className="text-center py-6 text-xs text-slate-400">No transactions in this date range.</div>
        )}
      </div>

      {/* Range Summary */}
      {data && (
        <div className="bg-slate-900 text-white rounded-xl p-4 grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
          <div><div className="text-slate-400">Range Net Sales</div><div className="font-bold text-sm">৳ {data.range_summary.net_sales.toLocaleString()}</div></div>
          <div><div className="text-slate-400">COGS</div><div className="font-bold text-sm">৳ {data.range_summary.cogs.toLocaleString()}</div></div>
          <div><div className="text-slate-400">Gross Profit</div><div className="font-bold text-sm text-emerald-400">৳ {data.range_summary.gross_profit.toLocaleString()}</div></div>
          <div><div className="text-slate-400">Net Purchases</div><div className="font-bold text-sm">৳ {data.range_summary.net_purchases.toLocaleString()}</div></div>
          <div><div className="text-slate-400">Operating Exp</div><div className="font-bold text-sm text-rose-300">৳ {data.range_summary.operating_expenses.toLocaleString()}</div></div>
          <div><div className="text-slate-400">Net Result</div><div className="font-bold text-sm text-emerald-300">৳ {data.range_summary.net_result.toLocaleString()}</div></div>
        </div>
      )}
    </div>
  );
}
