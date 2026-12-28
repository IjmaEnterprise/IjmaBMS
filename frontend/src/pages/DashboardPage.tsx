import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Wallet,
  ShoppingCart,
  TrendingUp,
  Users,
  AlertTriangle,
  Smartphone,
  BookOpen,
  Landmark,
  Eye,
  EyeOff,
  SlidersHorizontal,
  ArrowRight,
  Zap,
  FileText,
  Calendar,
  CalendarClock,
  RefreshCw,
  CheckCircle2,
  Package,
  Award,
  Receipt,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { formatStockQty } from '../lib/units';

interface RecentSaleRow {
  id: number;
  date: string;
  memo_no: string;
  customer_name: string;
  net_total: number;
  total_paid: number;
  bill_due: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  total_profit?: number;
}

interface LowStockRow {
  id: number;
  product_name: string;
  variant_name: string;
  unit: string;
  stock_qty: number;
  reorder_qty: number;
}

interface DashboardStats {
  total_items: number;
  total_stock_value: number;
  low_stock_count: number;
  customer_due: number;
  supplier_due: number;
  member_deposits_payable?: number;
  current_cash: number;
  mfs_balance?: number;
  supplier_dues?: Array<{ id: number; name: string; due: number }>;
  customer_dues?: Array<{ id: number; name: string; due: number }>;
  today_sales?: { date: string; count: number; total: number; profit: number };
  yesterday_sales?: { date: string; count: number; total: number };
  recent_sales?: RecentSaleRow[];
  low_stock_items?: LowStockRow[];
  goj_per_coil?: number;
  today_mfs?: {
    tx_count: number;
    sale_volume: number;
    recharge_volume: number;
    mfs_volume: number;
    card_qty: number;
    card_revenue: number;
    profit: number;
    pending_due: number;
  };
  top_products_month?: Array<{
    id: number;
    product_name: string;
    variant_name: string;
    unit: string;
    qty_sold: number;
    revenue: number;
    profit?: number;
  }>;
  month_expenses?: {
    total_operating: number;
    fixed_assets: number;
    by_category: Array<{ category: string; cnt: number; total: number }>;
  };
  today_cash_snapshot?: {
    date: string;
    opening_cash: number;
    cash_in: number;
    cash_out: number;
    closing_cash: number;
  };
  month_profit?: {
    from: string;
    to: string;
    sales_count: number;
    net_sales: number;
    gross_profit: number;
    operating_expenses: number;
    net_profit: number;
    net_margin_pct: number;
  };
  alerts?: {
    open_cash_counter_count: number;
    open_cash_counter_total: number;
    drafts_count: number;
    unpaid_bills_count: number;
    unpaid_bills: Array<{ name: string; amount: number }>;
  };
  accounts?: { id: number; name: string; type: string; opening_balance: number }[];
  cards_by_operator?: Record<string, { qty: number; face_value: number; cost_value: number }>;
  chart_days?: Array<{ date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }>;
  today_sold_items?: SoldItemRow[];
}

interface ChartDayRow {
  date: string;
  sales_total: number;
  purchases_total: number;
  sales_profit?: number;
  mfs_profit?: number;
}

interface SoldItemRow {
  memo_no: string;
  customer_name: string;
  product_name: string;
  variant_name: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
  profit?: number;
  payment_mode: string;
}

const fmt0 = (n: number) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmt2 = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatPrettyDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function DashboardPage() {
  const { user } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const canAccounts = user?.role === 'admin' || user?.role === 'accounts';

  const mask0 = (n: number, prefix = '৳ ') => (privacyMode ? '৳ •••••' : `${prefix}${fmt0(n)}`);
  const mask2 = (n: number, prefix = '৳ ') => (privacyMode ? '৳ •••••' : `${prefix}${fmt2(n)}`);

  const todayStr = new Date().toISOString().slice(0, 10);

  const [stats, setStats] = useState<DashboardStats | null>(() => {
    try {
      const cached = sessionStorage.getItem('dash_stats_cache_v3');
      if (!cached) return null;
      const parsed = JSON.parse(cached) as DashboardStats;
      return parsed?.today_sales?.date === todayStr ? parsed : null;
    } catch {
      return null;
    }
  });
  const [chartRows, setChartRows] = useState<ChartDayRow[]>(() => stats?.chart_days || []);
  const [refreshing, setRefreshing] = useState(false);
  const [showSeries, setShowSeries] = useState({ sales: true, purchases: true, profit: true });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showWalletConfig, setShowWalletConfig] = useState(false);
  const [hideZeroWallets, setHideZeroWallets] = useState(true);
  const [sideTab, setSideTab] = useState<'wallets' | 'dues' | 'low_stock'>('wallets');
  const [dueSide, setDueSide] = useState<'customers' | 'suppliers'>('customers');
  const [tableTab, setTableTab] = useState<'items' | 'memos'>('items');
  const [rangePreset, setRangePreset] = useState<'today' | '7d' | '14d' | 'month' | 'custom'>('today');
  const [hiddenWallets, setHiddenWallets] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('dash_hidden_wallets') || '[]');
    } catch {
      return [];
    }
  });

  const toggleWallet = (id: number) => {
    setHiddenWallets((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('dash_hidden_wallets', JSON.stringify(next));
      return next;
    });
  };

  const [chartFrom, setChartFrom] = useState(todayStr);
  const [chartTo, setChartTo] = useState(todayStr);
  const [soldDate, setSoldDate] = useState(todayStr);
  const [soldItems, setSoldItems] = useState<SoldItemRow[]>(() => stats?.today_sold_items || []);
  const didInitChartRef = useRef(false);

  const applyRangePreset = (preset: 'today' | '7d' | '14d' | 'month' | 'custom') => {
    setRangePreset(preset);
    if (preset === 'custom') return;
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (preset === 'today') {
      setChartFrom(to);
      setChartTo(to);
      return;
    }
    if (preset === 'month') {
      setChartFrom(to.slice(0, 7) + '-01');
      setChartTo(to);
      return;
    }
    const start = new Date(now);
    start.setDate(start.getDate() - (preset === '7d' ? 6 : 13));
    setChartFrom(start.toISOString().slice(0, 10));
    setChartTo(to);
  };

  // Single fast request loads ALL dashboard data (defaults to Today only for fastest load!)
  const loadStats = useCallback(async (from = chartFrom, to = chartTo) => {
    try {
      const res = await api<DashboardStats>(`/api/dashboard?chart_from=${from}&chart_to=${to}`);
      setStats(res);
      if (res.chart_days) setChartRows(res.chart_days);
      if (soldDate === todayStr && res.today_sold_items) {
        setSoldItems(res.today_sold_items);
      }
      if (from === todayStr && to === todayStr) {
        try {
          sessionStorage.setItem('dash_stats_cache_v3', JSON.stringify(res));
        } catch {
          // ignore quota errors
        }
      }
    } catch {
      // ignore
    }
  }, [chartFrom, chartTo, soldDate, todayStr]);

  // Initial mount: strictly 1 HTTP request (Today's date only)!
  useEffect(() => {
    loadStats(todayStr, todayStr);
  }, []);

  // Only call ultra-fast /chart when user switches away from Today
  useEffect(() => {
    if (!canAccounts) return;
    if (!didInitChartRef.current) {
      didInitChartRef.current = true;
      return;
    }
    if (chartFrom === todayStr && chartTo === todayStr && stats?.chart_days && stats.chart_days.length <= 1) {
      setChartRows(stats.chart_days);
      return;
    }
    api<{ days: ChartDayRow[] }>(`/api/dashboard/chart?from=${chartFrom}&to=${chartTo}`)
      .then((res) => setChartRows(res.days || []))
      .catch(() => {});
  }, [chartFrom, chartTo, canAccounts]);

  // Only call /daily-board when user picks a past date (today's items already arrived in the 1st call!)
  useEffect(() => {
    if (soldDate === todayStr) {
      if (stats?.today_sold_items) setSoldItems(stats.today_sold_items);
      return;
    }
    api<{ days: Array<{ sold_items: SoldItemRow[] }> }>(`/api/dashboard/daily-board?from=${soldDate}&to=${soldDate}`)
      .then((res) => setSoldItems(res.days?.[0]?.sold_items || []))
      .catch(() => setSoldItems([]));
  }, [soldDate, todayStr]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    await loadStats(chartFrom, chartTo);
    if (soldDate !== todayStr) {
      await api<{ days: Array<{ sold_items: SoldItemRow[] }> }>(`/api/dashboard/daily-board?from=${soldDate}&to=${soldDate}`)
        .then((res) => setSoldItems(res.days?.[0]?.sold_items || []))
        .catch(() => {});
    }
    setRefreshing(false);
  };

  const todaySalesTotal = stats?.today_sales?.total ?? 0;
  const todaySalesCount = stats?.today_sales?.count ?? 0;
  const todaySalesProfit = stats?.today_sales?.profit ?? 0;
  const yestSalesTotal = stats?.yesterday_sales?.total ?? 0;
  const salesDeltaPct =
    yestSalesTotal > 0 ? Math.round(((todaySalesTotal - yestSalesTotal) / yestSalesTotal) * 100) : null;

  const monthNetProfit = stats?.month_profit?.net_profit ?? 0;
  const monthGrossProfit = stats?.month_profit?.gross_profit ?? 0;
  const monthOpex = stats?.month_profit?.operating_expenses ?? 0;
  const monthMargin = stats?.month_profit?.net_margin_pct ?? 0;
  const cashSnap = stats?.today_cash_snapshot;
  const gojPerCoil = stats?.goj_per_coil ?? 108;

  const dayMap = new Map(chartRows.map((d) => [d.date, d]));
  const chartDays: Array<{ date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }> = [];
  {
    const start = new Date(chartFrom + 'T00:00:00');
    const end = new Date(chartTo + 'T00:00:00');
    for (let dt = new Date(start), count = 0; dt <= end && count < 93; dt.setDate(dt.getDate() + 1), count++) {
      const key = dt.toISOString().slice(0, 10);
      chartDays.push(dayMap.get(key) || { date: key, sales_total: 0, purchases_total: 0, sales_profit: 0, mfs_profit: 0 });
    }
  }
  const maxVal = Math.max(
    1,
    ...chartDays.map((d) => Math.max(d.sales_total, d.purchases_total, (d.sales_profit || 0) + (d.mfs_profit || 0)))
  );
  const rangeSalesSum = chartDays.reduce((s, d) => s + d.sales_total, 0);
  const rangePurchasesSum = chartDays.reduce((s, d) => s + d.purchases_total, 0);
  const rangeProfitSum = chartDays.reduce((s, d) => s + (d.sales_profit || 0) + (d.mfs_profit || 0), 0);

  const accounts = stats?.accounts || [];
  const cardsByOp = stats?.cards_by_operator || {};

  const getWalletBrand = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('bkash')) return { iconBg: 'bg-pink-50 text-pink-600', short: 'bK', label: 'bKash' };
    if (n.includes('nagad')) return { iconBg: 'bg-orange-50 text-orange-600', short: 'Ng', label: 'Nagad' };
    if (n.includes('rocket')) return { iconBg: 'bg-purple-50 text-purple-600', short: 'Rk', label: 'Rocket' };
    if (n.includes('gp')) return { iconBg: 'bg-sky-50 text-sky-600', short: 'GP', label: 'GP SIM' };
    if (n.includes('bl')) return { iconBg: 'bg-amber-50 text-amber-700', short: 'BL', label: 'BL SIM' };
    if (n.includes('robi')) return { iconBg: 'bg-rose-50 text-rose-600', short: 'Rb', label: 'Robi' };
    if (n.includes('circle')) return { iconBg: 'bg-indigo-50 text-indigo-600', short: 'Cr', label: 'Circle' };
    if (n.includes('teletalk')) return { iconBg: 'bg-emerald-50 text-emerald-600', short: 'TT', label: 'Teletalk' };
    return null;
  };

  // Financial Position Donut breakdown (Cash + MFS + Stock Value)
  const cashPos = Math.max(0, Number(stats?.current_cash ?? 0));
  const mfsPos = Math.max(0, Number(stats?.mfs_balance ?? 0));
  const stockPos = Math.max(0, Number(stats?.total_stock_value ?? 0));
  const assetTotal = Math.max(1, cashPos + mfsPos + stockPos);
  const circ = 2 * Math.PI * 50;
  const stockDash = (stockPos / assetTotal) * circ;
  const cashDash = (cashPos / assetTotal) * circ;
  const mfsDash = (mfsPos / assetTotal) * circ;
  const liquidPct = Math.round(((cashPos + mfsPos) / assetTotal) * 100);

  const hasAlerts =
    (stats?.alerts?.open_cash_counter_count ?? 0) > 0 ||
    (stats?.alerts?.drafts_count ?? 0) > 0 ||
    (stats?.low_stock_count ?? 0) > 0 ||
    (stats?.alerts?.unpaid_bills_count ?? 0) > 0;

  return (
    <div className="space-y-5">
      {/* Compact Executive Greeting + Quick Range & Refresh Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
            {getGreeting()}, {user?.name || 'Admin'}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
            <span>{formatPrettyDate()}</span>
            {canAccounts && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" /> All Ledgers Synced
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAccounts && (
            <>
              <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: '7d', label: '7D' },
                    { id: '14d', label: '14D' },
                    { id: 'month', label: 'This Month' },
                    { id: 'custom', label: 'Range' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyRangePreset(p.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      rangePreset === p.id
                        ? 'bg-indigo-500 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {p.id === 'custom' && <Calendar className="w-3 h-3" />}
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
              {rangePreset === 'custom' && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-indigo-200 shadow-xs">
                  <input
                    type="date"
                    value={chartFrom}
                    onChange={(e) => {
                      const val = e.target.value;
                      setChartFrom(val);
                      if (val > chartTo) setChartTo(val);
                    }}
                    className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400">to</span>
                  <input
                    type="date"
                    value={chartTo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setChartTo(val);
                      if (val < chartFrom) setChartFrom(val);
                    }}
                    className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                  />
                </div>
              )}
            </>
          )}
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition-colors disabled:opacity-60"
            title="Refresh live balances & stats"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-indigo-500' : 'text-slate-400'}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Smart Attention Bar — only appears when something needs action */}
      {hasAlerts && (
        <div className="flex flex-wrap items-center gap-2">
          {(stats?.alerts?.open_cash_counter_count ?? 0) > 0 && (
            <Link
              to="/sales?tab=counter"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-800 text-xs font-semibold transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-amber-600" />
              <span>
                {stats!.alerts!.open_cash_counter_count} Open Cash Counter ({mask0(stats!.alerts!.open_cash_counter_total)}) — Close Day
              </span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
          {(stats?.alerts?.drafts_count ?? 0) > 0 && (
            <Link
              to="/sales?tab=drafts"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 text-indigo-700 text-xs font-semibold transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{stats!.alerts!.drafts_count} Draft Quote{stats!.alerts!.drafts_count > 1 ? 's' : ''}</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
          {(stats?.low_stock_count ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setSideTab('low_stock')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 text-xs font-semibold transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{stats?.low_stock_count} Low Stock</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
          {canAccounts && (stats?.alerts?.unpaid_bills_count ?? 0) > 0 && (
            <Link
              to="/expenses"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-slate-700 text-xs font-semibold transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5 text-indigo-500" />
              <span>
                {stats!.alerts!.unpaid_bills_count} Monthly Bill{stats!.alerts!.unpaid_bills_count > 1 ? 's' : ''} Due
                {stats!.alerts!.unpaid_bills[0] ? ` (${stats!.alerts!.unpaid_bills[0].name})` : ''}
              </span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>
      )}

      {/* 4 Crisp KPI Cards with Real Comparison Context */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          to={canAccounts ? '/cash' : '/sales'}
          className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </span>
              <span className="text-[13px] font-semibold text-slate-600">Current Cash</span>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600">
              Synced ✓
            </span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className={`text-2xl font-extrabold tracking-tight tabular-nums ${(stats?.current_cash ?? 0) < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {mask0(stats?.current_cash ?? 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Cash &amp; Bank · MFS <span className="text-slate-600 font-semibold">{mask0(stats?.mfs_balance ?? 0)}</span>
              </div>
            </div>
            <div className="flex items-end gap-1 h-8 shrink-0">
              <span className="w-1.5 h-4 rounded-full bg-slate-100" />
              <span className="w-1.5 h-3 rounded-full bg-slate-100" />
              <span className="w-1.5 h-7 rounded-full bg-indigo-500" />
              <span className="w-1.5 h-5 rounded-full bg-slate-100" />
            </div>
          </div>
        </Link>

        <Link
          to="/sales"
          className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <ShoppingCart className="w-4 h-4" />
              </span>
              <span className="text-[13px] font-semibold text-slate-600">Today&apos;s Sales</span>
            </div>
            {salesDeltaPct !== null && (
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                  salesDeltaPct >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                }`}
              >
                {salesDeltaPct >= 0 ? `↑ +${salesDeltaPct}%` : `↓ ${salesDeltaPct}%`}
              </span>
            )}
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                ৳ {fmt0(todaySalesTotal)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                <span className="text-indigo-600 font-semibold">{todaySalesCount} memo{todaySalesCount === 1 ? '' : 's'}</span>
                {canAccounts && todaySalesProfit > 0
                  ? ` · ${privacyMode ? '৳ •••' : `+৳${fmt0(todaySalesProfit)}`} profit`
                  : yestSalesTotal > 0
                  ? ` · Yest ৳${fmt0(yestSalesTotal)}`
                  : ' today'}
              </div>
            </div>
            <div className="flex items-end gap-1 h-8 shrink-0">
              <span className="w-1.5 h-3.5 rounded-full bg-slate-100" />
              <span className="w-1.5 h-5 rounded-full bg-slate-100" />
              <span className="w-1.5 h-7 rounded-full bg-emerald-500" />
              <span className="w-1.5 h-4 rounded-full bg-slate-100" />
            </div>
          </div>
        </Link>

        {canAccounts ? (
          <Link
            to="/cash?view=profit"
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </span>
                <span className="text-[13px] font-semibold text-slate-600">Month Net Profit</span>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-50 text-violet-600 tabular-nums">
                {privacyMode ? '••%' : `${monthMargin}%`}
              </span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className={`text-2xl font-extrabold tracking-tight tabular-nums ${monthNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {privacyMode ? '৳ •••••' : `${monthNetProfit >= 0 ? '+' : '−'}৳ ${fmt0(Math.abs(monthNetProfit))}`}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  {privacyMode ? 'Open P&L →' : `Gross ৳${fmt0(monthGrossProfit)} − Exp ৳${fmt0(monthOpex)}`}
                </div>
              </div>
              <div className="flex items-end gap-1 h-8 shrink-0">
                <span className="w-1.5 h-4 rounded-full bg-slate-100" />
                <span className="w-1.5 h-5 rounded-full bg-slate-100" />
                <span className="w-1.5 h-6 rounded-full bg-slate-100" />
                <span className="w-1.5 h-8 rounded-full bg-violet-500" />
              </div>
            </div>
          </Link>
        ) : (
          <Link
            to="/products"
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center">
                <Landmark className="w-4 h-4" />
              </span>
              <span className="text-[13px] font-semibold text-slate-600">Active Products</span>
            </div>
            <div className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {stats?.total_items ?? 0}
            </div>
            <div className="text-[11px] text-slate-400">Browse catalog &amp; stock →</div>
          </Link>
        )}

        <Link
          to="/customers"
          className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
            <span className="text-[13px] font-semibold text-slate-600">Customer Due</span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                ৳ {fmt0(stats?.customer_due ?? 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Supplier Due <span className="text-rose-600 font-semibold">৳ {fmt0(stats?.supplier_due ?? 0)}</span>
              </div>
            </div>
            <div className="flex items-end gap-1 h-8 shrink-0">
              <span className="w-1.5 h-6 rounded-full bg-amber-400" />
              <span className="w-1.5 h-4 rounded-full bg-slate-100" />
              <span className="w-1.5 h-7 rounded-full bg-slate-100" />
              <span className="w-1.5 h-5 rounded-full bg-slate-100" />
            </div>
          </div>
        </Link>
      </div>

      {/* Compact Today's Cash Snapshot Strip */}
      {canAccounts && cashSnap && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[13.5px] font-bold text-slate-900">Today&apos;s Cash Snapshot</div>
            <div className="text-[11.5px] text-slate-400">{cashSnap.date} · Live from Cash &amp; Credit Book</div>
          </div>
          <div className="flex flex-wrap items-center gap-5 sm:gap-7 tabular-nums">
            <div>
              <div className="text-[11px] text-slate-400 font-medium">Opening</div>
              <div className="text-sm font-bold text-slate-700 mt-0.5">{mask2(cashSnap.opening_cash)}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">+ Cash In</div>
              <div className="text-sm font-bold text-emerald-600 mt-0.5">{mask2(cashSnap.cash_in, '+৳ ')}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">− Cash Out</div>
              <div className="text-sm font-bold text-rose-500 mt-0.5">{mask2(cashSnap.cash_out, '−৳ ')}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">Closing Cash</div>
              <div className={`text-sm font-extrabold mt-0.5 ${cashSnap.closing_cash < 0 ? 'text-rose-600' : 'text-indigo-600'}`}>
                {mask2(cashSnap.closing_cash)}
              </div>
            </div>
          </div>
          <Link
            to="/cash"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-600 text-xs font-semibold transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Open Cash Book</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Middle Row: 65% Sales/Purchases/Profit Wave Chart + 35% Financial Position Donut */}
      {canAccounts && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Smooth Wave Chart */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-400">Overall Sales, Purchases &amp; Profit</div>
                <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
                  <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                    ৳ {fmt2(rangeSalesSum)}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500 text-white tabular-nums">
                    {privacyMode ? 'Profit •••' : `Profit +৳ ${fmt0(rangeProfitSum)}`}
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    Purchases ৳ {fmt0(rangePurchasesSum)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRangePreset('custom')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f8f9fc] hover:bg-indigo-50 border border-[#eceef5] hover:border-indigo-200 text-[11px] font-semibold text-slate-600 hover:text-indigo-600 transition-colors tabular-nums"
                title="Click to select custom date range"
              >
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                <span>
                  {chartFrom === chartTo
                    ? chartFrom === todayStr
                      ? `Today · ${chartFrom}`
                      : chartFrom
                    : `${chartFrom} → ${chartTo}`}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'sales' as const, label: 'Sales', dot: 'bg-indigo-500' },
                { key: 'purchases' as const, label: 'Purchases', dot: 'bg-violet-400' },
                { key: 'profit' as const, label: 'Profit', dot: 'bg-emerald-500' },
              ].map((s) => {
                const active = showSeries[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setShowSeries((p) => ({ ...p, [s.key]: !p[s.key] }))}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                      active
                        ? 'bg-white border-[#eceef5] text-slate-700'
                        : 'bg-slate-50 border-slate-100 text-slate-400 opacity-60'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                    {s.label}
                    {active ? <Eye className="w-3 h-3 text-slate-400" /> : <EyeOff className="w-3 h-3 text-slate-400" />}
                  </button>
                );
              })}
            </div>

            {chartDays.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-xs text-slate-400">No data yet.</div>
            ) : chartDays.length === 1 ? (() => {
              const d = chartDays[0];
              const dayProfit = (d.sales_profit || 0) + (d.mfs_profit || 0);
              const bars = [
                {
                  key: 'sales' as const,
                  label: 'Sales Revenue',
                  val: d.sales_total,
                  display: `৳ ${fmt2(d.sales_total)}`,
                  grad: 'from-indigo-500 to-indigo-400',
                  dot: 'bg-indigo-500',
                  text: 'text-indigo-600',
                },
                {
                  key: 'purchases' as const,
                  label: 'Purchases',
                  val: d.purchases_total,
                  display: `৳ ${fmt2(d.purchases_total)}`,
                  grad: 'from-violet-500 to-violet-400',
                  dot: 'bg-violet-400',
                  text: 'text-violet-600',
                },
                {
                  key: 'profit' as const,
                  label: 'Total Profit (Sales + MFS)',
                  val: Math.max(0, dayProfit),
                  display: mask2(Math.abs(dayProfit), dayProfit >= 0 ? '+৳ ' : '−৳ '),
                  grad: 'from-emerald-500 to-teal-400',
                  dot: 'bg-emerald-500',
                  text: 'text-emerald-600',
                },
              ].filter((b) => showSeries[b.key]);
              const peak = Math.max(1, ...bars.map((b) => b.val));

              return (
                <div className="flex flex-col justify-between min-h-[192px] py-1 space-y-3">
                  <div className="space-y-3">
                    {bars.map((b) => {
                      const pct = b.val > 0 ? Math.max(6, Math.round((b.val / peak) * 100)) : 0;
                      return (
                        <div key={b.key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              <span className={`w-2 h-2 rounded-full ${b.dot}`} />
                              {b.label}
                            </span>
                            <span className={`font-bold ${b.text}`}>{b.display}</span>
                          </div>
                          <div className="h-3 w-full rounded-full bg-[#f4f5fb] overflow-hidden">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${b.grad} transition-all duration-500`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1f3f9] text-[11px] text-slate-400">
                    <span>Showing {d.date === todayStr ? "today's" : d.date} summary</span>
                    <button
                      type="button"
                      onClick={() => applyRangePreset('7d')}
                      className="text-indigo-600 font-semibold hover:underline"
                    >
                      View 7D trend →
                    </button>
                  </div>
                </div>
              );
            })() : (() => {
              const W = 560, H = 180, PAD_X = 16, PAD_Y = 18;
              const pts = (vals: number[]) => {
                const n = vals.length;
                return vals.map((v, i) => ({
                  x: n === 1 ? W / 2 : PAD_X + (i / (n - 1)) * (W - PAD_X * 2),
                  y: H - PAD_Y - (Math.max(0, v) / maxVal) * (H - PAD_Y * 2),
                }));
              };
              const smoothPath = (p: { x: number; y: number }[]) => {
                if (p.length === 0) return '';
                if (p.length === 1) return `M ${p[0].x} ${p[0].y}`;
                let d = `M ${p[0].x} ${p[0].y}`;
                for (let i = 0; i < p.length - 1; i++) {
                  const cx = (p[i].x + p[i + 1].x) / 2;
                  d += ` C ${cx} ${p[i].y}, ${cx} ${p[i + 1].y}, ${p[i + 1].x} ${p[i + 1].y}`;
                }
                return d;
              };
              const salesPts = pts(chartDays.map((d) => d.sales_total));
              const purPts = pts(chartDays.map((d) => d.purchases_total));
              const profPts = pts(chartDays.map((d) => (d.sales_profit || 0) + (d.mfs_profit || 0)));
              const colW = (W - PAD_X * 2) / Math.max(1, chartDays.length);

              return (
                <div className="relative space-y-1.5" onMouseLeave={() => setHoverIdx(null)}>
                  {hoverIdx !== null && chartDays[hoverIdx] && (
                    <div className="absolute top-1 right-2 z-20 bg-white border border-[#eceef5] text-slate-800 rounded-xl px-3.5 py-2.5 text-[11px] shadow-lg pointer-events-none space-y-1 tabular-nums">
                      <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
                        {chartDays[hoverIdx].date}
                      </div>
                      {showSeries.sales && (
                        <div className="flex justify-between gap-4">
                          <span className="text-indigo-600 font-medium">Sales</span>
                          <span className="font-bold">৳ {fmt2(chartDays[hoverIdx].sales_total)}</span>
                        </div>
                      )}
                      {showSeries.purchases && (
                        <div className="flex justify-between gap-4">
                          <span className="text-violet-500 font-medium">Purchases</span>
                          <span className="font-bold">৳ {fmt2(chartDays[hoverIdx].purchases_total)}</span>
                        </div>
                      )}
                      {showSeries.profit && (
                        <div className="flex justify-between gap-4">
                          <span className="text-emerald-600 font-medium">Profit</span>
                          <span className="font-bold">
                            {mask2((chartDays[hoverIdx].sales_profit || 0) + (chartDays[hoverIdx].mfs_profit || 0))}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48 overflow-visible">
                    <defs>
                      <linearGradient id="colActive" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0.03" />
                      </linearGradient>
                    </defs>
                    {chartDays.map((_, i) => {
                      const cx = salesPts[i].x;
                      const barW = Math.min(34, Math.max(8, colW * 0.56));
                      const isHov = hoverIdx === i;
                      return (
                        <rect
                          key={i}
                          x={cx - barW / 2}
                          y={PAD_Y - 4}
                          width={barW}
                          height={H - PAD_Y * 2 + 8}
                          rx={8}
                          fill={isHov ? 'url(#colActive)' : '#f6f7fb'}
                        />
                      );
                    })}
                    {showSeries.purchases && (
                      <path d={smoothPath(purPts)} fill="none" stroke="#a78bfa" strokeWidth="2.2" strokeLinecap="round" />
                    )}
                    {showSeries.sales && (
                      <path d={smoothPath(salesPts)} fill="none" stroke="#6366f1" strokeWidth="2.6" strokeLinecap="round" />
                    )}
                    {showSeries.profit && (
                      <path d={smoothPath(profPts)} fill="none" stroke="#10b981" strokeWidth="2.2" strokeLinecap="round" />
                    )}
                    {hoverIdx !== null && (
                      <>
                        {showSeries.sales && (
                          <circle cx={salesPts[hoverIdx].x} cy={salesPts[hoverIdx].y} r="5" fill="#fff" stroke="#6366f1" strokeWidth="3" />
                        )}
                        {showSeries.purchases && (
                          <circle cx={purPts[hoverIdx].x} cy={purPts[hoverIdx].y} r="4.5" fill="#fff" stroke="#a78bfa" strokeWidth="2.5" />
                        )}
                        {showSeries.profit && (
                          <circle cx={profPts[hoverIdx].x} cy={profPts[hoverIdx].y} r="4.5" fill="#fff" stroke="#10b981" strokeWidth="2.5" />
                        )}
                      </>
                    )}
                    {chartDays.map((_, i) => (
                      <rect
                        key={`hit-${i}`}
                        x={PAD_X + i * colW}
                        y={0}
                        width={colW}
                        height={H}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(i)}
                      />
                    ))}
                  </svg>
                  <div className="flex justify-between px-2 text-[10px] text-slate-400 tabular-nums">
                    {chartDays.map((d, i) => {
                      const step = chartDays.length > 16 ? 3 : chartDays.length > 10 ? 2 : 1;
                      const show = i === 0 || i === chartDays.length - 1 || i % step === 0 || hoverIdx === i;
                      return (
                        <span key={d.date} className={hoverIdx === i ? 'text-indigo-600 font-bold' : ''}>
                          {show ? d.date.slice(5) : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Right: Financial Position Donut Card */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[15px] font-bold text-slate-900">Business Position</div>
                <div className="text-[11px] text-slate-400">Cash, Wallets &amp; Inventory Stock</div>
              </div>
              <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full">
                {stats?.total_items ?? 0} items
              </span>
            </div>

            <div className="flex flex-col items-center py-1">
              <svg viewBox="0 0 140 140" className="w-36 h-36">
                <circle cx="70" cy="70" r="50" fill="none" stroke="#f1f3f9" strokeWidth="18" />
                <circle
                  cx="70"
                  cy="70"
                  r="50"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="18"
                  strokeDasharray={`${stockDash} ${circ}`}
                  strokeDashoffset={0}
                  transform="rotate(-90 70 70)"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="50"
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="18"
                  strokeDasharray={`${cashDash} ${circ}`}
                  strokeDashoffset={-stockDash}
                  transform="rotate(-90 70 70)"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="50"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="18"
                  strokeDasharray={`${mfsDash} ${circ}`}
                  strokeDashoffset={-(stockDash + cashDash)}
                  transform="rotate(-90 70 70)"
                />
                <text x="70" y="67" textAnchor="middle" className="fill-slate-900 text-[14px] font-extrabold">
                  {privacyMode ? '••%' : `${liquidPct}%`}
                </text>
                <text x="70" y="82" textAnchor="middle" className="fill-slate-400 text-[10px]">
                  Liquid
                </text>
              </svg>

              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 mt-3 text-[11.5px] text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Stock {mask0(stockPos)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Cash {mask0(cashPos)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> MFS {mask0(mfsPos)}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#f1f3f9] text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Supplier Due (Payable)</span>
                <span className="font-bold text-rose-600">৳ {fmt0(stats?.supplier_due ?? 0)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Member Deposits (Liability)</span>
                <span className="font-bold text-amber-600">{mask0(stats?.member_deposits_payable ?? 0)}</span>
              </div>
            </div>

            <Link
              to="/balance-sheet"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 transition-colors"
            >
              Open Balance Sheet &amp; Funds
            </Link>
          </div>
        </div>
      )}

      {/* Bottom Row: 65% Activity Table (Today's Items | Latest 10 Memos) + 35% 3-Tab Side Card (Wallets | Top Dues | Low Stock) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Activity Table */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1">
              <button
                type="button"
                onClick={() => setTableTab('items')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  tableTab === 'items' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {soldDate === todayStr ? 'Today Sold' : 'Products Sold'} ({soldItems.length})
              </button>
              <button
                type="button"
                onClick={() => setTableTab('memos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  tableTab === 'memos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Latest 10 Memos
              </button>
            </div>

            {tableTab === 'items' ? (
              <div className="flex items-center gap-1.5">
                {soldDate !== todayStr && (
                  <button
                    type="button"
                    onClick={() => setSoldDate(todayStr)}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-[11px] font-semibold transition-colors"
                  >
                    Today
                  </button>
                )}
                <input
                  type="date"
                  value={soldDate}
                  onChange={(e) => setSoldDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-600"
                />
              </div>
            ) : (
              <Link to="/sales" className="text-xs font-semibold text-indigo-600 hover:underline">
                All Sales →
              </Link>
            )}
          </div>

          <div className="overflow-x-auto max-h-[345px] overflow-y-auto">
            {tableTab === 'items' ? (
              <table className="w-full text-[13px] text-left">
                <thead className="sticky top-0 bg-white border-b border-[#f1f3f9] text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Memo</th>
                    <th className="px-3 py-3">Product</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    {canAccounts && <th className="px-5 py-3 text-right">Profit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {soldItems.map((it, idx) => (
                    <tr key={idx} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-indigo-600 whitespace-nowrap">
                        #{it.memo_no}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-800">{it.product_name}</div>
                        <div className="text-[11px] text-slate-400">
                          {it.variant_name} · {it.qty} {it.unit} @ ৳{Number(it.rate).toFixed(2)}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 text-xs">{it.customer_name}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            it.payment_mode === 'Due'
                              ? 'bg-amber-50 text-amber-600'
                              : 'bg-emerald-50 text-emerald-600'
                          }`}
                        >
                          {it.payment_mode === 'Due' ? 'Due' : 'Paid'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        ৳ {fmt2(it.amount)}
                      </td>
                      {canAccounts && (
                        <td className="px-5 py-3 text-right font-semibold text-emerald-600">
                          {mask2(Number(it.profit || 0), '+৳ ')}
                        </td>
                      )}
                    </tr>
                  ))}
                  {soldItems.length === 0 && (
                    <tr>
                      <td colSpan={canAccounts ? 6 : 5} className="px-5 py-10 text-center text-xs text-slate-400">
                        No products sold on {soldDate}. Switch to <b>Latest 10 Memos</b> to see recent sales.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-[13px] text-left">
                <thead className="sticky top-0 bg-white border-b border-[#f1f3f9] text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Memo</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Bill</th>
                    <th className="px-3 py-3 text-right">Due</th>
                    {canAccounts && <th className="px-5 py-3 text-right">Profit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {(stats?.recent_sales || []).map((m) => (
                    <tr key={m.id} className="hover:bg-[#f8f9fc] transition-colors">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-indigo-600 whitespace-nowrap">
                        #{m.memo_no}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">{m.date}</td>
                      <td className="px-3 py-3 font-medium text-slate-800 text-xs">{m.customer_name}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            m.payment_status === 'paid'
                              ? 'bg-emerald-50 text-emerald-600'
                              : m.payment_status === 'partial'
                              ? 'bg-indigo-50 text-indigo-600'
                              : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {m.payment_status === 'paid' ? 'Paid' : m.payment_status === 'partial' ? 'Partial' : 'Due'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {fmt2(m.net_total)}</td>
                      <td className={`px-3 py-3 text-right text-xs font-semibold ${m.bill_due > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                        {m.bill_due > 0 ? `৳ ${fmt2(m.bill_due)}` : '—'}
                      </td>
                      {canAccounts && (
                        <td className="px-5 py-3 text-right font-semibold text-emerald-600">
                          {mask2(Number(m.total_profit || 0), '+৳ ')}
                        </td>
                      )}
                    </tr>
                  ))}
                  {(stats?.recent_sales?.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={canAccounts ? 7 : 6} className="px-5 py-10 text-center text-xs text-slate-400">
                        No sales memos yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: 3-Tab Compact Side Card (Wallets | Top Dues | Low Stock) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1">
              <button
                type="button"
                onClick={() => setSideTab('wallets')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  sideTab === 'wallets' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Wallets
              </button>
              <button
                type="button"
                onClick={() => setSideTab('dues')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  sideTab === 'dues' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Dues
              </button>
              <button
                type="button"
                onClick={() => setSideTab('low_stock')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  sideTab === 'low_stock' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Stock
                {(stats?.low_stock_count ?? 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-100 text-rose-600">
                    {stats?.low_stock_count}
                  </span>
                )}
              </button>
            </div>

            {sideTab === 'wallets' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHideZeroWallets((v) => !v)}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  {hideZeroWallets ? 'Show 0' : 'Hide 0'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowWalletConfig((v) => !v)}
                  className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  title="Select Wallets"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : sideTab === 'dues' ? (
              <Link to="/customers" className="text-[11px] font-semibold text-indigo-600 hover:underline">
                Khata →
              </Link>
            ) : (
              <Link to="/purchases" className="text-[11px] font-semibold text-indigo-600 hover:underline">
                Buy →
              </Link>
            )}
          </div>

          {sideTab === 'wallets' ? (
            <>
              {showWalletConfig && (
                <div className="p-2.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] flex flex-wrap gap-1.5">
                  {accounts.map((a) => (
                    <label key={a.id} className="inline-flex items-center gap-1 text-[11px] bg-white px-2 py-1 rounded-lg border border-[#eceef5] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!hiddenWallets.includes(a.id)}
                        onChange={() => toggleWallet(a.id)}
                      />
                      <span>{a.name}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="space-y-2 max-h-[285px] overflow-y-auto pr-0.5 tabular-nums">
                {accounts
                  .filter((a) => {
                    if (hiddenWallets.includes(a.id)) return false;
                    const bal = Number(a.opening_balance || 0);
                    const opKey = a.name.split(' ')[0].toUpperCase();
                    const opCard = cardsByOp[opKey];
                    if (hideZeroWallets && bal === 0 && !(opCard && opCard.qty > 0)) return false;
                    return true;
                  })
                  .map((a) => {
                    const bal = Number(a.opening_balance || 0);
                    const opKey = a.name.split(' ')[0].toUpperCase();
                    const opCard = cardsByOp[opKey];
                    const brand = getWalletBrand(a.name);
                    const Icon = a.type === 'bank' ? Landmark : a.type === 'mfs' ? Smartphone : Wallet;
                    return (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#f8f9fc] hover:bg-[#f1f3fa] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {brand ? (
                            <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[11px] font-extrabold ${brand.iconBg}`}>
                              {brand.short}
                            </span>
                          ) : (
                            <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 truncate">{a.name}</div>
                            {opCard && opCard.qty > 0 ? (
                              <div className="text-[10.5px] text-indigo-600 font-medium">
                                Card Stock: ৳{opCard.face_value.toFixed(0)} ({opCard.qty} pcs)
                              </div>
                            ) : (
                              <div className="text-[10.5px] text-slate-400 uppercase">{a.type}</div>
                            )}
                          </div>
                        </div>
                        <div className={`text-sm font-bold shrink-0 ${bal < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                          {mask0(bal)}
                        </div>
                      </div>
                    );
                  })}
                {accounts.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400">No active wallets found.</div>
                )}
              </div>
            </>
          ) : sideTab === 'dues' ? (
            <div className="space-y-2.5">
              <div className="flex gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDueSide('customers')}
                  className={`flex-1 py-1.5 rounded-xl font-semibold border transition ${
                    dueSide === 'customers'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-[#f8f9fc] border-transparent text-slate-500'
                  }`}
                >
                  Customers ({stats?.customer_dues?.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDueSide('suppliers')}
                  className={`flex-1 py-1.5 rounded-xl font-semibold border transition ${
                    dueSide === 'suppliers'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-[#f8f9fc] border-transparent text-slate-500'
                  }`}
                >
                  Suppliers ({stats?.supplier_dues?.length ?? 0})
                </button>
              </div>
              <div className="space-y-1.5 max-h-[245px] overflow-y-auto pr-0.5 tabular-nums">
                {(dueSide === 'customers' ? stats?.customer_dues : stats?.supplier_dues)?.map((p) => (
                  <Link
                    key={p.id}
                    to="/customers"
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#f8f9fc] hover:bg-indigo-50/70 transition-colors"
                  >
                    <span className="text-xs font-semibold text-slate-800 truncate">{p.name}</span>
                    <span
                      className={`text-xs font-bold shrink-0 ${
                        dueSide === 'customers' ? 'text-amber-700' : 'text-rose-600'
                      }`}
                    >
                      ৳ {fmt0(p.due)}
                    </span>
                  </Link>
                ))}
                {((dueSide === 'customers' ? stats?.customer_dues : stats?.supplier_dues)?.length ?? 0) === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400">
                    All {dueSide} are settled!
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2 max-h-[285px] overflow-y-auto pr-0.5 tabular-nums">
              {(stats?.low_stock_items || []).map((item) => (
                <Link
                  key={item.id}
                  to={canAccounts ? '/purchases' : '/products'}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#f8f9fc] hover:bg-rose-50/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 truncate">{item.product_name}</div>
                      <div className="text-[10.5px] text-slate-400 truncate">{item.variant_name}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                      item.stock_qty <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {formatStockQty(item.stock_qty, item.unit, gojPerCoil)}
                  </span>
                </Link>
              ))}
              {(stats?.low_stock_items?.length ?? 0) === 0 && (
                <div className="py-8 text-center text-xs text-emerald-600 font-medium">
                  ✓ All products are well stocked!
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Top-Class 3-Card Executive Insights Row */}
      <div className={`grid grid-cols-1 ${canAccounts ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-5`}>
        {/* Card 1: Flexiload, MFS & Card Pulse */}
        {(() => {
          const rech = stats?.today_mfs?.recharge_volume ?? 0;
          const mfs = stats?.today_mfs?.mfs_volume ?? 0;
          const card = stats?.today_mfs?.card_revenue ?? 0;
          const totalVol = rech + mfs + card;
          const denom = Math.max(1, totalVol);
          const rechPct = Math.round((rech / denom) * 100);
          const mfsPct = Math.round((mfs / denom) * 100);
          const cardPct = Math.max(0, 100 - rechPct - mfsPct);
          return (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_20px_rgba(99,102,241,0.06)] hover:border-indigo-100 p-5 flex flex-col justify-between gap-4 transition-all">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-bold text-slate-800">Flexiload &amp; MFS</div>
                    <div className="text-[11px] text-slate-400">
                      Today · {stats?.today_mfs?.tx_count ?? 0} tx &amp; {stats?.today_mfs?.card_qty ?? 0} cards
                    </div>
                  </div>
                </div>
                <Link
                  to="/mobile-services"
                  className="px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-[11px] font-semibold text-indigo-600 transition-colors"
                >
                  Open →
                </Link>
              </div>

              <div>
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="text-2xl font-extrabold tracking-tight text-slate-900">
                    ৳ {fmt0(totalVol)}
                  </span>
                  {canAccounts && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-600">
                      {mask2(stats?.today_mfs?.profit ?? 0, '+৳ ')} profit
                    </span>
                  )}
                </div>

                {/* Sleek Segmented Volume Bar */}
                <div className="mt-3 h-2 w-full rounded-full bg-[#f1f3f9] overflow-hidden flex gap-0.5">
                  {totalVol > 0 ? (
                    <>
                      {rech > 0 && <div className="h-full bg-indigo-500 rounded-l-full" style={{ width: `${rechPct}%` }} />}
                      {mfs > 0 && <div className="h-full bg-violet-400" style={{ width: `${mfsPct}%` }} />}
                      {card > 0 && <div className="h-full bg-amber-400 rounded-r-full" style={{ width: `${cardPct}%` }} />}
                    </>
                  ) : (
                    <div className="h-full w-full bg-[#f1f3f9]" />
                  )}
                </div>
              </div>

              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-indigo-500" /> Mobile Recharge
                  </span>
                  <span className="font-bold text-slate-800">৳ {fmt0(rech)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-violet-400" /> bKash / Rocket / Bill
                  </span>
                  <span className="font-bold text-slate-800">৳ {fmt0(mfs)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> Recharge Cards
                  </span>
                  <span className="font-bold text-slate-800">৳ {fmt0(card)}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#f1f3f9] flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-400">Pending MFS Due</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    (stats?.today_mfs?.pending_due ?? 0) > 0
                      ? 'bg-rose-50 text-rose-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  {(stats?.today_mfs?.pending_due ?? 0) > 0
                    ? `৳ ${fmt0(stats!.today_mfs!.pending_due)}`
                    : 'All Clear ✓'}
                </span>
              </div>
            </div>
          );
        })()}

        {/* Card 2: Top 5 Best-Selling Products (This Month) */}
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_20px_rgba(99,102,241,0.06)] hover:border-indigo-100 p-5 flex flex-col justify-between gap-4 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[13px] font-bold text-slate-800">Top Products</div>
                <div className="text-[11px] text-slate-400">Best sellers this month</div>
              </div>
            </div>
            {canAccounts && (
              <Link
                to="/reports"
                className="px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-[11px] font-semibold text-indigo-600 transition-colors"
              >
                Analytics →
              </Link>
            )}
          </div>

          <div className="space-y-3 tabular-nums flex-1">
            {(() => {
              const list = stats?.top_products_month || [];
              const maxRev = Math.max(1, ...list.map((x) => x.revenue));
              if (list.length === 0) {
                return <div className="py-10 text-center text-xs text-slate-400">No sales recorded this month yet.</div>;
              }
              return list.map((p, idx) => {
                const pct = Math.max(10, Math.round((p.revenue / maxRev) * 100));
                return (
                  <div key={p.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                            idx === 0
                              ? 'bg-indigo-500 text-white shadow-xs shadow-indigo-500/30'
                              : 'bg-[#f4f5fb] text-slate-500'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">
                            {p.product_name}
                            {p.variant_name ? <span className="font-normal text-slate-400"> · {p.variant_name}</span> : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-bold text-slate-900">৳ {fmt0(p.revenue)}</span>
                        {canAccounts && p.profit !== undefined && !privacyMode && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-600">
                            +৳{fmt0(p.profit)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pl-7">
                      <div className="flex-1 h-1.5 rounded-full bg-[#f1f3f9] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10.5px] text-slate-400 shrink-0">
                        {formatStockQty(p.qty_sold, p.unit, gojPerCoil)}
                      </span>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        {/* Card 3: Month Operating Expenses Mix */}
        {canAccounts && (() => {
          const cats = stats?.month_expenses?.by_category || [];
          const totalOpex = stats?.month_expenses?.total_operating ?? 0;
          const denom = Math.max(1, totalOpex);
          const palette = [
            'bg-indigo-500',
            'bg-violet-400',
            'bg-amber-400',
            'bg-rose-400',
            'bg-emerald-400',
            'bg-sky-400',
            'bg-slate-400',
          ];
          return (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_20px_rgba(99,102,241,0.06)] hover:border-indigo-100 p-5 flex flex-col justify-between gap-4 transition-all">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-bold text-slate-800">Month Expenses</div>
                    <div className="text-[11px] text-slate-400">
                      {cats.length} categor{cats.length === 1 ? 'y' : 'ies'} · {cats.reduce((s, c) => s + c.cnt, 0)} entries
                    </div>
                  </div>
                </div>
                <Link
                  to="/expenses"
                  className="px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-[11px] font-semibold text-indigo-600 transition-colors"
                >
                  + Add
                </Link>
              </div>

              <div>
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="text-2xl font-extrabold tracking-tight text-slate-900">
                    {mask0(totalOpex)}
                  </span>
                  <span className="text-[11px] text-slate-400">operating total</span>
                </div>

                {/* Segmented Category Mix Bar (all categories) */}
                <div className="mt-3 h-2 w-full rounded-full bg-[#f1f3f9] overflow-hidden flex gap-0.5">
                  {cats.length > 0 ? (
                    cats.map((c, idx) => (
                      <div
                        key={c.category}
                        title={`${c.category}: ৳${fmt0(c.total)}`}
                        className={`h-full ${palette[idx % palette.length]} ${idx === 0 ? 'rounded-l-full' : ''} ${idx === cats.length - 1 ? 'rounded-r-full' : ''}`}
                        style={{ width: `${Math.max(2, (c.total / denom) * 100)}%` }}
                      />
                    ))
                  ) : (
                    <div className="h-full w-full bg-[#f1f3f9]" />
                  )}
                </div>
              </div>

              <div className="space-y-2 text-xs tabular-nums flex-1 max-h-[175px] overflow-y-auto pr-1">
                {cats.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No operating expenses this month.</div>
                ) : (
                  cats.map((c, idx) => {
                    const pct = Math.round((c.total / denom) * 100);
                    return (
                      <div key={c.category} className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-slate-600 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${palette[idx % palette.length]}`} />
                          <span className="truncate font-medium">{c.category}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">({c.cnt})</span>
                        </span>
                        <span className="shrink-0 flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{mask0(c.total)}</span>
                          <span className="text-[10.5px] text-slate-400 w-7 text-right">{pct}%</span>
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-3 border-t border-[#f1f3f9] flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-400">Fixed Assets (This Month)</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f4f5fb] text-slate-700">
                  {mask0(stats?.month_expenses?.fixed_assets ?? 0)}
                </span>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
