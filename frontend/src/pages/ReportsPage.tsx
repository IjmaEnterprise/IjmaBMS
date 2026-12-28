import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Lock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  BookOpen,
  BarChart3,
  TrendingUp,
  Package,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { api } from '../api';
import ProductSearchSelect from '../components/ProductSearchSelect';
import { formatStockQty, isCoilUnit } from '../lib/units';

interface OpeningAuditData {
  stock_items: Array<{ id: number; product_name: string; variant_name: string; unit?: string; qty: number; unit_cost: number; value: number }>;
  accounts: Array<{ id: number; name: string; type: string; opening_balance: number }>;
  customers: Array<{ id: number; name: string; opening_due: number }>;
  suppliers: Array<{ id: number; name: string; opening_due: number }>;
  fixed_assets: Array<{ id: number; date: string; category: string; amount: number; note: string }>;
  capital_entries: Array<{ id: number; date: string; category: string; amount: number; note: string }>;
  totals: {
    stock: number;
    cash_mfs: number;
    customer_dues: number;
    fixed_assets: number;
    total_assets: number;
    total_liabilities: number;
    net_worth: number;
    opening_capital: number;
    difference: number;
    is_balanced: boolean;
  };
  opening_entry: { id: number; voucher_no: string; date: string } | null;
}

const inputCls =
  'px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-400';

export default function ReportsPage() {
  const [tab, setTab] = useState<'performance' | 'analytics' | 'product_ledger' | 'opening'>('performance');
  const [variants, setVariants] = useState<Array<{ id: number; product_en: string; variant_en: string; unit: string; stock_qty: number }>>([]);
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [selVariantId, setSelVariantId] = useState('');
  const [moves, setMoves] = useState<Array<{ date: string; type: string; ref: string; party: string; qty_in: number; qty_out: number; unit?: string; unit_cost: number; total: number }>>([]);
  const [opening, setOpening] = useState<OpeningAuditData | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [perfMode, setPerfMode] = useState<'monthly' | 'yearly'>('monthly');
  const [perfYear, setPerfYear] = useState(today.slice(0, 4));
  const [perf, setPerf] = useState<{ rows: Array<{ period: string; net_sales: number; cogs: number; gross_profit: number; gross_margin: number; expenses: number; net_profit: number; net_margin: number; growth_pct: number | null }> } | null>(null);
  const [analytics, setAnalytics] = useState<{
    goj_per_coil?: number;
    top_categories: Array<{ name: string; qty_sold: number; revenue: number; profit: number }>;
    top_brands: Array<{ name: string; qty_sold: number; revenue: number; profit: number }>;
    top_products: Array<{ product_name: string; variant_name: string; unit?: string; stock_qty: number; qty_sold: number; revenue: number; profit: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadOpening = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<OpeningAuditData>('/api/accounting/opening-audit');
      setOpening(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load opening audit');
    } finally {
      setLoading(false);
    }
  };

  const loadPerformance = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<typeof perf>(`/api/accounting/performance?mode=${perfMode}&year=${perfYear}`);
      setPerf(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load performance');
    } finally {
      setLoading(false);
    }
  };

  const loadAnalytics = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<typeof analytics>(`/api/accounting/analytics?from=${from}&to=${to}`);
      setAnalytics(res);
      if (res?.goj_per_coil) setGojPerCoil(res.goj_per_coil);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api<{ settings: Record<string, string> }>('/api/settings')
      .then((r) => {
        if (r.settings?.cable_goj_per_coil) setGojPerCoil(Number(r.settings.cable_goj_per_coil));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'opening') loadOpening();
    if (tab === 'performance') loadPerformance();
    if (tab === 'analytics') loadAnalytics();
    if (tab === 'product_ledger' && variants.length === 0) {
      api<{ items: typeof variants }>('/api/catalog/variants').then((r) => setVariants(r.items)).catch(() => {});
    }
  }, [tab]);

  useEffect(() => {
    if (tab === 'product_ledger' && selVariantId) {
      api<{ items: typeof moves; goj_per_coil?: number }>(`/api/accounting/product-ledger/${selVariantId}`)
        .then((r) => {
          setMoves(r.items);
          if (r.goj_per_coil) setGojPerCoil(r.goj_per_coil);
        })
        .catch(() => setMoves([]));
    }
  }, [tab, selVariantId]);

  const handleLockOpening = async () => {
    if (!opening) return;
    try {
      await api('/api/accounting/opening-lock', {
        method: 'POST',
        body: JSON.stringify({
          date: new Date().toISOString().slice(0, 10),
          cash_mfs: opening.totals.cash_mfs,
          inventory: opening.totals.stock,
          receivables: opening.totals.customer_dues,
          fixed_assets: opening.totals.fixed_assets,
          payables: opening.totals.total_liabilities,
          capital: opening.totals.opening_capital,
        }),
      });
      setMsg('Opening balance locked & posted as OPEN-0001!');
      loadOpening();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to lock opening');
    }
  };

  const refreshActive = () => {
    if (tab === 'opening') loadOpening();
    else if (tab === 'performance') loadPerformance();
    else if (tab === 'analytics') loadAnalytics();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Monthly/yearly growth, best-selling products, stock movement ledger &amp; opening audit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/cash?view=profit"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-xs font-semibold transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Cash Book &amp; P&amp;L</span>
          </Link>
          <button
            type="button"
            onClick={refreshActive}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-500' : 'text-slate-400'}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {err}
        </div>
      )}

      {/* Clean Pill Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1">
        {[
          { id: 'performance', label: 'Monthly & Yearly', icon: TrendingUp },
          { id: 'analytics', label: 'Sales Analytics', icon: BarChart3 },
          { id: 'product_ledger', label: 'Product Ledger', icon: Package },
          { id: 'opening', label: 'Opening Audit', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Monthly & Yearly Performance */}
      {tab === 'performance' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mode</label>
                <select value={perfMode} onChange={(e) => setPerfMode(e.target.value as 'monthly' | 'yearly')} className={inputCls}>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              {perfMode === 'monthly' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Year</label>
                  <input type="text" value={perfYear} onChange={(e) => setPerfYear(e.target.value)} className={`w-24 ${inputCls}`} />
                </div>
              )}
              <button
                type="button"
                onClick={loadPerformance}
                className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
              >
                Apply
              </button>
            </div>
            {perf && perf.rows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const cols = ['period', 'net_sales', 'cogs', 'gross_profit', 'gross_margin', 'expenses', 'net_profit', 'net_margin', 'growth_pct'];
                  const csv = [cols.join(','), ...perf.rows.map((r) => cols.map((c) => r[c as keyof typeof r] ?? '').join(','))].join('\n');
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                  a.download = `performance-${perfMode}-${perfYear}.csv`;
                  a.click();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            )}
          </div>

          {perf && (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-3 py-3 text-right">Net Sales</th>
                    <th className="px-3 py-3 text-right">COGS</th>
                    <th className="px-3 py-3 text-right">Gross Profit</th>
                    <th className="px-3 py-3 text-right">GM %</th>
                    <th className="px-3 py-3 text-right">Expenses</th>
                    <th className="px-3 py-3 text-right">Net Profit</th>
                    <th className="px-5 py-3 text-right">Growth %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {perf.rows.map((r) => (
                    <tr key={r.period} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 font-bold text-slate-800">{r.period}</td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-900">৳ {r.net_sales.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right text-slate-500">৳ {r.cogs.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-600">৳ {r.gross_profit.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right text-slate-600">{r.gross_margin}%</td>
                      <td className="px-3 py-3 text-right text-rose-500">৳ {r.expenses.toLocaleString()}</td>
                      <td className={`px-3 py-3 text-right font-extrabold ${r.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        ৳ {r.net_profit.toLocaleString()}
                      </td>
                      <td className={`px-5 py-3 text-right font-semibold text-xs ${r.growth_pct === null ? 'text-slate-400' : r.growth_pct >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {r.growth_pct === null ? '—' : `${r.growth_pct >= 0 ? '↑' : '↓'} ${Math.abs(r.growth_pct)}%`}
                      </td>
                    </tr>
                  ))}
                  {perf.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-400">
                        No data for selected period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Sales Analytics */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From</label>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To</label>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
            </div>
            <button
              type="button"
              onClick={loadAnalytics}
              className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
            >
              Apply
            </button>
          </div>

          {analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {[
                { title: 'Top Categories', rows: analytics.top_categories, grad: 'from-indigo-500 to-violet-400' },
                { title: 'Top Companies / Brands', rows: analytics.top_brands, grad: 'from-emerald-500 to-teal-400' },
              ].map((sec) => {
                const maxRev = Math.max(1, ...sec.rows.map((r) => r.revenue));
                return (
                  <div
                    key={sec.title}
                    className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3.5"
                  >
                    <div className="font-bold text-slate-900 text-sm">{sec.title}</div>
                    <div className="space-y-3">
                      {sec.rows.map((r) => (
                        <div key={r.name} className="space-y-1.5">
                          <div className="flex justify-between text-xs tabular-nums">
                            <span className="font-semibold text-slate-800">
                              {r.name} <span className="text-slate-400 font-normal">({+(Number(r.qty_sold || 0)).toFixed(2)} sold)</span>
                            </span>
                            <span className="font-bold text-slate-900">
                              ৳ {r.revenue.toLocaleString()} <span className="text-emerald-600 font-semibold">(+৳{r.profit.toLocaleString()})</span>
                            </span>
                          </div>
                          <div className="w-full h-2 bg-[#f4f5fb] rounded-full overflow-hidden">
                            <div
                              style={{ width: `${Math.max(4, (r.revenue / maxRev) * 100)}%` }}
                              className={`h-full bg-gradient-to-r ${sec.grad} rounded-full`}
                            />
                          </div>
                        </div>
                      ))}
                      {sec.rows.length === 0 && (
                        <div className="text-xs text-slate-400 py-4 text-center">No sales in this range.</div>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden lg:col-span-2">
                <div className="px-5 py-4 border-b border-[#f1f3f9] font-bold text-slate-900 text-sm">
                  Top 20 Best-Selling Products
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                      <tr>
                        <th className="px-5 py-3">Product</th>
                        <th className="px-3 py-3">Variant</th>
                        <th className="px-3 py-3 text-right">Qty Sold</th>
                        <th className="px-3 py-3 text-right">Revenue</th>
                        <th className="px-3 py-3 text-right">Profit</th>
                        <th className="px-5 py-3 text-right">Stock Left</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {analytics.top_products.map((p, i) => (
                        <tr key={i} className="hover:bg-[#f8f9fc]">
                          <td className="px-5 py-3 font-semibold text-slate-800">{p.product_name}</td>
                          <td className="px-3 py-3 text-slate-500 text-xs">{p.variant_name}</td>
                          <td className="px-3 py-3 text-right">{formatStockQty(p.qty_sold, p.unit, analytics.goj_per_coil || gojPerCoil)}</td>
                          <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {p.revenue.toLocaleString()}</td>
                          <td className="px-3 py-3 text-right text-emerald-600 font-semibold">+৳ {p.profit.toLocaleString()}</td>
                          <td className="px-5 py-3 text-right text-slate-600">{formatStockQty(p.stock_qty, p.unit, analytics.goj_per_coil || gojPerCoil)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Product Ledger */}
      {tab === 'product_ledger' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[260px]">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Select Product</label>
              <ProductSearchSelect
                variants={variants}
                value={selVariantId}
                onChange={setSelVariantId}
                placeholder="Search product by name, company, or SKU..."
                showStock
                gojPerCoil={gojPerCoil}
              />
            </div>
            {selVariantId && (() => {
              const selV = variants.find((v) => String(v.id) === selVariantId);
              return (
                <div className="text-xs bg-indigo-50 text-indigo-700 px-3.5 py-2 rounded-xl font-bold tabular-nums">
                  Current Stock: {formatStockQty(selV?.stock_qty ?? 0, selV?.unit, gojPerCoil)}
                  {selV && !isCoilUnit(selV.unit) ? ` ${selV.unit}` : ''}
                </div>
              );
            })()}
          </div>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Reference / Party</th>
                  <th className="px-3 py-3 text-right">In (+)</th>
                  <th className="px-3 py-3 text-right">Out (−)</th>
                  <th className="px-5 py-3 text-right">Unit Cost (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                {moves.map((m, idx) => (
                  <tr key={idx} className="hover:bg-[#f8f9fc]">
                    <td className="px-5 py-3 text-slate-500 text-xs">{m.date}</td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 rounded-lg bg-[#f4f5fb] text-slate-700 text-[11px] font-semibold uppercase">
                        {m.type}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{m.ref} ({m.party})</td>
                    <td className="px-3 py-3 text-right font-semibold text-emerald-600">{m.qty_in > 0 ? `+${m.qty_in} ${m.unit || ''}` : '—'}</td>
                    <td className="px-3 py-3 text-right font-semibold text-rose-500">{m.qty_out > 0 ? `${m.qty_out} ${m.unit || ''}` : '—'}</td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-800">৳ {Number(m.unit_cost || 0).toFixed(2)}</td>
                  </tr>
                ))}
                {(!selVariantId || moves.length === 0) && (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                      {selVariantId ? 'No movements recorded for this product.' : 'Select a product above to view its full purchase, sales & return history.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Opening Audit */}
      {tab === 'opening' && opening && (
        <div className="space-y-5">
          <div
            className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              opening.totals.is_balanced ? 'bg-emerald-50/70 border-emerald-200/80' : 'bg-rose-50/70 border-rose-200/80'
            }`}
          >
            <div className="flex items-center gap-3">
              {opening.totals.is_balanced ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <div>
                <div className="font-bold text-sm text-slate-900">
                  {opening.opening_entry
                    ? `Opening Locked (${opening.opening_entry.voucher_no} on ${opening.opening_entry.date})`
                    : opening.totals.is_balanced
                    ? 'Opening Assets − Liabilities = Opening Capital (Balanced)'
                    : `Unbalanced Opening: Difference of ৳ ${opening.totals.difference.toLocaleString()}`}
                </div>
                <div className="text-xs text-slate-600 tabular-nums mt-0.5">
                  Assets ৳ {opening.totals.total_assets.toLocaleString()} − Liabilities ৳ {opening.totals.total_liabilities.toLocaleString()} = Net Worth ৳ {opening.totals.net_worth.toLocaleString()} · Opening Capital ৳ {opening.totals.opening_capital.toLocaleString()}
                </div>
              </div>
            </div>
            {!opening.opening_entry && (
              <button
                type="button"
                disabled={!opening.totals.is_balanced}
                onClick={handleLockOpening}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-40"
              >
                <Lock className="w-3.5 h-3.5" /> Confirm &amp; Lock Opening
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Opening Stock</div><div className="text-base font-extrabold text-slate-900 mt-1">৳ {opening.totals.stock.toLocaleString()}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Cash &amp; MFS</div><div className="text-base font-extrabold text-slate-900 mt-1">৳ {opening.totals.cash_mfs.toLocaleString()}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Customer Dues</div><div className="text-base font-extrabold text-slate-900 mt-1">৳ {opening.totals.customer_dues.toLocaleString()}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Fixed Assets</div><div className="text-base font-extrabold text-slate-900 mt-1">৳ {opening.totals.fixed_assets.toLocaleString()}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Supplier Dues</div><div className="text-base font-extrabold text-rose-600 mt-1">৳ {opening.totals.total_liabilities.toLocaleString()}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]"><div className="text-[11px] font-medium text-slate-400">Opening Capital</div><div className="text-base font-extrabold text-emerald-600 mt-1">৳ {opening.totals.opening_capital.toLocaleString()}</div></div>
          </div>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#f1f3f9] text-sm font-bold text-slate-900">
              Opening Stock Items ({opening.stock_items.length})
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide sticky top-0">
                  <tr>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-3 py-3">Variant</th>
                    <th className="px-3 py-3 text-right">Qty</th>
                    <th className="px-3 py-3 text-right">Unit Cost</th>
                    <th className="px-5 py-3 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {opening.stock_items.map((it) => (
                    <tr key={it.id} className="hover:bg-[#f8f9fc]">
                      <td className="px-5 py-2.5 font-semibold text-slate-800">{it.product_name}</td>
                      <td className="px-3 py-2.5 text-slate-500 text-xs">{it.variant_name}</td>
                      <td className="px-3 py-2.5 text-right">{formatStockQty(it.qty, it.unit, gojPerCoil)}</td>
                      <td className="px-3 py-2.5 text-right">৳ {Number(it.unit_cost).toFixed(2)}</td>
                      <td className="px-5 py-2.5 text-right font-bold text-slate-900">৳ {Number(it.value).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
