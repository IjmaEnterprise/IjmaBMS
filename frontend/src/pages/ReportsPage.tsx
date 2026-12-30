import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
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
  Printer,
  Search,
  Award,
  ArrowUpRight,
  Flame,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import type { BoolPermKey } from '../lib/permissions';
import ProductSearchSelect from '../components/ProductSearchSelect';
import MonthlyStatementPanel from '../components/MonthlyStatementPanel';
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

const fmt = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const inputCls =
  'px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-400';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatPeriodLabel(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [y, mo] = period.split('-');
    const idx = Number(mo) - 1;
    if (idx >= 0 && idx < 12) return `${MONTH_SHORT[idx]} ${y}`;
  }
  return period;
}

export default function ReportsPage() {
  const { can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmt(n)}`);
  const mSigned = (n: number) => (privacyMode ? '৳ •••' : n < 0 ? `−৳ ${fmt(Math.abs(n))}` : `৳ ${fmt(n)}`);

  const allReportTabs: Array<{ id: 'monthly_statement' | 'performance' | 'analytics' | 'product_ledger' | 'opening'; perm: BoolPermKey; label: string; icon: typeof FileSpreadsheet }> = [
    { id: 'monthly_statement', perm: 'tab_reports_monthly', label: 'Monthly Statement', icon: FileSpreadsheet },
    { id: 'performance', perm: 'tab_reports_growth', label: 'Profit & Growth', icon: TrendingUp },
    { id: 'analytics', perm: 'tab_reports_analytics', label: 'Sales Analytics', icon: BarChart3 },
    { id: 'product_ledger', perm: 'tab_reports_ledger', label: 'Product History', icon: Package },
    { id: 'opening', perm: 'tab_reports_opening', label: 'Opening Check', icon: ShieldCheck },
  ];
  const reportTabs = allReportTabs.filter((t) => can(t.perm));

  const [tab, setTab] = useState<'monthly_statement' | 'performance' | 'analytics' | 'product_ledger' | 'opening'>(
    reportTabs[0]?.id ?? 'monthly_statement'
  );
  const [variants, setVariants] = useState<
    Array<{ id: number; product_en: string; variant_en: string; unit: string; stock_qty: number; reorder_qty?: number }>
  >([]);
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [selVariantId, setSelVariantId] = useState('');
  const [moves, setMoves] = useState<
    Array<{
      date: string;
      kind?: 'opening' | 'purchase' | 'sale' | 'return' | 'adjust';
      type: string;
      ref: string;
      party: string;
      qty_in: number;
      qty_out: number;
      unit?: string;
      unit_cost: number;
      total: number;
      profit?: number | null;
      running_balance?: number;
    }>
  >([]);
  const [ledgerProduct, setLedgerProduct] = useState<{
    id: number;
    name: string;
    variant: string;
    brand: string;
    unit: string;
    stock_qty: number;
    reorder_qty: number;
    cost_wac: number;
    sell_price: number;
    stock_value: number;
    total_in_qty: number;
    total_out_qty: number;
    total_purchased_val: number;
    total_sales_val: number;
    total_profit: number;
  } | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [moveKindFilter, setMoveKindFilter] = useState<'all' | 'opening' | 'purchase' | 'sale' | 'return' | 'adjust'>('all');
  const [moveDatePreset, setMoveDatePreset] = useState<'all' | 'month' | '30d'>('all');
  const [moveSearch, setMoveSearch] = useState('');

  const [opening, setOpening] = useState<OpeningAuditData | null>(null);
  const [openSection, setOpenSection] = useState<'stock' | 'accounts' | 'customers' | 'suppliers' | 'fixed'>('stock');
  const [openSearch, setOpenSearch] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const curYearNum = Number(today.slice(0, 4));
  const yearChoices = [String(curYearNum - 1), String(curYearNum), String(curYearNum + 1)];

  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [rangePreset, setRangePreset] = useState<'today' | '7d' | 'month' | 'last_month' | 'year' | 'custom'>('month');
  const [perfMode, setPerfMode] = useState<'monthly' | 'yearly'>('monthly');
  const [perfYear, setPerfYear] = useState(today.slice(0, 4));
  const [perf, setPerf] = useState<{
    rows: Array<{
      period: string;
      net_sales: number;
      cogs: number;
      gross_profit: number;
      gross_margin: number;
      expenses: number;
      net_profit: number;
      net_margin: number;
      growth_pct: number | null;
    }>;
  } | null>(null);

  const [analytics, setAnalytics] = useState<{
    goj_per_coil?: number;
    summary?: {
      total_sales: number;
      total_profit: number;
      margin_pct: number;
      memo_count: number;
      avg_bill: number;
      unique_customers: number;
    };
    top_categories: Array<{ name: string; qty_sold: number; revenue: number; profit: number }>;
    top_brands: Array<{ name: string; qty_sold: number; revenue: number; profit: number }>;
    top_customers?: Array<{ name: string; memo_count: number; revenue: number; profit: number }>;
    top_products: Array<{
      variant_id?: number;
      product_name: string;
      variant_name: string;
      unit?: string;
      stock_qty: number;
      reorder_qty?: number;
      qty_sold: number;
      revenue: number;
      profit: number;
    }>;
  } | null>(null);

  const [breakdownTab, setBreakdownTab] = useState<'brands' | 'categories' | 'customers'>('brands');
  const [showAllBreakdown, setShowAllBreakdown] = useState(false);
  const [prodSort, setProdSort] = useState<'revenue' | 'profit' | 'qty'>('revenue');
  const [prodSearch, setProdSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // 10-row pagination states
  const [prodPage, setProdPage] = useState(1);
  const [prodPerPage, setProdPerPage] = useState(10);
  const [movePage, setMovePage] = useState(1);
  const [movePerPage, setMovePerPage] = useState(10);
  const [openPage, setOpenPage] = useState(1);
  const [openPerPage, setOpenPerPage] = useState(10);

  const loadOpening = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<OpeningAuditData>('/api/accounting/opening-audit');
      setOpening(res);
      setOpenPage(1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load opening check');
    } finally {
      setLoading(false);
    }
  };

  const loadPerformance = async (mode = perfMode, year = perfYear) => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<typeof perf>(`/api/accounting/performance?mode=${mode}&year=${year}`);
      setPerf(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load performance');
    } finally {
      setLoading(false);
    }
  };

  const loadAnalytics = async (f = from, t = to) => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<typeof analytics>(`/api/accounting/analytics?from=${f}&to=${t}`);
      setAnalytics(res);
      setProdPage(1);
      if (res?.goj_per_coil) setGojPerCoil(res.goj_per_coil);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  const applyAnalyticsPreset = (preset: 'today' | '7d' | 'month' | 'last_month' | 'year') => {
    setRangePreset(preset);
    const now = new Date();
    const tStr = now.toISOString().slice(0, 10);
    let fStr = tStr;
    let endStr = tStr;
    if (preset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      fStr = d.toISOString().slice(0, 10);
    } else if (preset === 'month') {
      fStr = tStr.slice(0, 8) + '01';
    } else if (preset === 'last_month') {
      const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastPrev = new Date(firstThis.getTime() - 86400000);
      const firstPrev = new Date(lastPrev.getFullYear(), lastPrev.getMonth(), 1);
      fStr = firstPrev.toISOString().slice(0, 10);
      endStr = lastPrev.toISOString().slice(0, 10);
    } else if (preset === 'year') {
      fStr = `${now.getFullYear()}-01-01`;
    }
    setFrom(fStr);
    setTo(endStr);
    loadAnalytics(fStr, endStr);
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
    if (tab === 'product_ledger') {
      if (variants.length === 0) {
        api<{ items: typeof variants }>('/api/catalog/variants').then((r) => setVariants(r.items || [])).catch(() => {});
      }
      if (!analytics) {
        api<typeof analytics>(`/api/accounting/analytics?from=${today.slice(0, 4)}-01-01&to=${today}`)
          .then((r) => setAnalytics(r))
          .catch(() => {});
      }
    }
  }, [tab]);

  useEffect(() => {
    if (tab === 'product_ledger' && selVariantId) {
      setLedgerLoading(true);
      setMoveKindFilter('all');
      setMoveDatePreset('all');
      setMoveSearch('');
      api<{ items: typeof moves; goj_per_coil?: number; product?: typeof ledgerProduct }>(`/api/accounting/product-ledger/${selVariantId}`)
        .then((r) => {
          setMoves(r.items || []);
          setLedgerProduct(r.product || null);
          setMovePage(1);
          if (r.goj_per_coil) setGojPerCoil(r.goj_per_coil);
        })
        .catch(() => {
          setMoves([]);
          setLedgerProduct(null);
        })
        .finally(() => setLedgerLoading(false));
    } else if (!selVariantId) {
      setMoves([]);
      setLedgerProduct(null);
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
    else if (tab === 'product_ledger' && selVariantId) {
      const cur = selVariantId;
      setSelVariantId('');
      setTimeout(() => setSelVariantId(cur), 10);
    }
  };

  // Performance summary KPIs
  const perfTotals = useMemo(() => {
    const rows = perf?.rows || [];
    const sales = rows.reduce((s, r) => s + Number(r.net_sales || 0), 0);
    const gross = rows.reduce((s, r) => s + Number(r.gross_profit || 0), 0);
    const exp = rows.reduce((s, r) => s + Number(r.expenses || 0), 0);
    const net = rows.reduce((s, r) => s + Number(r.net_profit || 0), 0);
    return {
      sales,
      gross,
      gmPct: sales > 0.005 ? Math.round((gross / sales) * 1000) / 10 : 0,
      exp,
      net,
      nmPct: sales > 0.005 ? Math.round((net / sales) * 1000) / 10 : 0,
    };
  }, [perf]);

  const topProducts = analytics?.top_products || [];
  const filteredTopProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    const list = q
      ? topProducts.filter((p) => `${p.product_name} ${p.variant_name}`.toLowerCase().includes(q))
      : [...topProducts];
    return list.sort((a, b) => {
      if (prodSort === 'profit') return Number(b.profit || 0) - Number(a.profit || 0);
      if (prodSort === 'qty') return Number(b.qty_sold || 0) - Number(a.qty_sold || 0);
      return Number(b.revenue || 0) - Number(a.revenue || 0);
    });
  }, [topProducts, prodSearch, prodSort]);
  const prodTotalPages = Math.max(1, Math.ceil(filteredTopProducts.length / prodPerPage));
  const safeProdPage = Math.min(prodPage, prodTotalPages);
  const pagedTopProducts = filteredTopProducts.slice((safeProdPage - 1) * prodPerPage, safeProdPage * prodPerPage);

  const thirtyDaysAgo = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  }, []);
  const monthPrefix = today.slice(0, 7);

  const filteredMoves = useMemo(() => {
    const q = moveSearch.trim().toLowerCase();
    return moves.filter((mv) => {
      if (moveKindFilter !== 'all' && mv.kind !== moveKindFilter) return false;
      if (moveDatePreset === 'month' && !mv.date.startsWith(monthPrefix)) return false;
      if (moveDatePreset === '30d' && mv.date < thirtyDaysAgo) return false;
      if (!q) return true;
      return `${mv.date} ${mv.type} ${mv.ref} ${mv.party}`.toLowerCase().includes(q);
    });
  }, [moves, moveKindFilter, moveDatePreset, moveSearch, monthPrefix, thirtyDaysAgo]);
  const moveTotalPages = Math.max(1, Math.ceil(filteredMoves.length / movePerPage));
  const safeMovePage = Math.min(movePage, moveTotalPages);
  const pagedMoves = filteredMoves.slice((safeMovePage - 1) * movePerPage, safeMovePage * movePerPage);

  // Quick-Pick Suggestions for Product History (Top Sellers + Low Stock)
  const quickTopPicks = useMemo(() => topProducts.filter((p) => p.variant_id).slice(0, 6), [topProducts]);
  const quickLowStock = useMemo(
    () =>
      variants
        .filter((v) => Number(v.stock_qty || 0) <= Math.max(0, Number(v.reorder_qty ?? 3)))
        .slice(0, 6),
    [variants]
  );

  // Opening stock search + pagination
  const openStockItems = useMemo(() => {
    const list = opening?.stock_items || [];
    const q = openSearch.trim().toLowerCase();
    return q ? list.filter((it) => `${it.product_name} ${it.variant_name}`.toLowerCase().includes(q)) : list;
  }, [opening, openSearch]);
  const openTotalPages = Math.max(1, Math.ceil(openStockItems.length / openPerPage));
  const safeOpenPage = Math.min(openPage, openTotalPages);
  const pagedOpenStock = openStockItems.slice((safeOpenPage - 1) * openPerPage, safeOpenPage * openPerPage);

  const exportTopProductsCsv = () => {
    if (!filteredTopProducts.length) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      'product,variant,qty_sold,unit,revenue,profit,stock_left',
      ...filteredTopProducts.map((p) =>
        [
          esc(p.product_name),
          esc(p.variant_name),
          Number(p.qty_sold).toFixed(3),
          esc(p.unit || 'Pcs'),
          Number(p.revenue).toFixed(2),
          Number(p.profit).toFixed(2),
          Number(p.stock_qty).toFixed(3),
        ].join(',')
      ),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `top_products_${from}_to_${to}.csv`;
    a.click();
  };

  const exportMovesCsv = () => {
    if (!filteredMoves.length) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      'date,type,ref,party,qty_in,qty_out,unit,running_balance,rate,total,profit',
      ...filteredMoves.map((mv) =>
        [
          mv.date,
          mv.type,
          esc(mv.ref),
          esc(mv.party),
          mv.qty_in,
          mv.qty_out,
          esc(mv.unit || ''),
          mv.running_balance ?? '',
          Number(mv.unit_cost || 0).toFixed(2),
          Number(mv.total || 0).toFixed(2),
          mv.profit !== null && mv.profit !== undefined ? Number(mv.profit).toFixed(2) : '',
        ].join(',')
      ),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `product_history_${selVariantId}_${today}.csv`;
    a.click();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Reports &amp; Insights</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track monthly profit, top sellers, individual product stock history &amp; opening balances
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link
            to="/cash?view=profit"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-xs font-semibold transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Cash Book &amp; P&amp;L</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-slate-400" />
            <span>Print</span>
          </button>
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
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')}>✕</button>
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')}>✕</button>
        </div>
      )}

      {/* Friendly Plain-English Pill Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1 print:hidden">
        {reportTabs.map((t) => {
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

      {/* ================================================================= */}
      {/* TAB 0: CORPORATE MONTHLY / PERIOD FINANCIAL STATEMENT             */}
      {/* ================================================================= */}
      {tab === 'monthly_statement' && <MonthlyStatementPanel privacyMode={privacyMode} />}

      {/* ================================================================= */}
      {/* TAB 1: PROFIT & GROWTH (1-Click Pills + Visual Chart + Plain Table) */}
      {/* ================================================================= */}
      {tab === 'performance' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                {(
                  [
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'yearly', label: 'Yearly' },
                  ] as const
                ).map((md) => (
                  <button
                    key={md.id}
                    type="button"
                    onClick={() => {
                      setPerfMode(md.id);
                      loadPerformance(md.id, perfYear);
                    }}
                    className={`px-3 py-1 rounded-lg font-semibold transition ${
                      perfMode === md.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {md.label}
                  </button>
                ))}
              </div>
              {perfMode === 'monthly' && (
                <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                  {yearChoices.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setPerfYear(yr);
                        loadPerformance('monthly', yr);
                      }}
                      className={`px-3 py-1 rounded-lg font-semibold transition ${
                        perfYear === yr ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {perf && perf.rows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const cols = ['period', 'net_sales', 'cogs', 'gross_profit', 'gross_margin', 'expenses', 'net_profit', 'net_margin', 'growth_pct'];
                  const csv = [cols.join(','), ...perf.rows.map((r) => cols.map((c) => r[c as keyof typeof r] ?? '').join(','))].join('\n');
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
                  a.download = `profit_growth_${perfMode}_${perfYear}.csv`;
                  a.click();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            )}
          </div>

          {/* 4 KPI Summary Cards */}
          {perf && perf.rows.length > 0 && (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 tabular-nums">
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                <div className="text-[11px] font-semibold text-slate-400">Total Net Sales</div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">{m(perfTotals.sales)}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {perf.rows.length} active {perfMode === 'monthly' ? 'month' : 'year'}{perf.rows.length === 1 ? '' : 's'}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                <div className="text-[11px] font-semibold text-slate-400">Gross Profit</div>
                <div className="text-xl font-extrabold text-emerald-600 mt-1">{m(perfTotals.gross)}</div>
                <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">{perfTotals.gmPct}% gross margin</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                <div className="text-[11px] font-semibold text-slate-400">Operating Expenses</div>
                <div className="text-xl font-extrabold text-rose-600 mt-1">{m(perfTotals.exp)}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Rent, tea, bills &amp; salary</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                <div className="text-[11px] font-semibold text-slate-400">Net Profit</div>
                <div className={`text-xl font-extrabold mt-1 ${perfTotals.net >= 0 ? 'text-indigo-600' : 'text-rose-600'}`}>
                  {mSigned(perfTotals.net)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{perfTotals.nmPct}% net margin</div>
              </div>
            </div>
          )}

          {/* Clean Visual Sales vs Gross Profit Bar Strip */}
          {perf && perf.rows.length > 0 && (() => {
            const maxVal = Math.max(1, ...perf.rows.map((r) => Math.max(r.net_sales, r.gross_profit, r.expenses)));
            return (
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {perfMode === 'monthly' ? `Sales vs. Profit (${perfYear})` : 'Yearly Sales vs. Profit'}
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> Net Sales</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Gross Profit</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-400" /> Expenses</span>
                  </div>
                </div>
                <div className="space-y-3 pt-1">
                  {perf.rows.map((r) => (
                    <div key={r.period} className="grid grid-cols-12 items-center gap-3 text-xs tabular-nums">
                      <div className="col-span-3 sm:col-span-2 font-bold text-slate-700 whitespace-nowrap">
                        {formatPeriodLabel(r.period)}
                      </div>
                      <div className="col-span-9 sm:col-span-7 space-y-1">
                        <div className="h-2.5 bg-[#f4f5fb] rounded-full overflow-hidden">
                          <div
                            style={{ width: `${Math.max(3, (r.net_sales / maxVal) * 100)}%` }}
                            className="h-full bg-indigo-500 rounded-full"
                            title={`Net Sales: ${m(r.net_sales)}`}
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <div className="h-1.5 bg-emerald-500 rounded-full" style={{ width: `${Math.max(2, (Math.max(0, r.gross_profit) / maxVal) * 100)}%` }} title={`Gross Profit: ${m(r.gross_profit)}`} />
                          {r.expenses > 0 && (
                            <div className="h-1.5 bg-rose-400 rounded-full" style={{ width: `${Math.max(2, (r.expenses / maxVal) * 100)}%` }} title={`Expenses: ${m(r.expenses)}`} />
                          )}
                        </div>
                      </div>
                      <div className="col-span-12 sm:col-span-3 flex sm:justify-end items-center gap-2">
                        <span className="font-bold text-slate-900">{m(r.net_sales)}</span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold ${r.net_profit >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>
                          Net {mSigned(r.net_profit)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {perf && (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-3 py-3 text-right">Net Sales</th>
                    <th className="px-3 py-3 text-right">Product Cost</th>
                    <th className="px-3 py-3 text-right">Gross Profit</th>
                    <th className="px-3 py-3 text-right">Margin</th>
                    <th className="px-3 py-3 text-right">Expenses</th>
                    <th className="px-3 py-3 text-right">Net Profit</th>
                    <th className="px-5 py-3 text-right">Growth</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {perf.rows.map((r) => (
                    <tr key={r.period} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 font-bold text-slate-800 whitespace-nowrap">{formatPeriodLabel(r.period)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-900">{m(r.net_sales)}</td>
                      <td className="px-3 py-3 text-right text-slate-500">{m(r.cogs)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-600">{m(r.gross_profit)}</td>
                      <td className="px-3 py-3 text-right text-slate-600">{r.gross_margin}%</td>
                      <td className="px-3 py-3 text-right text-rose-500">{m(r.expenses)}</td>
                      <td className={`px-3 py-3 text-right font-extrabold ${r.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {mSigned(r.net_profit)}
                      </td>
                      <td className={`px-5 py-3 text-right font-semibold text-xs ${r.growth_pct === null ? 'text-slate-400' : r.growth_pct >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {r.growth_pct === null ? '—' : `${r.growth_pct >= 0 ? '↑' : '↓'} ${Math.abs(r.growth_pct)}%`}
                      </td>
                    </tr>
                  ))}
                  {perf.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-400">
                        No sales recorded for {perfMode === 'monthly' ? perfYear : 'this period'}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: SALES ANALYTICS (Simple KPIs + Top 5 Breakdown + Products)  */}
      {/* ================================================================= */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-end justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-end gap-3">
              <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: '7d', label: '7D' },
                    { id: 'month', label: 'This Month' },
                    { id: 'last_month', label: 'Last Month' },
                    { id: 'year', label: 'This Year' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyAnalyticsPreset(p.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                      rangePreset === p.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex items-end gap-2">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-400 mb-0.5">From</label>
                  <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setRangePreset('custom'); }} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-400 mb-0.5">To</label>
                  <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setRangePreset('custom'); }} className={inputCls} />
                </div>
                <button
                  type="button"
                  onClick={() => loadAnalytics()}
                  className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
                >
                  Apply
                </button>
              </div>
            </div>
            {topProducts.length > 0 && (
              <button
                type="button"
                onClick={exportTopProductsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            )}
          </div>

          {analytics && (() => {
            const sum = analytics.summary || {
              total_sales: topProducts.reduce((s, p) => s + Number(p.revenue || 0), 0),
              total_profit: topProducts.reduce((s, p) => s + Number(p.profit || 0), 0),
              margin_pct: 0,
              memo_count: 0,
              avg_bill: 0,
              unique_customers: 0,
            };
            const bestProd = topProducts[0];
            const breakdownRows =
              breakdownTab === 'brands'
                ? analytics.top_brands.map((r) => ({ name: r.name, sub: `${+(Number(r.qty_sold || 0)).toFixed(2)} sold`, revenue: r.revenue, profit: r.profit }))
                : breakdownTab === 'categories'
                ? analytics.top_categories.map((r) => ({ name: r.name, sub: `${+(Number(r.qty_sold || 0)).toFixed(2)} sold`, revenue: r.revenue, profit: r.profit }))
                : (analytics.top_customers || []).map((r) => ({ name: r.name, sub: `${r.memo_count} memo${r.memo_count === 1 ? '' : 's'}`, revenue: r.revenue, profit: r.profit }));
            const totalBreakdownRev = Math.max(1, breakdownRows.reduce((s, r) => s + Number(r.revenue || 0), 0));
            const maxBreakdownRev = Math.max(1, ...breakdownRows.map((r) => Number(r.revenue || 0)));
            const visibleBreakdown = showAllBreakdown ? breakdownRows : breakdownRows.slice(0, 5);
            const barGrad =
              breakdownTab === 'brands'
                ? 'from-indigo-500 to-violet-400'
                : breakdownTab === 'categories'
                ? 'from-emerald-500 to-teal-400'
                : 'from-amber-500 to-orange-400';

            return (
              <div className="space-y-5">
                <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 tabular-nums">
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Sales Revenue</div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">{m(sum.total_sales)}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{sum.memo_count} memo{sum.memo_count === 1 ? '' : 's'}</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Gross Profit</div>
                    <div className="text-xl font-extrabold text-emerald-600 mt-1">{m(sum.total_profit)}</div>
                    <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">{sum.margin_pct}% avg margin</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Avg. Memo Value</div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">{m(sum.avg_bill)}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{sum.unique_customers} customer{sum.unique_customers === 1 ? '' : 's'}</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 text-amber-500" /> Best Seller
                    </div>
                    <div className="text-sm font-extrabold text-indigo-600 mt-1.5 truncate" title={bestProd ? `${bestProd.product_name} ${bestProd.variant_name}` : ''}>
                      {bestProd ? bestProd.product_name : '—'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {bestProd ? `${m(bestProd.revenue)} · +${m(bestProd.profit)}` : 'No sales in range'}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1 text-xs">
                      {(
                        [
                          { id: 'brands', label: `Companies (${analytics.top_brands.length})` },
                          { id: 'categories', label: `Categories (${analytics.top_categories.length})` },
                          { id: 'customers', label: `Top Customers (${(analytics.top_customers || []).length})` },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setBreakdownTab(t.id);
                            setShowAllBreakdown(false);
                          }}
                          className={`px-3 py-1 rounded-lg font-semibold transition ${
                            breakdownTab === t.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    {breakdownRows.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllBreakdown((v) => !v)}
                        className="text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        {showAllBreakdown ? 'Show Top 5' : `Show All (${breakdownRows.length})`}
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {visibleBreakdown.map((r, idx) => {
                      const sharePct = Math.round((Number(r.revenue || 0) / totalBreakdownRev) * 100);
                      const margin = Number(r.revenue || 0) > 0.005 ? Math.round((Number(r.profit || 0) / Number(r.revenue || 0)) * 1000) / 10 : 0;
                      return (
                        <div key={`${r.name}-${idx}`} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs tabular-nums gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-md bg-[#f4f5fb] text-slate-500 font-bold text-[10.5px] flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="font-semibold text-slate-800 truncate">{r.name}</span>
                              <span className="text-[11px] text-slate-400 shrink-0">{r.sub}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-slate-400 hidden sm:inline">{sharePct}%</span>
                              <span className="font-bold text-slate-900">{m(r.revenue)}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold text-[10.5px]">
                                +{m(r.profit)} ({margin}%)
                              </span>
                            </div>
                          </div>
                          <div className="w-full h-1.5 bg-[#f4f5fb] rounded-full overflow-hidden">
                            <div
                              style={{ width: `${Math.max(4, (Number(r.revenue || 0) / maxBreakdownRev) * 100)}%` }}
                              className={`h-full bg-gradient-to-r ${barGrad} rounded-full`}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {visibleBreakdown.length === 0 && (
                      <div className="text-xs text-slate-400 py-6 text-center">No sales recorded in this date range.</div>
                    )}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <span className="font-bold text-slate-900 text-sm">Best-Selling Products ({filteredTopProducts.length})</span>
                      <span className="text-[11px] text-slate-400 ml-2 hidden sm:inline">Click any product to view its stock history</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 print:hidden">
                      <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-[11px]">
                        {(
                          [
                            { id: 'revenue', label: 'By Sales' },
                            { id: 'profit', label: 'By Profit' },
                            { id: 'qty', label: 'By Qty' },
                          ] as const
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => { setProdSort(s.id); setProdPage(1); }}
                            className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                              prodSort === s.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Filter product..."
                          value={prodSearch}
                          onChange={(e) => { setProdSearch(e.target.value); setProdPage(1); }}
                          className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-44 focus:outline-none focus:bg-white focus:border-indigo-400"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px] text-left">
                      <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                        <tr>
                          <th className="px-5 py-3 w-10">#</th>
                          <th className="px-3 py-3">Product</th>
                          <th className="px-3 py-3 text-right">Qty Sold</th>
                          <th className="px-3 py-3 text-right">Sales</th>
                          <th className="px-3 py-3 text-right">Profit</th>
                          <th className="px-5 py-3 text-right">Stock Left</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                        {pagedTopProducts.map((p, i) => {
                          const rank = (safeProdPage - 1) * prodPerPage + i + 1;
                          const margin = Number(p.revenue || 0) > 0.005 ? Math.round((Number(p.profit || 0) / Number(p.revenue || 0)) * 1000) / 10 : 0;
                          const isLowStock = Number(p.stock_qty || 0) <= Math.max(0, Number(p.reorder_qty ?? 5));
                          return (
                            <tr key={`${p.product_name}-${p.variant_name}-${rank}`} className="hover:bg-[#f8f9fc]">
                              <td className="px-5 py-3 text-xs text-slate-400 font-semibold">{rank}</td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (p.variant_id) {
                                      setSelVariantId(String(p.variant_id));
                                      setTab('product_ledger');
                                    }
                                  }}
                                  className="text-left group inline-flex items-center gap-1.5"
                                  title="Open Product History"
                                >
                                  <div>
                                    <div className="font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors flex items-center gap-1">
                                      <span>{p.product_name}</span>
                                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-500 transition-colors" />
                                    </div>
                                    {p.variant_name && p.variant_name !== 'Standard' && (
                                      <div className="text-[11px] text-slate-400">{p.variant_name}</div>
                                    )}
                                  </div>
                                </button>
                              </td>
                              <td className="px-3 py-3 text-right text-slate-700">
                                {formatStockQty(p.qty_sold, p.unit, analytics.goj_per_coil || gojPerCoil)}
                              </td>
                              <td className="px-3 py-3 text-right font-bold text-slate-900">{m(p.revenue)}</td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                <span className="text-emerald-600 font-semibold">+{m(p.profit)}</span>
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                  {margin}%
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${
                                    Number(p.stock_qty || 0) <= 0
                                      ? 'bg-rose-50 text-rose-600'
                                      : isLowStock
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {formatStockQty(p.stock_qty, p.unit, analytics.goj_per_coil || gojPerCoil)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        {pagedTopProducts.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">No product sales match this filter.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {filteredTopProducts.length > 0 && (
                    <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 print:hidden">
                      <div className="flex items-center gap-2">
                        <span>Rows</span>
                        <select value={prodPerPage} onChange={(e) => { setProdPerPage(Number(e.target.value)); setProdPage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                        </select>
                        <span>Showing {(safeProdPage - 1) * prodPerPage + 1}–{Math.min(safeProdPage * prodPerPage, filteredTopProducts.length)} of {filteredTopProducts.length}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" disabled={safeProdPage <= 1} onClick={() => setProdPage(Math.max(1, safeProdPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                        <span className="px-2 font-semibold text-slate-700">{safeProdPage} / {prodTotalPages}</span>
                        <button type="button" disabled={safeProdPage >= prodTotalPages} onClick={() => setProdPage(Math.min(prodTotalPages, safeProdPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: PRODUCT HISTORY (Quick Picks + 4 KPIs + Date/Type Filters)  */}
      {/* ================================================================= */}
      {tab === 'product_ledger' && (() => {
        const baseUnit = ledgerProduct?.unit || variants.find((v) => String(v.id) === selVariantId)?.unit || 'Pcs';
        const kindCounts = {
          opening: moves.filter((x) => x.kind === 'opening').length,
          purchase: moves.filter((x) => x.kind === 'purchase').length,
          sale: moves.filter((x) => x.kind === 'sale').length,
          return: moves.filter((x) => x.kind === 'return').length,
          adjust: moves.filter((x) => x.kind === 'adjust').length,
        };
        const formatQtyWithUnit = (q: number, u = baseUnit) =>
          `${formatStockQty(q, u, gojPerCoil)}${!isCoilUnit(u) ? ` ${u}` : ''}`;

        return (
          <div className="space-y-4">
            {/* Search & Quick Actions Bar */}
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[260px]">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Find Product</label>
                  <ProductSearchSelect
                    variants={variants}
                    value={selVariantId}
                    onChange={setSelVariantId}
                    placeholder="Type product name, company, or SKU..."
                    showStock
                    gojPerCoil={gojPerCoil}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {ledgerProduct && (
                    <Link
                      to="/products"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-slate-700 hover:text-indigo-600 transition"
                    >
                      Products &amp; Stock <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                  {filteredMoves.length > 0 && (
                    <button
                      type="button"
                      onClick={exportMovesCsv}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-500" /> Export CSV
                    </button>
                  )}
                </div>
              </div>

              {/* 1-Click Quick-Pick Chips (when no product selected — zero blank-page friction!) */}
              {!selVariantId && (quickTopPicks.length > 0 || quickLowStock.length > 0) && (
                <div className="pt-2 border-t border-[#f1f3f9] grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {quickTopPicks.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-indigo-500" /> Fast-Moving Products (1-Click Inspect)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickTopPicks.map((p) => (
                          <button
                            key={p.variant_id}
                            type="button"
                            onClick={() => setSelVariantId(String(p.variant_id))}
                            className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] hover:bg-indigo-50 border border-[#eceef5] hover:border-indigo-200 text-xs font-semibold text-slate-700 hover:text-indigo-700 transition"
                          >
                            {p.product_name}
                            <span className="ml-1.5 text-[10.5px] font-normal text-slate-400">
                              ({formatStockQty(p.stock_qty, p.unit, gojPerCoil)} left)
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {quickLowStock.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-500" /> Low / Out of Stock Products
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickLowStock.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelVariantId(String(v.id))}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-50/60 hover:bg-amber-100/80 border border-amber-200/70 text-xs font-semibold text-amber-900 transition"
                          >
                            {v.product_en}
                            <span className="ml-1.5 text-[10.5px] font-bold text-rose-600">
                              {formatStockQty(v.stock_qty, v.unit, gojPerCoil)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4 Clean Product Summary KPI Cards */}
            {ledgerProduct && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900">{ledgerProduct.name}</span>
                    {ledgerProduct.variant && ledgerProduct.variant !== 'Standard' && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#f4f5fb] text-slate-600 text-[11px] font-semibold">
                        {ledgerProduct.variant}
                      </span>
                    )}
                    {ledgerProduct.brand && (
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 text-[11px] font-semibold">
                        {ledgerProduct.brand}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelVariantId('')}
                    className="text-xs font-semibold text-slate-400 hover:text-indigo-600 print:hidden"
                  >
                    ← Pick another product
                  </button>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 tabular-nums">
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Current Stock</div>
                    <div
                      className={`text-xl font-extrabold mt-1 ${
                        ledgerProduct.stock_qty <= 0
                          ? 'text-rose-600'
                          : ledgerProduct.stock_qty <= ledgerProduct.reorder_qty
                          ? 'text-amber-600'
                          : 'text-indigo-600'
                      }`}
                    >
                      {formatQtyWithUnit(ledgerProduct.stock_qty, ledgerProduct.unit)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Stock Value: {m(ledgerProduct.stock_value)}</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Total Stock In</div>
                    <div className="text-xl font-extrabold text-emerald-600 mt-1">
                      +{formatQtyWithUnit(ledgerProduct.total_in_qty, ledgerProduct.unit)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Purchased: {m(ledgerProduct.total_purchased_val)}</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">Total Stock Out</div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">
                      −{formatQtyWithUnit(ledgerProduct.total_out_qty, ledgerProduct.unit)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Sales: {m(ledgerProduct.total_sales_val)}</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
                    <div className="text-[11px] font-semibold text-slate-400">WAC &amp; Total Profit</div>
                    <div className={`text-xl font-extrabold mt-1 ${ledgerProduct.total_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {ledgerProduct.total_profit >= 0 ? `+${m(ledgerProduct.total_profit)}` : mSigned(ledgerProduct.total_profit)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Cost {m(ledgerProduct.cost_wac)} · Sale {m(ledgerProduct.sell_price)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selVariantId && (
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2.5 print:hidden">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1 text-[11px]">
                      {(
                        [
                          { id: 'all', label: `All (${moves.length})` },
                          ...(kindCounts.opening > 0 ? [{ id: 'opening' as const, label: `Opening (${kindCounts.opening})` }] : []),
                          { id: 'purchase', label: `Purchase (${kindCounts.purchase})` },
                          { id: 'sale', label: `Sale (${kindCounts.sale})` },
                          ...(kindCounts.return > 0 ? [{ id: 'return' as const, label: `Return (${kindCounts.return})` }] : []),
                          ...(kindCounts.adjust > 0 ? [{ id: 'adjust' as const, label: `Adjust (${kindCounts.adjust})` }] : []),
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => { setMoveKindFilter(f.id); setMovePage(1); }}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                            moveKindFilter === f.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1 text-[11px]">
                      {(
                        [
                          { id: 'all', label: 'All Time' },
                          { id: 'month', label: 'This Month' },
                          { id: '30d', label: 'Last 30D' },
                        ] as const
                      ).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => { setMoveDatePreset(d.id); setMovePage(1); }}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                            moveDatePreset === d.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search memo, party, date..."
                      value={moveSearch}
                      onChange={(e) => { setMoveSearch(e.target.value); setMovePage(1); }}
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-48 focus:outline-none focus:bg-white focus:border-indigo-400"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                      <tr>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-3 py-3">Type</th>
                        <th className="px-3 py-3">Memo / Party</th>
                        <th className="px-3 py-3 text-right">In (+)</th>
                        <th className="px-3 py-3 text-right">Out (−)</th>
                        <th className="px-3 py-3 text-right">Balance</th>
                        <th className="px-3 py-3 text-right">Rate (৳)</th>
                        <th className="px-5 py-3 text-right">Total (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {pagedMoves.map((mv, idx) => {
                        const badgeCls =
                          mv.kind === 'purchase'
                            ? 'bg-indigo-50 text-indigo-600'
                            : mv.kind === 'sale'
                            ? 'bg-emerald-50 text-emerald-700'
                            : mv.kind === 'return'
                            ? 'bg-amber-50 text-amber-700'
                            : mv.kind === 'adjust'
                            ? 'bg-purple-50 text-purple-700'
                            : 'bg-slate-100 text-slate-600';
                        const bal = Number(mv.running_balance ?? 0);
                        return (
                          <tr key={`${mv.date}-${mv.ref}-${idx}`} className="hover:bg-[#f8f9fc]">
                            <td className="px-5 py-3 text-slate-500 text-xs font-mono whitespace-nowrap">{mv.date}</td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold ${badgeCls}`}>
                                {mv.type}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-semibold text-slate-800">{mv.ref}</div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[220px]" title={mv.party}>
                                {mv.party}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-semibold text-emerald-600 whitespace-nowrap">
                              {mv.qty_in > 0 ? `+${formatQtyWithUnit(mv.qty_in, mv.unit || baseUnit)}` : '—'}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold text-rose-500 whitespace-nowrap">
                              {mv.qty_out > 0 ? `−${formatQtyWithUnit(mv.qty_out, mv.unit || baseUnit)}` : '—'}
                            </td>
                            <td className={`px-3 py-3 text-right font-bold whitespace-nowrap ${bal < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                              {formatQtyWithUnit(bal, baseUnit)}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-600 whitespace-nowrap">{m(mv.unit_cost)}</td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                              <div className="font-bold text-slate-900">{m(mv.total)}</div>
                              {mv.profit !== null && mv.profit !== undefined && (
                                <div className={`text-[10.5px] font-semibold ${mv.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {mv.profit >= 0 ? `+${m(mv.profit)}` : mSigned(mv.profit)}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {(ledgerLoading || pagedMoves.length === 0) && (
                        <tr>
                          <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-400">
                            {ledgerLoading ? 'Loading product history...' : 'No movements match this filter.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredMoves.length > 0 && (
                  <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 print:hidden">
                    <div className="flex items-center gap-2">
                      <span>Rows</span>
                      <select value={movePerPage} onChange={(e) => { setMovePerPage(Number(e.target.value)); setMovePage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                        <option value={10}>10</option>
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                      </select>
                      <span>Showing {(safeMovePage - 1) * movePerPage + 1}–{Math.min(safeMovePage * movePerPage, filteredMoves.length)} of {filteredMoves.length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeMovePage <= 1} onClick={() => setMovePage(Math.max(1, safeMovePage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeMovePage} / {moveTotalPages}</span>
                      <button type="button" disabled={safeMovePage >= moveTotalPages} onClick={() => setMovePage(Math.min(moveTotalPages, safeMovePage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* TAB 4: OPENING CHECK (Interactive Cards + Searchable Breakdowns)   */}
      {/* ================================================================= */}
      {tab === 'opening' && opening && (
        <div className="space-y-5">
          <div
            className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              opening.totals.is_balanced ? 'bg-emerald-50/70 border-emerald-200/80' : 'bg-amber-50/70 border-amber-200/80'
            }`}
          >
            <div className="flex items-center gap-3">
              {opening.totals.is_balanced ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              )}
              <div>
                <div className="font-bold text-sm text-slate-900">
                  {opening.opening_entry
                    ? `Opening Locked (${opening.opening_entry.voucher_no} on ${opening.opening_entry.date})`
                    : opening.totals.is_balanced
                    ? 'Opening Balances Match (Assets − Liabilities = Capital)'
                    : `Opening Difference: ${m(opening.totals.difference)}`}
                </div>
                <div className="text-xs text-slate-600 tabular-nums mt-0.5">
                  Assets {m(opening.totals.total_assets)} − Supplier Dues {m(opening.totals.total_liabilities)} = Net Worth {m(opening.totals.net_worth)} · Opening Capital {m(opening.totals.opening_capital)}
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

          {/* Clickable Summary Cards -> switch breakdown table below! */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            {[
              { id: 'stock' as const, label: 'Opening Stock', val: m(opening.totals.stock), cls: 'text-slate-900' },
              { id: 'accounts' as const, label: 'Cash & MFS', val: m(opening.totals.cash_mfs), cls: 'text-slate-900' },
              { id: 'customers' as const, label: 'Customer Dues', val: m(opening.totals.customer_dues), cls: 'text-slate-900' },
              { id: 'fixed' as const, label: 'Fixed Assets', val: m(opening.totals.fixed_assets), cls: 'text-slate-900' },
              { id: 'suppliers' as const, label: 'Supplier Dues', val: m(opening.totals.total_liabilities), cls: 'text-rose-600' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => { setOpenSection(c.id); setOpenPage(1); }}
                className={`text-left bg-white p-4 rounded-2xl border transition ${
                  openSection === c.id ? 'border-indigo-400 ring-2 ring-indigo-500/15' : 'border-[#eef0f6] hover:border-indigo-200'
                }`}
              >
                <div className="text-[11px] font-medium text-slate-400">{c.label}</div>
                <div className={`text-base font-extrabold mt-1 ${c.cls}`}>{c.val}</div>
              </button>
            ))}
            <div className="bg-white p-4 rounded-2xl border border-[#eef0f6]">
              <div className="text-[11px] font-medium text-slate-400">Opening Capital</div>
              <div className="text-base font-extrabold text-emerald-600 mt-1">{m(opening.totals.opening_capital)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1 text-[11px]">
                {(
                  [
                    { id: 'stock', label: `Stock (${opening.stock_items.length})` },
                    { id: 'accounts', label: `Cash & MFS (${opening.accounts.length})` },
                    { id: 'customers', label: `Customers (${opening.customers.length})` },
                    { id: 'suppliers', label: `Suppliers (${opening.suppliers.length})` },
                    { id: 'fixed', label: `Fixed Assets (${opening.fixed_assets.length})` },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setOpenSection(s.id); setOpenPage(1); }}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                      openSection === s.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {openSection === 'stock' && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search opening stock..."
                    value={openSearch}
                    onChange={(e) => { setOpenSearch(e.target.value); setOpenPage(1); }}
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-48 focus:outline-none focus:bg-white focus:border-indigo-400"
                  />
                </div>
              )}
            </div>

            {openSection === 'stock' && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                      <tr>
                        <th className="px-5 py-3">Product</th>
                        <th className="px-3 py-3">Variant</th>
                        <th className="px-3 py-3 text-right">Qty</th>
                        <th className="px-3 py-3 text-right">Unit Cost</th>
                        <th className="px-5 py-3 text-right">Total Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {pagedOpenStock.map((it) => (
                        <tr key={it.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-5 py-2.5 font-semibold text-slate-800">{it.product_name}</td>
                          <td className="px-3 py-2.5 text-slate-500 text-xs">{it.variant_name}</td>
                          <td className="px-3 py-2.5 text-right">{formatStockQty(it.qty, it.unit, gojPerCoil)}</td>
                          <td className="px-3 py-2.5 text-right">{m(it.unit_cost)}</td>
                          <td className="px-5 py-2.5 text-right font-bold text-slate-900">{m(it.value)}</td>
                        </tr>
                      ))}
                      {pagedOpenStock.length === 0 && (
                        <tr><td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-400">No matching opening stock items.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {openStockItems.length > 0 && (
                  <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 print:hidden">
                    <div className="flex items-center gap-2">
                      <span>Rows</span>
                      <select value={openPerPage} onChange={(e) => { setOpenPerPage(Number(e.target.value)); setOpenPage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                        <option value={10}>10</option>
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                      </select>
                      <span>Showing {(safeOpenPage - 1) * openPerPage + 1}–{Math.min(safeOpenPage * openPerPage, openStockItems.length)} of {openStockItems.length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeOpenPage <= 1} onClick={() => setOpenPage(Math.max(1, safeOpenPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeOpenPage} / {openTotalPages}</span>
                      <button type="button" disabled={safeOpenPage >= openTotalPages} onClick={() => setOpenPage(Math.min(openTotalPages, safeOpenPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}
              </>
            )}

            {openSection === 'accounts' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr><th className="px-5 py-3">Account</th><th className="px-3 py-3">Type</th><th className="px-5 py-3 text-right">Balance</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {opening.accounts.map((a) => (
                      <tr key={a.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-2.5 font-semibold text-slate-800">{a.name}</td>
                        <td className="px-3 py-2.5 text-xs uppercase text-slate-500">{a.type}</td>
                        <td className="px-5 py-2.5 text-right font-bold text-slate-900">{m(a.opening_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {openSection === 'customers' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr><th className="px-5 py-3">Customer</th><th className="px-5 py-3 text-right">Opening Due</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {opening.customers.map((c) => (
                      <tr key={c.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-2.5 font-semibold text-slate-800">{c.name}</td>
                        <td className="px-5 py-2.5 text-right font-bold text-slate-900">{m(c.opening_due)}</td>
                      </tr>
                    ))}
                    {opening.customers.length === 0 && (
                      <tr><td colSpan={2} className="px-5 py-8 text-center text-xs text-slate-400">No opening customer dues.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {openSection === 'suppliers' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr><th className="px-5 py-3">Supplier</th><th className="px-5 py-3 text-right">Opening Due</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {opening.suppliers.map((s) => (
                      <tr key={s.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-2.5 font-semibold text-slate-800">{s.name}</td>
                        <td className="px-5 py-2.5 text-right font-bold text-rose-600">{m(s.opening_due)}</td>
                      </tr>
                    ))}
                    {opening.suppliers.length === 0 && (
                      <tr><td colSpan={2} className="px-5 py-8 text-center text-xs text-slate-400">No opening supplier dues.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {openSection === 'fixed' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr><th className="px-5 py-3">Date</th><th className="px-3 py-3">Category</th><th className="px-3 py-3">Note</th><th className="px-5 py-3 text-right">Amount</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {opening.fixed_assets.map((f) => (
                      <tr key={f.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-2.5 font-mono text-xs text-slate-500">{f.date}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">{f.category}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-500">{f.note || '—'}</td>
                        <td className="px-5 py-2.5 text-right font-bold text-slate-900">{m(f.amount)}</td>
                      </tr>
                    ))}
                    {opening.fixed_assets.length === 0 && (
                      <tr><td colSpan={4} className="px-5 py-8 text-center text-xs text-slate-400">No fixed assets recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
