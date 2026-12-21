import { useEffect, useState } from 'react';
import { Lock, CheckCircle2, AlertTriangle, RefreshCw, Printer } from 'lucide-react';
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

export default function ReportsPage() {
  const [tab, setTab] = useState<'opening' | 'ledger' | 'statements' | 'performance' | 'analytics' | 'product_ledger'>('opening');
  const [variants, setVariants] = useState<Array<{ id: number; product_en: string; variant_en: string; unit: string; stock_qty: number }>>([]);
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [selVariantId, setSelVariantId] = useState('');
  const [moves, setMoves] = useState<Array<{ date: string; type: string; ref: string; party: string; qty_in: number; qty_out: number; unit?: string; unit_cost: number; total: number }>>([]);
  const [opening, setOpening] = useState<OpeningAuditData | null>(null);
  const [tLedger, setTLedger] = useState<{
    from: string; to: string;
    dr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    cr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    total_dr: number; total_cr: number; is_balanced: boolean;
  } | null>(null);
  const [pnl, setPnl] = useState<{
    from: string; to: string;
    pnl: { net_sales: number; cogs: number; sales_gross_profit: number; mfs_card_profit: number; total_gross_profit: number; operating_expenses: number; net_profit: number };
  } | null>(null);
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
    try {
      const res = await api<OpeningAuditData>('/api/accounting/opening-audit');
      setOpening(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load opening audit');
    } finally {
      setLoading(false);
    }
  };

  const loadLedger = async () => {
    setLoading(true);
    try {
      const res = await api<typeof tLedger>(`/api/accounting/t-ledger?from=${from}&to=${to}`);
      setTLedger(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load ledger');
    } finally {
      setLoading(false);
    }
  };

  const loadStatements = async () => {
    setLoading(true);
    try {
      const res = await api<typeof pnl>(`/api/accounting/statements?from=${from}&to=${to}`);
      setPnl(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load statements');
    } finally {
      setLoading(false);
    }
  };

  const loadPerformance = async () => {
    setLoading(true);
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
    if (tab === 'ledger') loadLedger();
    if (tab === 'statements') loadStatements();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Accounting &amp; Reports</h1>
          <p className="text-sm text-slate-500">Double-entry ledgers, financial statements &amp; opening audit</p>
        </div>
        <button onClick={loadOpening} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50">
          <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'opening', label: 'Opening Audit' },
          { id: 'ledger', label: 'T-Account Ledger' },
          { id: 'statements', label: 'Financial Statements' },
          { id: 'performance', label: 'Monthly & Yearly' },
          { id: 'analytics', label: 'Sales Analytics' },
          { id: 'product_ledger', label: 'Product Ledger' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === t.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'opening' && opening && (
        <div className="space-y-6">
          {/* Validation Banner */}
          <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${opening.totals.is_balanced ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
            <div className="flex items-center gap-3">
              {opening.totals.is_balanced ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-rose-600" />
              )}
              <div>
                <div className="font-bold text-slate-900">
                  {opening.opening_entry
                    ? `Opening Locked (${opening.opening_entry.voucher_no} on ${opening.opening_entry.date})`
                    : opening.totals.is_balanced
                    ? 'Opening Assets - Liabilities = Opening Capital (Balanced)'
                    : `Unbalanced Opening: Difference of ৳ ${opening.totals.difference.toLocaleString()}`}
                </div>
                <div className="text-xs text-slate-600">
                  Total Assets: ৳ {opening.totals.total_assets.toLocaleString()} − Total Liabilities: ৳ {opening.totals.total_liabilities.toLocaleString()} = Net Worth: ৳ {opening.totals.net_worth.toLocaleString()} | Opening Capital: ৳ {opening.totals.opening_capital.toLocaleString()}
                </div>
              </div>
            </div>
            {!opening.opening_entry && (
              <button
                type="button"
                disabled={!opening.totals.is_balanced}
                onClick={handleLockOpening}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold disabled:opacity-40"
              >
                <Lock className="w-4 h-4" /> Confirm &amp; Lock Opening
              </button>
            )}
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Opening Stock</div><div className="text-base font-bold">৳ {opening.totals.stock.toLocaleString()}</div></div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Cash &amp; MFS</div><div className="text-base font-bold">৳ {opening.totals.cash_mfs.toLocaleString()}</div></div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Customer Dues</div><div className="text-base font-bold">৳ {opening.totals.customer_dues.toLocaleString()}</div></div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Fixed Assets</div><div className="text-base font-bold">৳ {opening.totals.fixed_assets.toLocaleString()}</div></div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Supplier Dues</div><div className="text-base font-bold text-rose-600">৳ {opening.totals.total_liabilities.toLocaleString()}</div></div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200"><div className="text-xs text-slate-500">Opening Capital</div><div className="text-base font-bold text-emerald-700">৳ {opening.totals.opening_capital.toLocaleString()}</div></div>
          </div>

          {/* Opening Stock Items */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="text-sm font-semibold text-slate-800">Opening Stock Items ({opening.stock_items.length})</div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-600 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Variant</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Cost</th>
                    <th className="px-3 py-2 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {opening.stock_items.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium">{it.product_name}</td>
                      <td className="px-3 py-2 text-slate-600">{it.variant_name}</td>
                      <td className="px-3 py-2 text-right">{formatStockQty(it.qty, it.unit, gojPerCoil)}</td>
                      <td className="px-3 py-2 text-right">৳ {Number(it.unit_cost).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold">৳ {Number(it.value).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
              </div>
              <button type="button" onClick={loadLedger} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Apply</button>
            </div>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium">
              <Printer className="w-4 h-4" /> Print Ledger
            </button>
          </div>

          {tLedger && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="text-center border-b pb-3">
                <div className="text-lg font-bold text-slate-900">T-Account Cash &amp; Wallet Book</div>
                <div className="text-xs text-slate-500">Period: {tLedger.from} to {tLedger.to}</div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* LEFT: DEBIT (Dr.) */}
                <div className="border rounded-lg overflow-hidden">
                  <div className="bg-emerald-50 px-3 py-2 font-bold text-xs text-emerald-900 uppercase border-b">Debit (Dr.) — Receipts / Money In</div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b text-slate-600">
                      <tr><th className="px-2.5 py-1.5 text-left">Date</th><th className="px-2.5 py-1.5 text-left">Particulars</th><th className="px-2.5 py-1.5 text-right">Amount (৳)</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tLedger.dr.map((r, i) => (
                        <tr key={i}><td className="px-2.5 py-1.5 text-slate-500">{r.date}</td><td className="px-2.5 py-1.5">{r.particulars} <span className="text-[10px] text-slate-400">({r.voucher})</span></td><td className="px-2.5 py-1.5 text-right font-semibold">{r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td></tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-emerald-50 border-t font-bold text-emerald-900">
                      <tr><td colSpan={2} className="px-2.5 py-2">Total Dr.</td><td className="px-2.5 py-2 text-right">৳ {tLedger.total_dr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td></tr>
                    </tfoot>
                  </table>
                </div>

                {/* RIGHT: CREDIT (Cr.) */}
                <div className="border rounded-lg overflow-hidden">
                  <div className="bg-rose-50 px-3 py-2 font-bold text-xs text-rose-900 uppercase border-b">Credit (Cr.) — Payments / Money Out</div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b text-slate-600">
                      <tr><th className="px-2.5 py-1.5 text-left">Date</th><th className="px-2.5 py-1.5 text-left">Particulars</th><th className="px-2.5 py-1.5 text-right">Amount (৳)</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tLedger.cr.map((r, i) => (
                        <tr key={i}><td className="px-2.5 py-1.5 text-slate-500">{r.date}</td><td className="px-2.5 py-1.5">{r.particulars} <span className="text-[10px] text-slate-400">({r.voucher})</span></td><td className="px-2.5 py-1.5 text-right font-semibold">{r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td></tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-rose-50 border-t font-bold text-rose-900">
                      <tr><td colSpan={2} className="px-2.5 py-2">Total Cr.</td><td className="px-2.5 py-2 text-right">৳ {tLedger.total_cr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td></tr>
                    </tfoot>
                  </table>
                </div>
              </div>
              <div className={`text-center text-xs font-bold py-2 rounded-lg ${tLedger.is_balanced ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                {tLedger.is_balanced ? '✔ Balanced (Total Dr. = Total Cr.)' : '⚠ Unbalanced'}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'statements' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3 print:hidden">
            <div><label className="block text-xs font-medium text-slate-600 mb-1">From</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">To</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" /></div>
            <button type="button" onClick={loadStatements} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Generate</button>
          </div>
          {pnl && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 max-w-2xl space-y-3">
              <div className="font-bold text-slate-900 border-b pb-2">Profit &amp; Loss Statement ({pnl.from} to {pnl.to})</div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span>Net Sales Revenue</span><span className="font-semibold">৳ {pnl.pnl.net_sales.toLocaleString()}</span></div>
                <div className="flex justify-between text-rose-600"><span>Less: Cost of Goods Sold (COGS)</span><span>(৳ {pnl.pnl.cogs.toLocaleString()})</span></div>
                <div className="flex justify-between border-t pt-2 font-semibold"><span>Gross Profit (Sales)</span><span>৳ {pnl.pnl.sales_gross_profit.toLocaleString()}</span></div>
                <div className="flex justify-between text-emerald-700"><span>Add: Flexiload / MFS / Card Profit</span><span>৳ {pnl.pnl.mfs_card_profit.toLocaleString()}</span></div>
                <div className="flex justify-between border-t pt-2 font-bold"><span>Total Gross Profit</span><span>৳ {pnl.pnl.total_gross_profit.toLocaleString()}</span></div>
                <div className="flex justify-between text-rose-600"><span>Less: Operating Expenses</span><span>(৳ {pnl.pnl.operating_expenses.toLocaleString()})</span></div>
                <div className={`flex justify-between border-t-2 pt-2 text-base font-bold ${pnl.pnl.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  <span>Net Profit</span><span>৳ {pnl.pnl.net_profit.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'performance' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mode</label>
                <select value={perfMode} onChange={(e) => setPerfMode(e.target.value as 'monthly' | 'yearly')} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm">
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              {perfMode === 'monthly' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Year</label>
                  <input type="text" value={perfYear} onChange={(e) => setPerfYear(e.target.value)} className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 text-sm" />
                </div>
              )}
              <button type="button" onClick={loadPerformance} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Apply</button>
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
                className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold"
              >
                Export CSV
              </button>
            )}
          </div>
          {perf && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Period</th>
                    <th className="px-3 py-2.5 text-right">Net Sales</th>
                    <th className="px-3 py-2.5 text-right">COGS</th>
                    <th className="px-3 py-2.5 text-right">Gross Profit</th>
                    <th className="px-3 py-2.5 text-right">GM %</th>
                    <th className="px-3 py-2.5 text-right">Expenses</th>
                    <th className="px-3 py-2.5 text-right">Net Profit</th>
                    <th className="px-3 py-2.5 text-right">Growth %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {perf.rows.map((r) => (
                    <tr key={r.period} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-semibold">{r.period}</td>
                      <td className="px-3 py-2 text-right">৳ {r.net_sales.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right text-slate-600">৳ {r.cogs.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-medium text-emerald-700">৳ {r.gross_profit.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right">{r.gross_margin}%</td>
                      <td className="px-3 py-2 text-right text-rose-600">৳ {r.expenses.toLocaleString()}</td>
                      <td className={`px-3 py-2 text-right font-bold ${r.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>৳ {r.net_profit.toLocaleString()}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${r.growth_pct === null ? 'text-slate-400' : r.growth_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {r.growth_pct === null ? 'N/A' : `${r.growth_pct >= 0 ? '▲' : '▼'} ${Math.abs(r.growth_pct)}%`}
                      </td>
                    </tr>
                  ))}
                  {perf.rows.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No data for selected period.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
            <div><label className="block text-xs font-medium text-slate-600 mb-1">From</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">To</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" /></div>
            <button type="button" onClick={loadAnalytics} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Apply</button>
          </div>
          {analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {[
                { title: 'Top Categories', rows: analytics.top_categories },
                { title: 'Top Companies / Brands', rows: analytics.top_brands },
              ].map((sec) => {
                const maxRev = Math.max(1, ...sec.rows.map((r) => r.revenue));
                return (
                  <div key={sec.title} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                    <div className="font-bold text-slate-800 text-sm">{sec.title}</div>
                    <div className="space-y-2.5">
                      {sec.rows.map((r) => (
                        <div key={r.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-slate-800">{r.name} ({+(Number(r.qty_sold || 0)).toFixed(2)} sold)</span>
                            <span className="font-semibold">৳ {r.revenue.toLocaleString()} <span className="text-emerald-600">(+৳{r.profit.toLocaleString()})</span></span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div style={{ width: `${Math.max(4, (r.revenue / maxRev) * 100)}%` }} className="h-full bg-blue-600 rounded-full" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 lg:col-span-2">
                <div className="font-bold text-slate-800 text-sm">Top 20 Best-Selling Products</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                      <tr><th className="px-3 py-2">Product</th><th className="px-3 py-2">Variant</th><th className="px-3 py-2 text-right">Qty Sold</th><th className="px-3 py-2 text-right">Revenue</th><th className="px-3 py-2 text-right">Profit</th><th className="px-3 py-2 text-right">Stock Left</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.top_products.map((p, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium">{p.product_name}</td>
                          <td className="px-3 py-2 text-slate-600">{p.variant_name}</td>
                          <td className="px-3 py-2 text-right">{formatStockQty(p.qty_sold, p.unit, analytics.goj_per_coil || gojPerCoil)}</td>
                          <td className="px-3 py-2 text-right font-semibold">৳ {p.revenue.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right text-emerald-600 font-semibold">৳ {p.profit.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right">{formatStockQty(p.stock_qty, p.unit, analytics.goj_per_coil || gojPerCoil)}</td>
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
      {tab === 'product_ledger' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[260px]">
              <label className="block text-xs font-medium text-slate-600 mb-1">Select Product</label>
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
                <div className="text-xs bg-slate-100 px-3 py-2 rounded-lg font-semibold text-slate-800">
                  Current Stock: {formatStockQty(selV?.stock_qty ?? 0, selV?.unit, gojPerCoil)}
                  {selV && !isCoilUnit(selV.unit) ? ` ${selV.unit}` : ''}
                </div>
              );
            })()}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Reference / Note</th>
                  <th className="px-3 py-2.5 text-right">In (+)</th>
                  <th className="px-3 py-2.5 text-right">Out (-)</th>
                  <th className="px-3 py-2.5 text-right">Unit Cost (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {moves.map((m, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-600">{m.date}</td>
                    <td className="px-3 py-2 font-semibold uppercase">{m.type}</td>
                    <td className="px-3 py-2 text-slate-700">{m.ref} ({m.party})</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-600">{m.qty_in > 0 ? `+${m.qty_in} ${m.unit || ''}` : '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold text-rose-600">{m.qty_out > 0 ? `${m.qty_out} ${m.unit || ''}` : '—'}</td>
                    <td className="px-3 py-2 text-right">৳ {Number(m.unit_cost || 0).toFixed(2)}</td>
                  </tr>
                ))}
                {(!selVariantId || moves.length === 0) && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">{selVariantId ? 'No movements recorded for this product.' : 'Select a product above to view its full purchase, sales & return history.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
