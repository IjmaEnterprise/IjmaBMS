import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  CalendarClock,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';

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
}

interface DaybookSummary {
  accounts: { id: number; name: string; type: string; opening_balance: number }[];
  cards_by_operator?: Record<string, { qty: number; face_value: number; cost_value: number }>;
  days: { date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }[];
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

export default function DashboardPage() {
  const { user } = useAuth();
  const canAccounts = user?.role === 'admin' || user?.role === 'accounts';

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [daybook, setDaybook] = useState<DaybookSummary | null>(null);
  const [showSeries, setShowSeries] = useState({ sales: true, purchases: true, profit: true });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showWalletConfig, setShowWalletConfig] = useState(false);
  const [hideZeroWallets, setHideZeroWallets] = useState(true);
  const [sideTab, setSideTab] = useState<'wallets' | 'dues'>('wallets');
  const [dueSide, setDueSide] = useState<'customers' | 'suppliers'>('customers');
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

  const todayStr = new Date().toISOString().slice(0, 10);
  const d10 = new Date();
  d10.setDate(d10.getDate() - 9);
  const [chartFrom, setChartFrom] = useState(d10.toISOString().slice(0, 10));
  const [chartTo, setChartTo] = useState(todayStr);
  const [soldDate, setSoldDate] = useState(todayStr);
  const [soldItems, setSoldItems] = useState<SoldItemRow[]>([]);

  useEffect(() => {
    api<DashboardStats>('/api/dashboard').then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    if (!canAccounts) return;
    api<DaybookSummary>(`/api/dashboard/daybook?from=${chartFrom}&to=${chartTo}`).then(setDaybook).catch(() => {});
  }, [chartFrom, chartTo, canAccounts]);

  useEffect(() => {
    api<{ days: Array<{ sold_items: SoldItemRow[] }> }>(`/api/dashboard/daily-board?from=${soldDate}&to=${soldDate}`)
      .then((res) => setSoldItems(res.days?.[0]?.sold_items || []))
      .catch(() => setSoldItems([]));
  }, [soldDate]);

  const todaySalesTotal = stats?.today_sales?.total ?? daybook?.days?.find((d) => d.date === todayStr)?.sales_total ?? 0;
  const todaySalesCount = stats?.today_sales?.count ?? 0;
  const todaySalesProfit = stats?.today_sales?.profit ?? 0;
  const monthNetProfit = stats?.month_profit?.net_profit ?? 0;
  const monthMargin = stats?.month_profit?.net_margin_pct ?? 0;
  const cashSnap = stats?.today_cash_snapshot;

  const dayMap = new Map((daybook?.days || []).map((d) => [d.date, d]));
  const chartDays: Array<{ date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }> = [];
  {
    const start = new Date(chartFrom + 'T00:00:00');
    const end = new Date(chartTo + 'T00:00:00');
    for (let dt = new Date(start), count = 0; dt <= end && count < 31; dt.setDate(dt.getDate() + 1), count++) {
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

  const accounts = daybook?.accounts || [];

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
  const circ = 2 * Math.PI * 50; // ~314.16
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
                {stats!.alerts!.open_cash_counter_count} Open Cash Counter (৳ {fmt0(stats!.alerts!.open_cash_counter_total)}) — Close Day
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
            <Link
              to="/products"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 text-xs font-semibold transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{stats?.low_stock_count} Low Stock</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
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

      {/* 4 Crisp KPI Cards (SalesPilot Airy Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          to={canAccounts ? '/cash' : '/sales'}
          className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:border-indigo-200 p-5 flex flex-col gap-3.5 transition-all"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
            <span className="text-[13px] font-semibold text-slate-600">Current Cash</span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className={`text-2xl font-extrabold tracking-tight tabular-nums ${(stats?.current_cash ?? 0) < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                ৳ {fmt0(stats?.current_cash ?? 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                Cash &amp; Bank · MFS <span className="text-slate-600 font-semibold">৳ {fmt0(stats?.mfs_balance ?? 0)}</span>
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
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ShoppingCart className="w-4 h-4" />
            </span>
            <span className="text-[13px] font-semibold text-slate-600">Today&apos;s Sales</span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                ৳ {fmt0(todaySalesTotal)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                <span className="text-indigo-600 font-semibold">{todaySalesCount} memo{todaySalesCount === 1 ? '' : 's'}</span>
                {canAccounts && todaySalesProfit > 0 ? ` · +৳${fmt0(todaySalesProfit)} profit` : ' today'}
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
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </span>
              <span className="text-[13px] font-semibold text-slate-600">This Month Net Profit</span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className={`text-2xl font-extrabold tracking-tight tabular-nums ${monthNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {monthNetProfit >= 0 ? '+' : '−'}৳ {fmt0(Math.abs(monthNetProfit))}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  {monthMargin}% net margin · Open P&amp;L →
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

      {/* Compact Today's Cash Snapshot Strip (replaces long duplicate T-Account Cash Book) */}
      {canAccounts && cashSnap && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[13.5px] font-bold text-slate-900">Today&apos;s Cash Snapshot</div>
            <div className="text-[11.5px] text-slate-400">{cashSnap.date} · Live from Cash &amp; Credit Book</div>
          </div>
          <div className="flex flex-wrap items-center gap-5 sm:gap-7 tabular-nums">
            <div>
              <div className="text-[11px] text-slate-400 font-medium">Opening</div>
              <div className="text-sm font-bold text-slate-700 mt-0.5">৳ {fmt2(cashSnap.opening_cash)}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">+ Cash In</div>
              <div className="text-sm font-bold text-emerald-600 mt-0.5">+৳ {fmt2(cashSnap.cash_in)}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">− Cash Out</div>
              <div className="text-sm font-bold text-rose-500 mt-0.5">−৳ {fmt2(cashSnap.cash_out)}</div>
            </div>
            <div className="hidden sm:block w-px h-7 bg-[#eef0f6]" />
            <div>
              <div className="text-[11px] text-slate-400 font-medium">Closing Cash</div>
              <div className={`text-sm font-extrabold mt-0.5 ${cashSnap.closing_cash < 0 ? 'text-rose-600' : 'text-indigo-600'}`}>
                ৳ {fmt2(cashSnap.closing_cash)}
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
                    Profit +৳ {fmt0(rangeProfitSum)}
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    Purchases ৳ {fmt0(rangePurchasesSum)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={chartFrom}
                  onChange={(e) => setChartFrom(e.target.value)}
                  className="px-2.5 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-[11px] text-slate-600"
                />
                <span className="text-[11px] text-slate-400">to</span>
                <input
                  type="date"
                  value={chartTo}
                  onChange={(e) => setChartTo(e.target.value)}
                  className="px-2.5 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-[11px] text-slate-600"
                />
              </div>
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
            ) : (() => {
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
                            ৳ {fmt2((chartDays[hoverIdx].sales_profit || 0) + (chartDays[hoverIdx].mfs_profit || 0))}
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
                    {/* Soft vertical day columns (SalesPilot signature) */}
                    {chartDays.map((_, i) => {
                      const cx = salesPts[i].x;
                      const barW = Math.min(34, Math.max(10, colW * 0.56));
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
                    {chartDays.map((d, i) => (
                      <span key={d.date} className={hoverIdx === i ? 'text-indigo-600 font-bold' : ''}>
                        {d.date.slice(5)}
                      </span>
                    ))}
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
                  {liquidPct}%
                </text>
                <text x="70" y="82" textAnchor="middle" className="fill-slate-400 text-[10px]">
                  Liquid
                </text>
              </svg>

              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 mt-3 text-[11.5px] text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Stock ৳{fmt0(stockPos)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Cash ৳{fmt0(cashPos)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> MFS ৳{fmt0(mfsPos)}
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
                <span className="font-bold text-amber-600">৳ {fmt0(stats?.member_deposits_payable ?? 0)}</span>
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

      {/* Bottom Row: 65% Products Sold + 35% Tabbed Side Card (Live Wallets | Top Dues) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Products Sold */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-slate-900">Products Sold</h2>
              <p className="text-[11.5px] text-slate-400">
                {soldItems.length} item{soldItems.length === 1 ? '' : 's'} on {soldDate}
              </p>
            </div>
            <input
              type="date"
              value={soldDate}
              onChange={(e) => setSoldDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-600"
            />
          </div>
          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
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
                        +৳ {fmt2(Number(it.profit || 0))}
                      </td>
                    )}
                  </tr>
                ))}
                {soldItems.length === 0 && (
                  <tr>
                    <td colSpan={canAccounts ? 6 : 5} className="px-5 py-10 text-center text-xs text-slate-400">
                      No products sold on {soldDate}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: 2-Tab Compact Side Card (Live Wallets & Cards | Top Dues Khata) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1">
              <button
                type="button"
                onClick={() => setSideTab('wallets')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  sideTab === 'wallets' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Wallets
              </button>
              <button
                type="button"
                onClick={() => setSideTab('dues')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  sideTab === 'dues' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Top Dues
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
            ) : (
              <Link to="/customers" className="text-[11px] font-semibold text-indigo-600 hover:underline">
                Open Khata →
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

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5 tabular-nums">
                {accounts
                  .filter((a) => {
                    if (hiddenWallets.includes(a.id)) return false;
                    const bal = Number(a.opening_balance || 0);
                    const opKey = a.name.split(' ')[0].toUpperCase();
                    const opCard = daybook?.cards_by_operator?.[opKey];
                    if (hideZeroWallets && bal === 0 && !(opCard && opCard.qty > 0)) return false;
                    return true;
                  })
                  .map((a) => {
                    const bal = Number(a.opening_balance || 0);
                    const opKey = a.name.split(' ')[0].toUpperCase();
                    const opCard = daybook?.cards_by_operator?.[opKey];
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
                          ৳ {fmt0(bal)}
                        </div>
                      </div>
                    );
                  })}
                {accounts.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400">No active wallets found.</div>
                )}
              </div>
            </>
          ) : (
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
          )}
        </div>
      </div>
    </div>
  );
}
