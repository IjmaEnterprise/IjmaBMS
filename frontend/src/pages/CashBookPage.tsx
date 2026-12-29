import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  TrendingUp,
  Search,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
} from 'lucide-react';
import { api } from '../api';

interface CashBookEntry {
  id: string;
  date: string;
  category: string;
  sub_category?: string;
  ref: string;
  particulars: string;
  account_id: number;
  account_name: string;
  amount: number;
  route: string;
}

interface CreditDueEntry {
  id: string;
  date: string;
  ref: string;
  party: string;
  bill: number;
  paid: number;
  due: number;
  is_return_credit?: boolean;
  route: string;
}

interface DayProfitSummary {
  sales_revenue: number;
  sales_count: number;
  cogs: number;
  sale_return_revenue: number;
  sale_return_profit: number;
  product_gross_profit: number;
  mfs_profit: number;
  card_profit: number;
  total_gross_profit: number;
  operating_expenses: number;
  net_profit: number;
}

interface PeriodProfitSummary extends DayProfitSummary {
  net_sales_revenue: number;
  gross_margin_pct: number;
  net_margin_pct: number;
  operating_expenses_by_category: Record<string, number>;
  excluded_fixed_assets: number;
  excluded_security_deposits: number;
  excluded_owner_drawings: number;
}

interface CashBookDay {
  date: string;
  opening_cash: number;
  cash_in: CashBookEntry[];
  cash_out: CashBookEntry[];
  total_in: number;
  total_out: number;
  closing_cash: number;
  is_balanced: boolean;
  due_sales: CreditDueEntry[];
  due_purchases: CreditDueEntry[];
  total_due_sales: number;
  total_due_purchases: number;
  in_by_category: Record<string, number>;
  out_by_category: Record<string, number>;
  profit: DayProfitSummary;
}

interface CashBookData {
  from: string;
  to: string;
  account_id: number | null;
  accounts: Array<{ id: number; name: string; type: string; balance: number }>;
  period_opening_cash: number;
  period_total_in: number;
  period_total_out: number;
  period_closing_cash: number;
  period_due_sales: number;
  period_due_purchases: number;
  in_by_category: Record<string, number>;
  out_by_category: Record<string, number>;
  period_profit: PeriodProfitSummary;
  days: CashBookDay[];
  reconciled_with_forward_ledger: boolean;
}

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];

const CAT_DOT: Record<string, string> = {
  Capital: '#059669',
  'Cash Sale': '#2563eb',
  'Due Received': '#0d9488',
  'Mobile / MFS': '#4f46e5',
  'Card Sale': '#6366f1',
  'Purchase Return': '#0891b2',
  'Purchase Paid': '#e11d48',
  'Supplier Due': '#b91c1c',
  'Operating Expense': '#d97706',
  'Fixed Asset': '#7c3aed',
  'Security Deposit': '#9333ea',
  'Owner Drawing': '#db2777',
  'Sale Return': '#dc2626',
  'SIM / Wallet Load': '#ea580c',
  'MFS Cash-Out': '#f97316',
  'Card Purchase': '#b45309',
  'Wallet Transfer': '#475569',
  'Account Transfer': '#64748b',
  'Cash Adjustment': '#0f766e',
  'Member Deposit / Loan': '#7c3aed',
  'Deposit / Loan Return': '#e11d48',
};

const fmtNum = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function getDayLabels(iso: string) {
  const dt = new Date(`${iso}T00:00:00`);
  const wd = Number.isNaN(dt.getTime()) ? 0 : dt.getDay();
  return { en: WEEKDAYS_EN[wd], bn: WEEKDAYS_BN[wd], shortEn: WEEKDAYS_EN[wd].slice(0, 3) };
}

function getBangladeshWeekRange() {
  const now = new Date();
  const wd = now.getDay();
  const daysSinceSat = (wd + 1) % 7;
  const sat = new Date(now);
  sat.setDate(now.getDate() - daysSinceSat);
  const fri = new Date(sat);
  fri.setDate(sat.getDate() + 6);
  const todayIso = now.toISOString().slice(0, 10);
  const friIso = fri.toISOString().slice(0, 10);
  return {
    from: sat.toISOString().slice(0, 10),
    to: friIso > todayIso ? todayIso : friIso,
  };
}

export default function CashBookPage() {
  const navigate = useNavigate();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const [searchParams, setSearchParams] = useSearchParams();

  const today = new Date().toISOString().slice(0, 10);
  const initialView = searchParams.get('view');
  const initialRange = useMemo(() => {
    if (initialView === 'profit') {
      return { from: today.slice(0, 7) + '-01', to: today };
    }
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return { from: d.toISOString().slice(0, 10), to: today };
  }, [today, initialView]);

  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [activePreset, setActivePreset] = useState<string>(initialView === 'profit' ? 'month' : 'last7');
  const [accountId, setAccountId] = useState('');
  const [data, setData] = useState<CashBookData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [viewMode, setViewMode] = useState<'daily' | 'summary' | 'profit'>(
    initialView === 'profit' ? 'profit' : initialView === 'summary' ? 'summary' : 'daily'
  );
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dayIdx, setDayIdx] = useState(0);

  useEffect(() => {
    const v = searchParams.get('view');
    if (v === 'profit' || v === 'summary' || v === 'daily') {
      setViewMode(v);
    }
  }, [searchParams]);

  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmtNum(n)}`);
  const mSigned = (n: number) => (privacyMode ? '৳ •••' : n < 0 ? `−৳ ${fmtNum(Math.abs(n))}` : `৳ ${fmtNum(n)}`);
  const mProfit = (n: number) => (privacyMode ? '৳ •••' : n < 0 ? `−৳ ${fmtNum(Math.abs(n))}` : `+৳ ${fmtNum(n)}`);

  const load = useCallback(async (f: string, t: string, acc: string) => {
    if (f > t) {
      setErr('"From" date cannot be after "To" date.');
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ from: f, to: t });
      if (acc) qs.set('account_id', acc);
      const res = await api<CashBookData>(`/api/accounting/cash-book?${qs.toString()}`);
      setData(res);
      const active = res.days.filter(
        (d) =>
          d.cash_in.length > 0 ||
          d.cash_out.length > 0 ||
          d.due_sales.length > 0 ||
          d.due_purchases.length > 0
      );
      const len = active.length > 0 ? active.length : res.days.length;
      setDayIdx(Math.max(0, len - 1));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load Cash & Bank ledger');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(from, to, accountId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleDays = useMemo(() => {
    if (!data) return [];
    const active = data.days.filter(
      (d) =>
        d.cash_in.length > 0 ||
        d.cash_out.length > 0 ||
        d.due_sales.length > 0 ||
        d.due_purchases.length > 0 ||
        (d.profit &&
          (d.profit.sales_revenue > 0 ||
            d.profit.mfs_profit !== 0 ||
            d.profit.card_profit !== 0 ||
            d.profit.operating_expenses > 0 ||
            d.profit.sale_return_revenue > 0))
    );
    return active.length > 0 ? active : data.days;
  }, [data]);

  const profitVisibleDays = useMemo(() => {
    if (!data) return [];
    const active = data.days.filter(
      (d) =>
        d.profit &&
        (d.profit.sales_revenue > 0 ||
          d.profit.mfs_profit !== 0 ||
          d.profit.card_profit !== 0 ||
          d.profit.operating_expenses > 0 ||
          d.profit.sale_return_revenue > 0)
    );
    return active.length > 0 ? active : data.days;
  }, [data]);

  const safeDayIdx = Math.min(Math.max(0, dayIdx), Math.max(0, visibleDays.length - 1));
  const currentDay = visibleDays[safeDayIdx] || null;

  // Proper keyboard arrow navigation with complete dependency array
  useEffect(() => {
    if (viewMode !== 'daily' || visibleDays.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') setDayIdx((i) => Math.min(visibleDays.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setDayIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewMode, visibleDays.length]);

  const allCategories = useMemo(() => {
    if (!data) return [];
    return Array.from(
      new Set([...Object.keys(data.in_by_category || {}), ...Object.keys(data.out_by_category || {})])
    ).sort();
  }, [data]);

  const applyPreset = (preset: 'today' | 'week' | 'last7' | 'month' | 'lastMonth') => {
    let f = today;
    let t = today;
    if (preset === 'week') {
      const r = getBangladeshWeekRange();
      f = r.from;
      t = r.to;
    } else if (preset === 'last7') {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      f = d.toISOString().slice(0, 10);
    } else if (preset === 'month') {
      f = today.slice(0, 7) + '-01';
    } else if (preset === 'lastMonth') {
      const now = new Date();
      f = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1)).toISOString().slice(0, 10);
      t = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0)).toISOString().slice(0, 10);
    }
    setActivePreset(preset);
    setFrom(f);
    setTo(t);
    load(f, t, accountId);
  };

  const switchTab = (next: 'daily' | 'summary' | 'profit') => {
    setViewMode(next);
    if (next === 'daily') setSearchParams({});
    else setSearchParams({ view: next });
  };

  const exportCsv = () => {
    if (!data) return;
    const header =
      'Date,Day,Opening Cash,Cash In,Cash Out,Closing Cash,Due Sales,Due Purchases,Product Sales,FIFO COGS,Product Gross Profit,MFS & Card Profit,Operating Expenses,Day Net Profit\n';
    const rows = visibleDays
      .map((d) => {
        const lbl = getDayLabels(d.date).en;
        const p = d.profit;
        return [
          d.date,
          lbl,
          d.opening_cash.toFixed(2),
          d.total_in.toFixed(2),
          d.total_out.toFixed(2),
          d.closing_cash.toFixed(2),
          d.total_due_sales.toFixed(2),
          d.total_due_purchases.toFixed(2),
          (p?.sales_revenue ?? 0).toFixed(2),
          (p?.cogs ?? 0).toFixed(2),
          (p?.product_gross_profit ?? 0).toFixed(2),
          ((p?.mfs_profit ?? 0) + (p?.card_profit ?? 0)).toFixed(2),
          (p?.operating_expenses ?? 0).toFixed(2),
          (p?.net_profit ?? 0).toFixed(2),
        ].join(',');
      })
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash_bank_ledger_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filterCashRows = useCallback(
    (rows: CashBookEntry[]) => {
      const q = search.trim().toLowerCase();
      return rows.filter((r) => {
        if (catFilter && r.category !== catFilter) return false;
        if (
          q &&
          !(
            r.particulars.toLowerCase().includes(q) ||
            r.ref.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q)
          )
        ) {
          return false;
        }
        return true;
      });
    },
    [catFilter, search]
  );

  const filterDueRows = useCallback(
    (rows: CreditDueEntry[]) => {
      const q = search.trim().toLowerCase();
      if (!q) return rows;
      return rows.filter((r) => r.party.toLowerCase().includes(q) || r.ref.toLowerCase().includes(q));
    },
    [search]
  );

  const hasEntryFilter = Boolean(catFilter || search.trim());
  const allAccountsTotal = useMemo(
    () => (data?.accounts || []).reduce((s, a) => s + Number(a.balance || 0), 0),
    [data]
  );

  return (
    <div className="space-y-5">
      {/* Header + 3 Clean View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Cash &amp; Bank</h1>
            {data && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  data.reconciled_with_forward_ledger
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {data.reconciled_with_forward_ledger ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" /> Reconciled
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3" /> Check Ledger
                  </>
                )}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Daily cash flow, bank balances, credit activity &amp; accrual Profit &amp; Loss
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-[#eceef5] bg-white p-1 text-xs gap-0.5">
          <button
            type="button"
            onClick={() => switchTab('daily')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'daily' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Daily Cash Book
          </button>
          <button
            type="button"
            onClick={() => switchTab('summary')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'summary' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Range Summary
          </button>
          <button
            type="button"
            onClick={() => switchTab('profit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'profit'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100/70'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Profit &amp; Loss
          </button>
        </div>
      </div>

      {/* Unified Compact Filter & Account Switcher Card */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Quick Date Presets + Custom Range */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['today', 'Today'],
                ['week', 'This Week'],
                ['last7', '7D'],
                ['month', 'This Month'],
                ['lastMonth', 'Last Month'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  activePreset === key
                    ? 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                    : 'bg-[#f8f9fc] text-slate-600 border border-[#eceef5] hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}

            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setActivePreset('custom');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setActivePreset('custom');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
              />
              <button
                type="button"
                onClick={() => load(from, to, accountId)}
                disabled={loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
              >
                <Calendar className="w-3.5 h-3.5" /> {loading ? '...' : 'Apply'}
              </button>
            </div>
          </div>

          {/* Search, Category Filter & Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'daily' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search memo, party..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700 w-40 focus:outline-none focus:bg-white focus:border-indigo-400"
                  />
                </div>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700"
                >
                  <option value="">All Categories</option>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {hasEntryFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatFilter('');
                      setSearch('');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#f4f5fb] text-indigo-600 text-xs font-semibold hover:bg-indigo-50"
                  >
                    Reset
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
            >
              <Download className="w-3.5 h-3.5 text-indigo-500" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Live Cash & Bank Account Pills (1-click scope switcher) */}
        {data && data.accounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#f1f3f9]">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Accounts:</span>
            <button
              type="button"
              onClick={() => {
                setAccountId('');
                load(from, to, '');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold border transition tabular-nums ${
                !accountId
                  ? 'bg-indigo-500 text-white border-indigo-500 shadow-xs'
                  : 'bg-[#f8f9fc] text-slate-600 border-[#eceef5] hover:border-indigo-300'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>All Cash &amp; Bank</span>
              <span className={!accountId ? 'text-indigo-100 font-bold' : 'text-slate-900 font-bold'}>
                {mSigned(allAccountsTotal)}
              </span>
            </button>
            {data.accounts.map((acc) => {
              const active = accountId === String(acc.id);
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    const next = active ? '' : String(acc.id);
                    setAccountId(next);
                    load(from, to, next);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold border transition tabular-nums ${
                    active
                      ? 'bg-indigo-500 text-white border-indigo-500 shadow-xs'
                      : 'bg-white text-slate-600 border-[#eceef5] hover:border-indigo-300'
                  }`}
                >
                  {acc.type === 'bank' ? <Landmark className="w-3 h-3 opacity-75" /> : <Wallet className="w-3 h-3 opacity-75" />}
                  <span>{acc.name}</span>
                  <span className={active ? 'text-indigo-100 font-bold' : acc.balance < 0 ? 'text-rose-600 font-bold' : 'text-slate-800 font-bold'}>
                    {mSigned(acc.balance)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {err && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-semibold">
          {err}
        </div>
      )}

      {/* 4 Clean Period KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">Opening Cash ({data.from})</div>
              <div className={`text-lg font-extrabold truncate mt-0.5 ${data.period_opening_cash < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {mSigned(data.period_opening_cash)}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">Total Cash In</div>
              <div className="text-lg font-extrabold text-emerald-600 truncate mt-0.5">
                +{m(data.period_total_in)}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">Total Cash Out</div>
              <div className="text-lg font-extrabold text-rose-600 truncate mt-0.5">
                −{m(data.period_total_out)}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-indigo-200 shadow-[0_2px_10px_rgba(99,102,241,0.06)] p-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-indigo-500">Closing Cash ({data.to})</div>
              <div className={`text-lg font-extrabold truncate mt-0.5 ${data.period_closing_cash < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {mSigned(data.period_closing_cash)}
              </div>
              {data.period_profit && (
                <button
                  type="button"
                  onClick={() => switchTab('profit')}
                  className="text-[10.5px] font-semibold text-emerald-600 hover:underline mt-0.5 print:hidden"
                >
                  Net Profit: {mProfit(data.period_profit.net_profit)} →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {loading && !data && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-12 text-center text-xs text-slate-400">
          Loading Cash &amp; Bank ledger...
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: DAILY CASH BOOK (Modern Clean 2-Column Dr. / Cr. Cards)        */}
      {/* ===================================================================== */}
      {data && viewMode === 'daily' && (
        visibleDays.length > 0 && currentDay ? (() => {
          const lbl = getDayLabels(currentDay.date);
          const inRows = filterCashRows(currentDay.cash_in);
          const outRows = filterCashRows(currentDay.cash_out);
          const dueS = filterDueRows(currentDay.due_sales);
          const dueP = filterDueRows(currentDay.due_purchases);

          const filteredInSum = inRows.reduce((s, r) => s + Number(r.amount || 0), 0);
          const filteredOutSum = outRows.reduce((s, r) => s + Number(r.amount || 0), 0);

          const openIsDr = currentDay.opening_cash >= 0;
          const closeIsCr = currentDay.closing_cash >= 0;
          const totalDr = +(
            (openIsDr ? currentDay.opening_cash : 0) +
            currentDay.total_in +
            (!closeIsCr ? Math.abs(currentDay.closing_cash) : 0)
          ).toFixed(2);
          const totalCr = +(
            (!openIsDr ? Math.abs(currentDay.opening_cash) : 0) +
            currentDay.total_out +
            (closeIsCr ? currentDay.closing_cash : 0)
          ).toFixed(2);

          return (
            <div className="space-y-4">
              {/* Slim Single-Row Day Switcher Bar */}
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] px-3.5 py-2.5 flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  disabled={safeDayIdx <= 0}
                  onClick={() => setDayIdx(Math.max(0, safeDayIdx - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-35 shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>

                <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0 py-0.5">
                  {visibleDays.map((d, i) => {
                    const dl = getDayLabels(d.date);
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setDayIdx(i)}
                        className={`px-3 py-1 rounded-xl text-xs whitespace-nowrap transition shrink-0 ${
                          i === safeDayIdx
                            ? 'bg-indigo-500 text-white font-bold shadow-xs'
                            : 'text-slate-600 hover:bg-[#f4f5fb] font-medium'
                        }`}
                      >
                        {dl.shortEn} · {d.date.slice(5)}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={safeDayIdx >= visibleDays.length - 1}
                  onClick={() => setDayIdx(Math.min(visibleDays.length - 1, safeDayIdx + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-35 shrink-0"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Active Day Header Banner */}
              <div className="bg-white rounded-2xl border border-[#eef0f6] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {lbl.en}, {currentDay.date}{' '}
                    <span className="text-xs font-normal text-slate-400">({lbl.bn})</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {currentDay.cash_in.length} receipt{currentDay.cash_in.length === 1 ? '' : 's'} · {currentDay.cash_out.length} payment{currentDay.cash_out.length === 1 ? '' : 's'}
                    {currentDay.is_balanced && <span className="text-emerald-600 font-semibold ml-2">· Dr = Cr Balanced ✓</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-400">Open: </span>
                    <b className="text-slate-800">{mSigned(currentDay.opening_cash)}</b>
                  </div>
                  <div>
                    <span className="text-slate-400">In: </span>
                    <b className="text-emerald-600">+{m(currentDay.total_in)}</b>
                  </div>
                  <div>
                    <span className="text-slate-400">Out: </span>
                    <b className="text-rose-600">−{m(currentDay.total_out)}</b>
                  </div>
                  <div className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-700 font-extrabold">
                    Close: {mSigned(currentDay.closing_cash)}
                  </div>
                </div>
              </div>

              {/* Modern 2-Column Dr. (Cash In) | Cr. (Cash Out) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* LEFT CARD: CASH RECEIVED (Dr.) */}
                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex items-center justify-between bg-emerald-50/40">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                        Dr. · Cash Received (জমা)
                      </span>
                    </div>
                    <span className="text-xs font-extrabold text-emerald-700 tabular-nums">
                      +{m(hasEntryFilter ? filteredInSum : currentDay.total_in)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px] text-left">
                      <thead className="bg-white border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                        <tr>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-3 py-2.5">Particulars</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                        {!hasEntryFilter && openIsDr && (
                          <tr className="bg-indigo-50/35">
                            <td className="px-4 py-2.5 text-[11px] font-bold uppercase text-indigo-600">Opening</td>
                            <td className="px-3 py-2.5 font-semibold text-slate-700">Opening Cash b/d</td>
                            <td className="px-4 py-2.5 text-right font-bold text-indigo-700">{m(currentDay.opening_cash)}</td>
                          </tr>
                        )}
                        {inRows.map((r) => (
                          <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: CAT_DOT[r.category] || '#64748b' }} />
                                {r.category}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              <span>{r.particulars}</span>
                              <button
                                type="button"
                                onClick={() => navigate(r.route)}
                                className="ml-1.5 text-[11px] font-mono text-slate-400 hover:text-indigo-600 hover:underline print:no-underline"
                              >
                                {r.ref}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                              {m(r.amount)}
                            </td>
                          </tr>
                        ))}
                        {inRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-4 py-6 text-center text-xs text-slate-400">
                              {hasEntryFilter ? 'No matching cash receipts.' : 'No cash receipts on this day.'}
                            </td>
                          </tr>
                        )}
                        {!hasEntryFilter && !closeIsCr && (
                          <tr className="bg-rose-50/50">
                            <td className="px-4 py-2.5 text-[11px] font-bold uppercase text-rose-600">Closing</td>
                            <td className="px-3 py-2.5 font-semibold text-rose-700">Closing Overdraft c/d</td>
                            <td className="px-4 py-2.5 text-right font-bold text-rose-700">{m(Math.abs(currentDay.closing_cash))}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot className="bg-[#f8f9fc] border-t border-[#eef0f6] font-extrabold text-slate-900 tabular-nums">
                        <tr>
                          <td colSpan={2} className="px-4 py-2.5 text-right text-[11px] uppercase tracking-wide text-slate-500">
                            {hasEntryFilter ? 'Filtered Receipts' : 'Total Dr.'}
                          </td>
                          <td className="px-4 py-2.5 text-right">{m(hasEntryFilter ? filteredInSum : totalDr)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* RIGHT CARD: CASH OUT (Cr.) */}
                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex items-center justify-between bg-rose-50/40">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      <span className="text-xs font-bold uppercase tracking-wide text-rose-800">
                        Cr. · Cash Out (খরচ / প্রদান)
                      </span>
                    </div>
                    <span className="text-xs font-extrabold text-rose-700 tabular-nums">
                      −{m(hasEntryFilter ? filteredOutSum : currentDay.total_out)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px] text-left">
                      <thead className="bg-white border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                        <tr>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-3 py-2.5">Particulars</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                        {!hasEntryFilter && !openIsDr && (
                          <tr className="bg-rose-50/50">
                            <td className="px-4 py-2.5 text-[11px] font-bold uppercase text-rose-600">Opening</td>
                            <td className="px-3 py-2.5 font-semibold text-rose-700">Opening Overdraft b/d</td>
                            <td className="px-4 py-2.5 text-right font-bold text-rose-700">{m(Math.abs(currentDay.opening_cash))}</td>
                          </tr>
                        )}
                        {outRows.map((r) => (
                          <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: CAT_DOT[r.category] || '#64748b' }} />
                                {r.category}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              <span>{r.particulars}</span>
                              <button
                                type="button"
                                onClick={() => navigate(r.route)}
                                className="ml-1.5 text-[11px] font-mono text-slate-400 hover:text-indigo-600 hover:underline print:no-underline"
                              >
                                {r.ref}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-rose-600 whitespace-nowrap">
                              {m(r.amount)}
                            </td>
                          </tr>
                        ))}
                        {outRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-4 py-6 text-center text-xs text-slate-400">
                              {hasEntryFilter ? 'No matching cash payments.' : 'No cash payments on this day.'}
                            </td>
                          </tr>
                        )}
                        {!hasEntryFilter && closeIsCr && (
                          <tr className="bg-emerald-50/45">
                            <td className="px-4 py-2.5 text-[11px] font-bold uppercase text-emerald-700">Closing</td>
                            <td className="px-3 py-2.5 font-semibold text-emerald-800">Ending Cash Balance c/d</td>
                            <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700">{m(currentDay.closing_cash)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot className="bg-[#f8f9fc] border-t border-[#eef0f6] font-extrabold text-slate-900 tabular-nums">
                        <tr>
                          <td colSpan={2} className="px-4 py-2.5 text-right text-[11px] uppercase tracking-wide text-slate-500">
                            {hasEntryFilter ? 'Filtered Payments' : 'Total Cr.'}
                          </td>
                          <td className="px-4 py-2.5 text-right">{m(hasEntryFilter ? filteredOutSum : totalCr)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>

              {/* Non-Cash Credit Activity (only shown when present — zero empty clutter!) */}
              {(dueS.length > 0 || dueP.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {dueS.length > 0 && (
                    <div className="bg-white rounded-2xl border border-amber-200/80 overflow-hidden">
                      <div className="px-4 py-2.5 bg-amber-50/60 border-b border-amber-100 flex items-center justify-between text-xs font-bold text-amber-900">
                        <span>Due Sales · বাকি বিক্রি (Non-Cash)</span>
                        <span className="tabular-nums">{mSigned(currentDay.total_due_sales)}</span>
                      </div>
                      <div className="divide-y divide-[#f5f6fa] text-xs tabular-nums">
                        {dueS.map((r) => (
                          <div key={r.id} className="px-4 py-2 flex items-center justify-between gap-2 hover:bg-[#f8f9fc]">
                            <div className="truncate">
                              <span className="font-semibold text-slate-800">{r.party}</span>
                              <button type="button" onClick={() => navigate(r.route)} className="ml-1.5 font-mono text-[11px] text-slate-400 hover:text-indigo-600 hover:underline">
                                {r.ref}
                              </button>
                            </div>
                            <div className="text-right shrink-0">
                              <span className={`font-bold ${r.due < 0 ? 'text-emerald-600' : 'text-amber-700'}`}>{mSigned(r.due)}</span>
                              <span className="text-[10.5px] text-slate-400 ml-2">Bill {m(r.bill)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {dueP.length > 0 && (
                    <div className="bg-white rounded-2xl border border-violet-200/80 overflow-hidden">
                      <div className="px-4 py-2.5 bg-violet-50/60 border-b border-violet-100 flex items-center justify-between text-xs font-bold text-violet-900">
                        <span>Due Purchases · বাকি ক্রয় (Non-Cash)</span>
                        <span className="tabular-nums">{mSigned(currentDay.total_due_purchases)}</span>
                      </div>
                      <div className="divide-y divide-[#f5f6fa] text-xs tabular-nums">
                        {dueP.map((r) => (
                          <div key={r.id} className="px-4 py-2 flex items-center justify-between gap-2 hover:bg-[#f8f9fc]">
                            <div className="truncate">
                              <span className="font-semibold text-slate-800">{r.party}</span>
                              <button type="button" onClick={() => navigate(r.route)} className="ml-1.5 font-mono text-[11px] text-slate-400 hover:text-indigo-600 hover:underline">
                                {r.ref}
                              </button>
                            </div>
                            <div className="text-right shrink-0">
                              <span className={`font-bold ${r.due < 0 ? 'text-emerald-600' : 'text-violet-700'}`}>{mSigned(r.due)}</span>
                              <span className="text-[10.5px] text-slate-400 ml-2">Bill {m(r.bill)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Slim Day Accrual P&L Strip */}
              {currentDay.profit && (() => {
                const dp = currentDay.profit;
                const mfsCard = +(dp.mfs_profit + dp.card_profit).toFixed(2);
                const isPos = dp.net_profit >= 0;
                return (
                  <div className="bg-white rounded-2xl border border-[#eef0f6] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className={`inline-flex items-center gap-1 font-bold ${isPos ? 'text-emerald-700' : 'text-rose-700'}`}>
                        <TrendingUp className="w-3.5 h-3.5" /> Day P&amp;L:
                      </span>
                      <span>Sales <b className="text-slate-900">{m(dp.sales_revenue)}</b></span>
                      <span>− COGS <b className="text-slate-700">{m(dp.cogs)}</b></span>
                      <span>= GP <b className="text-emerald-700">{m(dp.product_gross_profit)}</b></span>
                      {mfsCard !== 0 && <span>+ MFS/Card <b className="text-indigo-600">{m(mfsCard)}</b></span>}
                      <span>− Exp <b className="text-rose-600">{m(dp.operating_expenses)}</b></span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`text-sm font-extrabold ${isPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                        Net: {mProfit(dp.net_profit)}
                      </span>
                      <button
                        type="button"
                        onClick={() => switchTab('profit')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold print:hidden"
                      >
                        Full P&amp;L →
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })() : (
          <div className="bg-white rounded-2xl border border-[#eef0f6] p-12 text-center text-xs text-slate-400">
            No transactions in this date range.
          </div>
        )
      )}

      {/* ===================================================================== */}
      {/* TAB 2: RANGE SUMMARY REGISTER + CATEGORY BREAKDOWN                    */}
      {/* ===================================================================== */}
      {data && viewMode === 'summary' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Day-by-Day Cash &amp; Credit Register ({data.from} → {data.to})
                </div>
                <p className="text-[11px] text-slate-400">
                  {visibleDays.length} active day{visibleDays.length === 1 ? '' : 's'} · Click Open to inspect any day&apos;s entries
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold">
                  Due Sales: {mSigned(data.period_due_sales)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 font-semibold">
                  Due Purchases: {mSigned(data.period_due_purchases)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-3 py-3 text-right">Opening</th>
                    <th className="px-3 py-3 text-right">+ Cash In</th>
                    <th className="px-3 py-3 text-right">− Cash Out</th>
                    <th className="px-3 py-3 text-right">= Closing</th>
                    <th className="px-3 py-3 text-right">Due Sales</th>
                    <th className="px-3 py-3 text-right">Due Pur.</th>
                    <th className="px-3 py-3 text-right">Net Profit</th>
                    <th className="px-4 py-3 text-right print:hidden"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {visibleDays.map((d, idx) => {
                    const lbl = getDayLabels(d.date);
                    return (
                      <tr key={d.date} className="hover:bg-[#f8f9fc] transition-colors">
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{d.date}</div>
                          <div className="text-[11px] text-slate-400">{lbl.en} ({lbl.bn})</div>
                        </td>
                        <td className={`px-3 py-3 text-right font-medium ${d.opening_cash < 0 ? 'text-rose-600' : 'text-slate-600'}`}>
                          {mSigned(d.opening_cash)}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-emerald-600">
                          {d.total_in > 0 ? `+${m(d.total_in)}` : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-rose-600">
                          {d.total_out > 0 ? `−${m(d.total_out)}` : <span className="text-slate-300">—</span>}
                        </td>
                        <td className={`px-3 py-3 text-right font-extrabold ${d.closing_cash < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                          {mSigned(d.closing_cash)}
                        </td>
                        <td className="px-3 py-3 text-right text-amber-700 font-semibold">
                          {d.due_sales.length > 0 ? mSigned(d.total_due_sales) : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-right text-violet-700 font-semibold">
                          {d.due_purchases.length > 0 ? mSigned(d.total_due_purchases) : <span className="text-slate-300">—</span>}
                        </td>
                        <td className={`px-3 py-3 text-right font-bold ${(d.profit?.net_profit ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {d.profit && (d.profit.total_gross_profit !== 0 || d.profit.operating_expenses !== 0)
                            ? mProfit(d.profit.net_profit)
                            : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setDayIdx(idx);
                              switchTab('daily');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-500 text-indigo-600 hover:text-white text-[11px] font-semibold transition"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[#f8f9fc] border-t border-[#eef0f6] font-extrabold text-slate-900 tabular-nums">
                  <tr>
                    <td className="px-5 py-3 text-xs uppercase tracking-wide text-slate-500">Period Total</td>
                    <td className="px-3 py-3 text-right">{mSigned(data.period_opening_cash)}</td>
                    <td className="px-3 py-3 text-right text-emerald-700">+{m(data.period_total_in)}</td>
                    <td className="px-3 py-3 text-right text-rose-700">−{m(data.period_total_out)}</td>
                    <td className="px-3 py-3 text-right text-indigo-700">{mSigned(data.period_closing_cash)}</td>
                    <td className="px-3 py-3 text-right text-amber-700">{mSigned(data.period_due_sales)}</td>
                    <td className="px-3 py-3 text-right text-violet-700">{mSigned(data.period_due_purchases)}</td>
                    <td className={`px-3 py-3 text-right ${(data.period_profit?.net_profit ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {data.period_profit ? mProfit(data.period_profit.net_profit) : '—'}
                    </td>
                    <td className="print:hidden" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Period Category Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wide text-emerald-700 flex justify-between border-b border-[#f1f3f9] pb-2">
                <span>Cash Received by Category</span>
                <span className="tabular-nums">+{m(data.period_total_in)}</span>
              </div>
              {Object.entries(data.in_by_category).length > 0 ? (
                <div className="space-y-2 text-xs">
                  {Object.entries(data.in_by_category)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cat, amt]) => (
                      <div key={cat} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                          <span className="w-2 h-2 rounded-full" style={{ background: CAT_DOT[cat] || '#64748b' }} />
                          {cat}
                        </span>
                        <span className="font-bold tabular-nums text-emerald-600">{m(amt)}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-2">No cash receipts in this range.</div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wide text-rose-700 flex justify-between border-b border-[#f1f3f9] pb-2">
                <span>Cash Out by Category</span>
                <span className="tabular-nums">−{m(data.period_total_out)}</span>
              </div>
              {Object.entries(data.out_by_category).length > 0 ? (
                <div className="space-y-2 text-xs">
                  {Object.entries(data.out_by_category)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cat, amt]) => (
                      <div key={cat} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                          <span className="w-2 h-2 rounded-full" style={{ background: CAT_DOT[cat] || '#64748b' }} />
                          {cat}
                        </span>
                        <span className="font-bold tabular-nums text-rose-600">{m(amt)}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-2">No cash payments in this range.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: PROFIT & LOSS STATEMENT (Clean Modern SalesPilot Style)        */}
      {/* ===================================================================== */}
      {data && viewMode === 'profit' && data.period_profit && (() => {
        const pp = data.period_profit;
        const isNetPos = pp.net_profit >= 0;
        const cogsPct = pp.net_sales_revenue > 0 ? Math.min(100, (pp.cogs / pp.net_sales_revenue) * 100) : 0;
        const gpPct = pp.net_sales_revenue > 0 ? Math.max(0, Math.min(100, pp.gross_margin_pct)) : 0;
        const opexPct = pp.net_sales_revenue > 0 ? Math.min(100, (pp.operating_expenses / pp.net_sales_revenue) * 100) : 0;
        const netPctAbs = pp.net_sales_revenue > 0 ? Math.min(100, Math.abs(pp.net_margin_pct)) : 0;
        const totalExcluded = +(
          pp.excluded_fixed_assets +
          pp.excluded_security_deposits +
          pp.excluded_owner_drawings
        ).toFixed(2);
        const periodCashDelta = +(data.period_total_in - data.period_total_out).toFixed(2);
        const opexCats = Object.entries(pp.operating_expenses_by_category || {}).sort((a, b) => b[1] - a[1]);

        return (
          <div className="space-y-5">
            {/* Main P&L Card */}
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3 bg-[#fafbfe]">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                    Profit &amp; Loss Statement (লাভ-ক্ষতি · FIFO Accrual)
                  </div>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">
                    {data.from} → {data.to}
                    <span className="text-xs font-normal text-slate-400 ml-2">
                      · {pp.sales_count} sale{pp.sales_count === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[11px] font-semibold text-slate-400">
                    True Net Profit ({pp.net_margin_pct.toFixed(1)}% margin)
                  </div>
                  <div className={`text-2xl font-extrabold ${isNetPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {mProfit(pp.net_profit)}
                  </div>
                </div>
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left 7 cols: Waterfall */}
                <div className="lg:col-span-7 border border-[#eef0f6] rounded-xl overflow-hidden">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Line Item</th>
                        <th className="px-4 py-2.5 text-right w-36">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          Product Sales Revenue <span className="text-[11px] font-normal text-slate-400">({pp.sales_count} memos)</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-indigo-600">{m(pp.sales_revenue)}</td>
                      </tr>
                      {pp.sale_return_revenue > 0 && (
                        <tr>
                          <td className="px-4 py-2 text-slate-500 pl-7">Less: Sales Returns</td>
                          <td className="px-4 py-2 text-right text-rose-600">−{m(pp.sale_return_revenue)}</td>
                        </tr>
                      )}
                      <tr>
                        <td className="px-4 py-2 text-slate-500 pl-7">Less: Cost of Goods Sold (FIFO COGS)</td>
                        <td className="px-4 py-2 text-right text-rose-600">−{m(pp.cogs)}</td>
                      </tr>
                      {pp.sale_return_profit !== 0 && (
                        <tr>
                          <td className="px-4 py-2 text-slate-500 pl-7">Less: Sale Return Profit Reversal</td>
                          <td className="px-4 py-2 text-right text-rose-600">−{m(pp.sale_return_profit)}</td>
                        </tr>
                      )}
                      <tr className="bg-indigo-50/40 font-bold">
                        <td className="px-4 py-2.5 text-slate-800">Product Gross Profit</td>
                        <td className="px-4 py-2.5 text-right text-indigo-700">{m(pp.product_gross_profit)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-500 pl-7">Add: Mobile / MFS Commission Profit</td>
                        <td className="px-4 py-2 text-right text-emerald-600">+{m(pp.mfs_profit)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-500 pl-7">Add: Recharge Card Profit</td>
                        <td className="px-4 py-2 text-right text-emerald-600">+{m(pp.card_profit)}</td>
                      </tr>
                      <tr className="bg-[#f8f9fc] font-bold">
                        <td className="px-4 py-2.5 text-slate-900">
                          Total Gross Profit <span className="text-[11px] text-emerald-600">({pp.gross_margin_pct.toFixed(1)}%)</span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-700">{m(pp.total_gross_profit)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-500 pl-7">Less: Operating Expenses</td>
                        <td className="px-4 py-2 text-right font-semibold text-rose-600">−{m(pp.operating_expenses)}</td>
                      </tr>
                      <tr className={isNetPos ? 'bg-emerald-50/70 font-extrabold' : 'bg-rose-50/70 font-extrabold'}>
                        <td className={`px-4 py-3 ${isNetPos ? 'text-emerald-900' : 'text-rose-900'}`}>
                          TRUE NET PROFIT (নিট লাভ)
                        </td>
                        <td className={`px-4 py-3 text-right text-base ${isNetPos ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {mProfit(pp.net_profit)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Right 5 cols: Margin Bars + Expense Breakdown */}
                <div className="lg:col-span-5 space-y-3.5">
                  <div className="rounded-xl border border-[#eef0f6] bg-[#fafbfe] p-4 space-y-2.5 text-xs">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Margin Breakdown</div>
                    {[
                      { label: 'FIFO Cost of Goods', pct: cogsPct, color: 'bg-slate-400', text: 'text-slate-600' },
                      { label: 'Gross Profit Margin', pct: gpPct, color: 'bg-indigo-500', text: 'text-indigo-600' },
                      { label: 'Operating Expenses', pct: opexPct, color: 'bg-amber-500', text: 'text-amber-600' },
                      {
                        label: isNetPos ? 'Net Profit Margin' : 'Net Loss Margin',
                        pct: netPctAbs,
                        color: isNetPos ? 'bg-emerald-500' : 'bg-rose-500',
                        text: isNetPos ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold',
                      },
                    ].map((bar) => (
                      <div key={bar.label}>
                        <div className="flex justify-between mb-1 tabular-nums">
                          <span className="text-slate-600">{bar.label}</span>
                          <span className={`font-semibold ${bar.text}`}>{bar.pct.toFixed(1)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
                          <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${bar.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-[#eef0f6] bg-white p-4 space-y-2 text-xs">
                    <div className="flex justify-between text-[11px] font-bold uppercase tracking-wide text-rose-700 border-b border-[#f1f3f9] pb-1.5">
                      <span>Operating Expenses</span>
                      <span className="tabular-nums">−{m(pp.operating_expenses)}</span>
                    </div>
                    {opexCats.length > 0 ? (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {opexCats.map(([cat, amt]) => (
                          <div key={cat} className="flex justify-between tabular-nums">
                            <span className="text-slate-600">{cat}</span>
                            <span className="font-semibold text-rose-600">{m(amt)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-400">No operating expenses in this period.</div>
                    )}
                  </div>

                  {totalExcluded > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-[11px] text-amber-900">
                      <b>Excluded from P&amp;L (Balance Sheet items):</b> Fixed Assets {m(pp.excluded_fixed_assets)}, Deposits {m(pp.excluded_security_deposits)}, Drawings {m(pp.excluded_owner_drawings)}.
                    </div>
                  )}
                </div>
              </div>

              {/* Accountant Bridge */}
              <div className="px-5 pb-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                    <div className="text-[10.5px] text-slate-400">Earned Net Profit</div>
                    <div className={`text-sm font-extrabold mt-0.5 ${isNetPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {mProfit(pp.net_profit)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                    <div className="text-[10.5px] text-slate-400">New Credit Sales (Pending)</div>
                    <div className="text-sm font-extrabold text-amber-600 mt-0.5">{mSigned(data.period_due_sales)}</div>
                  </div>
                  <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                    <div className="text-[10.5px] text-slate-400">Assets / Deposits / Drawings</div>
                    <div className="text-sm font-extrabold text-violet-600 mt-0.5">{m(totalExcluded)}</div>
                  </div>
                  <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                    <div className="text-[10.5px] text-slate-400">Net Cash Flow (In − Out)</div>
                    <div className={`text-sm font-extrabold mt-0.5 ${periodCashDelta >= 0 ? 'text-indigo-600' : 'text-rose-600'}`}>
                      {mProfit(periodCashDelta)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Day-by-Day P&L Table */}
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#f1f3f9] font-bold text-slate-900 text-sm">
                Day-by-Day Profit &amp; Loss ({profitVisibleDays.length} days)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                    <tr>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-3 py-3 text-right">Sales</th>
                      <th className="px-3 py-3 text-right">COGS</th>
                      <th className="px-3 py-3 text-right">Product GP</th>
                      <th className="px-3 py-3 text-right">MFS + Card</th>
                      <th className="px-3 py-3 text-right">Expenses</th>
                      <th className="px-3 py-3 text-right">Net Profit</th>
                      <th className="px-4 py-3 text-right print:hidden"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {profitVisibleDays.map((d) => {
                      const dp = d.profit;
                      const mfsCard = +(dp.mfs_profit + dp.card_profit).toFixed(2);
                      const visIdx = visibleDays.findIndex((v) => v.date === d.date);
                      return (
                        <tr key={d.date} className="hover:bg-[#f8f9fc]">
                          <td className="px-5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                            {d.date}
                            {dp.sales_count > 0 && (
                              <span className="text-[11px] font-normal text-slate-400 ml-1.5">({dp.sales_count})</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-medium text-indigo-600">
                            {dp.sales_revenue > 0 ? m(dp.sales_revenue) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-500">
                            {dp.cogs > 0 ? m(dp.cogs) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-emerald-600">
                            {dp.product_gross_profit !== 0 ? m(dp.product_gross_profit) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right text-indigo-600">
                            {mfsCard !== 0 ? m(mfsCard) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right text-rose-600">
                            {dp.operating_expenses > 0 ? `−${m(dp.operating_expenses)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-extrabold ${dp.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {mProfit(dp.net_profit)}
                          </td>
                          <td className="px-4 py-2.5 text-right print:hidden">
                            {visIdx >= 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDayIdx(visIdx);
                                  switchTab('daily');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-500 text-indigo-600 hover:text-white text-[11px] font-semibold transition"
                              >
                                Open <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
