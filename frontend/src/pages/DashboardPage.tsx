import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, ShoppingCart, Users, FileText, AlertTriangle, Plus, Smartphone, BookOpen, BarChart3, Landmark } from 'lucide-react';
import { api } from '../api';

interface DashboardStats {
  total_items: number;
  total_stock_value: number;
  low_stock_count: number;
  customer_due: number;
  supplier_due: number;
  current_cash: number;
}

interface DaybookSummary {
  accounts: { id: number; name: string; type: string; opening_balance: number }[];
  cards_by_operator?: Record<string, { qty: number; face_value: number; cost_value: number }>;
  days: { date: string; sales_total: number; purchases_total: number }[];
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [daybook, setDaybook] = useState<DaybookSummary | null>(null);
  const [ledgerDate, setLedgerDate] = useState(new Date().toISOString().slice(0, 10));
  const [tLedger, setTLedger] = useState<{
    dr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    cr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    total_dr: number;
    total_cr: number;
    is_balanced: boolean;
  } | null>(null);
  const [soldItems, setSoldItems] = useState<Array<{
    memo_no: string; customer_name: string; product_name: string; variant_name: string;
    qty: number; unit: string; rate: number; amount: number; profit: number; payment_mode: string;
  }>>([]);

  useEffect(() => {
    api<DashboardStats>('/api/dashboard').then(setStats).catch(() => {});
    const today = new Date().toISOString().slice(0, 10);
    const d = new Date();
    d.setDate(d.getDate() - 9);
    const from = d.toISOString().slice(0, 10);
    api<DaybookSummary>(`/api/dashboard/daybook?from=${from}&to=${today}`).then(setDaybook).catch(() => {});
  }, []);

  useEffect(() => {
    api<typeof tLedger>(`/api/accounting/t-ledger?from=${ledgerDate}&to=${ledgerDate}`).then(setTLedger).catch(() => {});
    api<{ days: Array<{ sold_items: typeof soldItems }> }>(`/api/dashboard/daily-board?from=${ledgerDate}&to=${ledgerDate}`)
      .then((res) => setSoldItems(res.days?.[0]?.sold_items || []))
      .catch(() => setSoldItems([]));
  }, [ledgerDate]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySales = daybook?.days?.find((d) => d.date === todayStr)?.sales_total ?? 0;

  const cards = [
    { label: 'Current Cash', value: `৳ ${(stats?.current_cash ?? 0).toLocaleString()}`, sub: 'Cash & Bank position', icon: Wallet, color: 'text-emerald-600 bg-emerald-50' },
    { label: "Today's Sales", value: `৳ ${todaySales.toLocaleString()}`, sub: 'Today gross sales', icon: ShoppingCart, color: 'text-blue-600 bg-blue-50' },
    { label: 'Customer Due', value: `৳ ${(stats?.customer_due ?? 0).toLocaleString()}`, sub: 'Total receivable', icon: Users, color: 'text-amber-600 bg-amber-50' },
    { label: 'Supplier Due', value: `৳ ${(stats?.supplier_due ?? 0).toLocaleString()}`, sub: 'Total payable', icon: FileText, color: 'text-rose-600 bg-rose-50' },
  ];

  const chartDays = (daybook?.days || []).slice(0, 10).reverse();
  const maxVal = Math.max(1, ...chartDays.map((d) => Math.max(d.sales_total, d.purchases_total)));
  const accounts = daybook?.accounts || [];

  const getBadgeStyle = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('bkash')) return { bg: 'bg-pink-600 text-white', label: 'bKash' };
    if (n.includes('nagad')) return { bg: 'bg-orange-500 text-white', label: 'Nagad' };
    if (n.includes('rocket')) return { bg: 'bg-purple-600 text-white', label: 'Rocket' };
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500">Home / Dashboard</p>
        </div>
        {(stats?.low_stock_count ?? 0) > 0 && (
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> {stats?.low_stock_count} Low Stock
          </Link>
        )}
      </div>

      {/* 4 Minimal KPI Cards (Vertical Stack matching mockup) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${card.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">{card.label}</div>
                <div className="text-2xl font-bold text-slate-900 mt-0.5">{card.value}</div>
                <div className="text-[11px] text-slate-400 mt-1">{card.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: 2 Balanced Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Sales vs Purchases (Last 10 Days) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Sales vs Purchases (Last 10 Days)</h2>
              <p className="text-[11px] text-slate-400">Daily comparison overview</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Sales</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-800 inline-block" /> Purchases</span>
            </div>
          </div>
          {chartDays.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No data yet.</div>
          ) : (
            <div className="h-56 flex items-end gap-2 pt-4">
              {chartDays.map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-44">
                    <div
                      title={`Sales: ৳${d.sales_total.toLocaleString()}`}
                      style={{ height: `${Math.max(4, Math.round((d.sales_total / maxVal) * 100))}%` }}
                      className="w-3 bg-emerald-500 rounded-t"
                    />
                    <div
                      title={`Purchases: ৳${d.purchases_total.toLocaleString()}`}
                      style={{ height: `${Math.max(4, Math.round((d.purchases_total / maxVal) * 100))}%` }}
                      className="w-3 bg-slate-800 rounded-t"
                    />
                  </div>
                  <div className="text-[10px] text-slate-500">{d.date.slice(5)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Live Wallet Balances (2-Column Card Grid) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Live Wallet Balances</h2>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">Active Accounts</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {accounts.map((a) => {
              const bal = a.id === 1 && stats ? stats.current_cash : Number(a.opening_balance || 0);
              const opKey = a.name.split(' ')[0].toUpperCase();
              const opCard = daybook?.cards_by_operator?.[opKey];
              const badge = getBadgeStyle(a.name);
              const Icon = a.type === 'bank' ? Landmark : a.type === 'mfs' ? Smartphone : Wallet;
              return (
                <div key={a.id} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2 bg-slate-50/40">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-600">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500 truncate">{a.name}</div>
                      <div className="text-sm font-bold text-slate-900">৳ {bal.toLocaleString()}</div>
                    </div>
                  </div>
                  {badge && (
                    <span className={`text-[10px] px-2 py-0.5 rounded font-semibold shrink-0 ${badge.bg}`}>{badge.label}</span>
                  )}
                  {!badge && opCard && opCard.qty > 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium shrink-0">
                      Card: ৳{opCard.face_value.toFixed(0)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Daily T-Account Cash Book (Dr. Left | Cr. Right) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Daily Cash Book (T-Account)</h2>
            <p className="text-xs text-slate-500">Receipts (Dr.) on Left • Payments (Cr.) on Right</p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <input
              type="date"
              value={ledgerDate}
              onChange={(e) => setLedgerDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
            />
            <Link
              to="/reports"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Full Ledger →
            </Link>
          </div>
        </div>
        {tLedger && (
          <div className="border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2">
              {/* LEFT: Dr. */}
              <div className="border-b lg:border-b-0 lg:border-r border-slate-300 flex flex-col justify-between">
                <div>
                  <div className="bg-emerald-50/80 px-4 py-2.5 text-xs font-bold text-emerald-900 border-b border-slate-300 flex items-center justify-between">
                    <span>Dr. — Receipts (Money In)</span>
                    <span className="text-[11px] font-medium text-emerald-700">{ledgerDate}</span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr className="divide-x divide-slate-200">
                        <th className="px-3 py-2 text-left w-16">Date</th>
                        <th className="px-3 py-2 text-left">Particulars</th>
                        <th className="px-3 py-2 text-left w-20">Vr.</th>
                        <th className="px-3 py-2 text-right w-28">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tLedger.dr.map((r, i) => {
                        const isOpen = r.voucher === 'OPEN';
                        return (
                          <tr key={i} className={`divide-x divide-slate-200 ${isOpen ? 'bg-emerald-50/30 font-semibold' : 'even:bg-slate-50/40'} hover:bg-slate-50`}>
                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap tabular-nums">{r.date.slice(5)}</td>
                            <td className="px-3 py-2 text-slate-800">To {r.particulars}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono text-[11px]">{r.voucher}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                              {r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="bg-emerald-50/80 border-t-2 border-slate-300 px-4 py-2.5 flex justify-between text-xs font-bold text-emerald-900 tabular-nums">
                  <span>Total Dr.</span>
                  <span>৳ {tLedger.total_dr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {/* RIGHT: Cr. */}
              <div className="flex flex-col justify-between">
                <div>
                  <div className="bg-rose-50/80 px-4 py-2.5 text-xs font-bold text-rose-900 border-b border-slate-300 flex items-center justify-between">
                    <span>Cr. — Payments (Money Out)</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${tLedger.is_balanced ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {tLedger.is_balanced ? '✔ Balanced' : '⚠ Unbalanced'}
                    </span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr className="divide-x divide-slate-200">
                        <th className="px-3 py-2 text-left w-16">Date</th>
                        <th className="px-3 py-2 text-left">Particulars</th>
                        <th className="px-3 py-2 text-left w-20">Vr.</th>
                        <th className="px-3 py-2 text-right w-28">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tLedger.cr.map((r, i) => {
                        const isClose = r.voucher === 'CLOSE';
                        return (
                          <tr key={i} className={`divide-x divide-slate-200 ${isClose ? 'bg-slate-100/80 font-bold' : 'even:bg-slate-50/40'} hover:bg-slate-50`}>
                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap tabular-nums">{r.date.slice(5)}</td>
                            <td className="px-3 py-2 text-slate-800">By {r.particulars}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono text-[11px]">{r.voucher}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                              {r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="bg-rose-50/80 border-t-2 border-slate-300 px-4 py-2.5 flex justify-between text-xs font-bold text-rose-900 tabular-nums">
                  <span>Total Cr.</span>
                  <span>৳ {tLedger.total_cr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Products Sold on Selected Date */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Products Sold ({ledgerDate})</h2>
            <p className="text-[11px] text-slate-400">{soldItems.length} items sold</p>
          </div>
        </div>
        <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 sticky top-0">
              <tr className="divide-x divide-slate-200">
                <th className="px-3 py-2 text-left">Memo</th>
                <th className="px-3 py-2 text-left">Customer</th>
                <th className="px-3 py-2 text-left">Product</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Rate (৳)</th>
                <th className="px-3 py-2 text-right">Amount (৳)</th>
                <th className="px-3 py-2 text-right">Profit (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {soldItems.map((it, idx) => (
                <tr key={idx} className="divide-x divide-slate-200 even:bg-slate-50/40 hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono text-[11px]">
                    {it.memo_no} {it.payment_mode === 'Due' && <span className="ml-1 text-[10px] px-1 rounded bg-amber-100 text-amber-800">Due</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{it.customer_name}</td>
                  <td className="px-3 py-2 font-medium text-slate-900">{it.product_name} <span className="text-slate-400">{it.variant_name}</span></td>
                  <td className="px-3 py-2 text-right tabular-nums">{it.qty} {it.unit}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{Number(it.rate).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{Number(it.amount).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-600 tabular-nums">{Number(it.profit).toFixed(2)}</td>
                </tr>
              ))}
              {soldItems.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No products sold on {ledgerDate}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Quick Actions Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Link to="/sales" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
          <Plus className="w-4 h-4" /> New Sale
        </Link>
        <Link to="/purchases" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
          <Plus className="w-4 h-4" /> New Purchase
        </Link>
        <Link to="/mobile-services" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <Smartphone className="w-4 h-4" /> Flexiload &amp; MFS
        </Link>
        <Link to="/daybook" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <BookOpen className="w-4 h-4" /> Daybook
        </Link>
        <Link to="/reports" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <BarChart3 className="w-4 h-4" /> Reports &amp; Ledger
        </Link>
      </div>
    </div>
  );
}
