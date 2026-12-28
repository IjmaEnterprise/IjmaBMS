import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  TrendingUp,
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

const fmt = (n: number) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtSigned = (n: number) => (n < 0 ? `−৳ ${fmt(Math.abs(n))}` : `৳ ${fmt(n)}`);
const fmtProfit = (n: number) => (n < 0 ? `−৳ ${fmt(Math.abs(n))}` : `+৳ ${fmt(n)}`);

function getDayLabels(iso: string) {
  const dt = new Date(`${iso}T00:00:00`);
  const wd = Number.isNaN(dt.getTime()) ? 0 : dt.getDay();
  return { en: WEEKDAYS_EN[wd], bn: WEEKDAYS_BN[wd], shortEn: WEEKDAYS_EN[wd].slice(0, 3) };
}

function getBangladeshWeekRange() {
  // Saturday -> Friday business week containing today
  const now = new Date();
  const wd = now.getDay(); // 0 Sun .. 6 Sat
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
  const [searchParams] = useSearchParams();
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
  const [accountId, setAccountId] = useState('');
  const [data, setData] = useState<CashBookData | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const [viewMode, setViewMode] = useState<'summary' | 'book' | 'profit' | 'all'>(
    initialView === 'profit' || initialView === 'summary' || initialView === 'all' ? initialView : 'book'
  );
  const [paperTheme, setPaperTheme] = useState<'khata' | 'clean'>('khata');
  const [showEmptyDays, setShowEmptyDays] = useState(false);
  const [showProfitCol, setShowProfitCol] = useState(true);
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');

  const [pageIdx, setPageIdx] = useState(0);
  const [flipDir, setFlipDir] = useState<'next' | 'prev' | null>(null);

  const load = async (f = from, t = to, acc = accountId) => {
    setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ from: f, to: t });
      if (acc) qs.set('account_id', acc);
      const res = await api<CashBookData>(`/api/accounting/cash-book?${qs.toString()}`);
      setData(res);
      // Default to the most recent active day in book mode
      const activeDays = res.days.filter(
        (d) => d.cash_in.length || d.cash_out.length || d.due_sales.length || d.due_purchases.length
      );
      const listLen = showEmptyDays ? res.days.length : activeDays.length || res.days.length;
      setPageIdx(Math.max(0, listLen - 1));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load Cash Book');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const visibleDays = useMemo(() => {
    if (!data) return [];
    if (showEmptyDays) return data.days;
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
  }, [data, showEmptyDays]);

  const profitVisibleDays = useMemo(() => {
    if (!data) return [];
    if (showEmptyDays) return data.days;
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
  }, [data, showEmptyDays]);

  useEffect(() => {
    if (pageIdx >= visibleDays.length && visibleDays.length > 0) {
      setPageIdx(visibleDays.length - 1);
    }
  }, [visibleDays.length, pageIdx]);

  const allCategories = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>([
      ...Object.keys(data.in_by_category || {}),
      ...Object.keys(data.out_by_category || {}),
    ]);
    return Array.from(set).sort();
  }, [data]);

  const turnPage = (delta: number) => {
    const next = pageIdx + delta;
    if (next < 0 || next >= visibleDays.length || flipDir) return;
    setFlipDir(delta > 0 ? 'next' : 'prev');
    setTimeout(() => {
      setPageIdx(next);
    }, 240);
    setTimeout(() => {
      setFlipDir(null);
    }, 520);
  };

  const jumpToDay = (idx: number) => {
    if (idx === pageIdx || idx < 0 || idx >= visibleDays.length || flipDir) return;
    const dir = idx > pageIdx ? 'next' : 'prev';
    setFlipDir(dir);
    setTimeout(() => setPageIdx(idx), 240);
    setTimeout(() => setFlipDir(null), 520);
  };

  const openDayInBook = (idx: number) => {
    setPageIdx(idx);
    setViewMode('book');
  };

  // Keyboard arrow navigation in Book Flip mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (viewMode !== 'book') return;
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') turnPage(1);
      if (e.key === 'ArrowLeft') turnPage(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
      const firstPrev = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
      const lastPrev = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0));
      f = firstPrev.toISOString().slice(0, 10);
      t = lastPrev.toISOString().slice(0, 10);
    }
    setFrom(f);
    setTo(t);
    load(f, t, accountId);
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
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash_credit_profit_book_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filterCashRows = (rows: CashBookEntry[]) => {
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
  };

  const filterDueRows = (rows: CreditDueEntry[]) => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.party.toLowerCase().includes(q) || r.ref.toLowerCase().includes(q)
    );
  };

  const renderSpread = (day: CashBookDay, idx: number, interactive: boolean) => {
    const lbl = getDayLabels(day.date);
    const inRows = filterCashRows(day.cash_in);
    const outRows = filterCashRows(day.cash_out);
    const dueS = filterDueRows(day.due_sales);
    const dueP = filterDueRows(day.due_purchases);

    const openIsDr = day.opening_cash >= 0;
    const closeIsCr = day.closing_cash >= 0;

    // Double-entry total (Dr === Cr ALWAYS!)
    const totalDr = +(
      (openIsDr ? day.opening_cash : 0) +
      day.total_in +
      (!closeIsCr ? Math.abs(day.closing_cash) : 0)
    ).toFixed(2);
    const totalCr = +(
      (!openIsDr ? Math.abs(day.opening_cash) : 0) +
      day.total_out +
      (closeIsCr ? day.closing_cash : 0)
    ).toFixed(2);

    const leftLineCount = (openIsDr ? 1 : 0) + inRows.length + (!closeIsCr ? 1 : 0);
    const rightLineCount = (!openIsDr ? 1 : 0) + outRows.length + (closeIsCr ? 1 : 0);
    const maxLines = Math.max(leftLineCount, rightLineCount, 6);
    const leftBlanks = Math.max(0, maxLines - leftLineCount);
    const rightBlanks = Math.max(0, maxLines - rightLineCount);

    const inCatEntries = Object.entries(day.in_by_category || {});
    const outCatEntries = Object.entries(day.out_by_category || {});

    const isKhata = paperTheme === 'khata';

    return (
      <div key={day.date} className="cb-book-stage print:break-after-page">
        <div className={isKhata ? 'cb-book-cover' : 'cb-clean-cover'}>
          <div className={isKhata ? 'cb-pages-stack' : 'cb-clean-stack'}>
            <div className={`cb-spread ${isKhata ? 'cb-paper-khata' : 'cb-paper-clean'} grid grid-cols-1 lg:grid-cols-2`}>
              {interactive && flipDir && (
                <div className={`cb-turn-leaf ${flipDir === 'next' ? 'cb-flip-next' : 'cb-flip-prev'}`} />
              )}

              {/* LEFT PAGE: CASH RECEIVED (Dr.) + DUE SALES */}
              <div className="lg:pr-5 pb-6 flex flex-col justify-between">
                <div>
                  <div className="px-5 pt-4 pb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-800">
                        Dr. · Cash Received (জমা)
                      </div>
                      <div className="text-base font-extrabold text-slate-900 mt-0.5">
                        {lbl.en}, <span className="font-semibold text-slate-700">{day.date}</span>
                        <span className="text-xs font-normal text-slate-500 ml-1.5">({lbl.bn})</span>
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-500 tabular-nums">
                      Cash In: <b className="text-emerald-700">+৳ {fmt(day.total_in)}</b>
                    </div>
                  </div>

                  <div className="overflow-x-auto px-3">
                    <table className={`cb-table ${isKhata ? 'cb-table-khata' : 'cb-table-clean'}`}>
                      <thead>
                        <tr>
                          <th className="text-left w-32">Category</th>
                          <th className="text-left">Particulars</th>
                          <th className="text-right w-28">Amount (৳)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {openIsDr && (
                          <tr className="cb-row-opening">
                            <td>
                              <span className="text-[10.5px] uppercase tracking-wider font-bold">Opening</span>
                            </td>
                            <td>To Opening Cash b/d</td>
                            <td className="text-right tabular-nums">{fmt(day.opening_cash)}</td>
                          </tr>
                        )}
                        {inRows.map((r) => (
                          <tr key={r.id} className="hover:bg-amber-50/70">
                            <td>
                              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700 whitespace-nowrap">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: CAT_DOT[r.category] || '#64748b' }}
                                />
                                {r.category}
                              </span>
                            </td>
                            <td className="text-slate-800">
                              <span>{r.particulars}</span>
                              <button
                                type="button"
                                onClick={() => navigate(r.route)}
                                title={`Open in ${r.route}`}
                                className="ml-1.5 text-[11px] font-mono text-slate-400 hover:text-blue-600 hover:underline print:no-underline"
                              >
                                {r.ref}
                              </button>
                            </td>
                            <td className="text-right font-semibold tabular-nums text-emerald-800">
                              {fmt(r.amount)}
                            </td>
                          </tr>
                        ))}
                        {Array.from({ length: leftBlanks }).map((_, i) => (
                          <tr key={`lb-${i}`}>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                          </tr>
                        ))}
                        {!closeIsCr && (
                          <tr className="cb-row-overdraft">
                            <td>
                              <span className="text-[10.5px] uppercase tracking-wider font-bold">Closing</span>
                            </td>
                            <td>To Closing Overdraft c/d</td>
                            <td className="text-right tabular-nums">{fmt(Math.abs(day.closing_cash))}</td>
                          </tr>
                        )}
                        <tr className="cb-row-total">
                          <td colSpan={2} className="text-right text-[11px] uppercase tracking-wider text-slate-600">
                            Total Dr.
                          </td>
                          <td className="text-right tabular-nums">৳ {fmt(totalDr)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Separate Non-Cash Credit Strip: DUE SALES */}
                  <div className="mx-3 mt-4 rounded-lg border border-amber-300/70 bg-amber-50/45 overflow-hidden">
                    <div className="px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-amber-900">
                      <span>Due Sales · বাকি বিক্রি (Customer Credit)</span>
                      <span className="tabular-nums">Total: {fmtSigned(day.total_due_sales)}</span>
                    </div>
                    {dueS.length > 0 ? (
                      <table className="cb-due-table">
                        <thead>
                          <tr>
                            <th className="text-left">Customer / Memo</th>
                            <th className="text-right">Bill / Paid</th>
                            <th className="text-right">Due (৳)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dueS.map((r) => (
                            <tr key={r.id}>
                              <td>
                                <span className="font-medium text-slate-800">{r.party}</span>{' '}
                                <button
                                  type="button"
                                  onClick={() => navigate(r.route)}
                                  className="font-mono text-[10.5px] text-slate-400 hover:text-blue-600 hover:underline"
                                >
                                  {r.ref}
                                </button>
                              </td>
                              <td className="text-right text-[11px] text-slate-500 tabular-nums">
                                ৳{fmt(r.bill)}
                                {r.paid > 0 ? ` · Paid ৳${fmt(r.paid)}` : ''}
                              </td>
                              <td
                                className={`text-right font-bold tabular-nums ${
                                  r.due < 0 ? 'text-emerald-700' : 'text-amber-900'
                                }`}
                              >
                                {fmtSigned(r.due)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="px-3 py-2 text-[11px] text-slate-400 border-t border-amber-200/60">
                        No credit / due sales on {day.date}.
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {inCatEntries.length > 0 ? (
                      inCatEntries.map(([k, v]) => (
                        <span key={k}>
                          {k}: <b className="text-slate-700 tabular-nums">৳{fmt(v)}</b>
                        </span>
                      ))
                    ) : (
                      <span>No cash receipts</span>
                    )}
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-400">
                    Page {String(idx * 2 + 1).padStart(2, '0')}
                  </span>
                </div>
              </div>

              {/* RIGHT PAGE: CASH OUT (Cr.) + DUE PURCHASES */}
              <div className="lg:pl-5 pb-6 flex flex-col justify-between border-t-2 lg:border-t-0 border-amber-200/80">
                <div>
                  <div className="px-5 pt-4 pb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-widest text-rose-800">
                        Cr. · Cash Out (খরচ / প্রদান)
                      </div>
                      <div className="text-sm font-semibold text-slate-600 mt-1 flex items-center gap-2">
                        <span>
                          Ending Cash:{' '}
                          <b className={`tabular-nums ${day.closing_cash < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                            {fmtSigned(day.closing_cash)}
                          </b>
                        </span>
                        {day.is_balanced && (
                          <span className="inline-flex items-center gap-0.5 text-[10.5px] text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Balanced
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-500 tabular-nums">
                      Cash Out: <b className="text-rose-700">−৳ {fmt(day.total_out)}</b>
                    </div>
                  </div>

                  <div className="overflow-x-auto px-3">
                    <table className={`cb-table ${isKhata ? 'cb-table-khata' : 'cb-table-clean'}`}>
                      <thead>
                        <tr>
                          <th className="text-left w-32">Category</th>
                          <th className="text-left">Particulars</th>
                          <th className="text-right w-28">Amount (৳)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!openIsDr && (
                          <tr className="cb-row-overdraft">
                            <td>
                              <span className="text-[10.5px] uppercase tracking-wider font-bold">Opening</span>
                            </td>
                            <td>By Opening Overdraft b/d</td>
                            <td className="text-right tabular-nums">{fmt(Math.abs(day.opening_cash))}</td>
                          </tr>
                        )}
                        {outRows.map((r) => (
                          <tr key={r.id} className="hover:bg-amber-50/70">
                            <td>
                              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700 whitespace-nowrap">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: CAT_DOT[r.category] || '#64748b' }}
                                />
                                {r.category}
                              </span>
                            </td>
                            <td className="text-slate-800">
                              <span>{r.particulars}</span>
                              <button
                                type="button"
                                onClick={() => navigate(r.route)}
                                title={`Open in ${r.route}`}
                                className="ml-1.5 text-[11px] font-mono text-slate-400 hover:text-blue-600 hover:underline print:no-underline"
                              >
                                {r.ref}
                              </button>
                            </td>
                            <td className="text-right font-semibold tabular-nums text-rose-800">
                              {fmt(r.amount)}
                            </td>
                          </tr>
                        ))}
                        {Array.from({ length: rightBlanks }).map((_, i) => (
                          <tr key={`rb-${i}`}>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                            <td>&nbsp;</td>
                          </tr>
                        ))}
                        {closeIsCr && (
                          <tr className="cb-row-ending">
                            <td>
                              <span className="text-[10.5px] uppercase tracking-wider font-bold">Ending</span>
                            </td>
                            <td>By Final Cash Balance c/d</td>
                            <td className="text-right tabular-nums">{fmt(day.closing_cash)}</td>
                          </tr>
                        )}
                        <tr className="cb-row-total">
                          <td colSpan={2} className="text-right text-[11px] uppercase tracking-wider text-slate-600">
                            Total Cr.
                          </td>
                          <td className="text-right tabular-nums">৳ {fmt(totalCr)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Separate Non-Cash Credit Strip: DUE PURCHASES */}
                  <div className="mx-3 mt-4 rounded-lg border border-purple-300/70 bg-purple-50/35 overflow-hidden">
                    <div className="px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-purple-900">
                      <span>Due Purchases · বাকি ক্রয় (Supplier Credit)</span>
                      <span className="tabular-nums">Total: {fmtSigned(day.total_due_purchases)}</span>
                    </div>
                    {dueP.length > 0 ? (
                      <table className="cb-due-table">
                        <thead>
                          <tr>
                            <th className="text-left">Supplier / Memo</th>
                            <th className="text-right">Bill / Paid</th>
                            <th className="text-right">Due (৳)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dueP.map((r) => (
                            <tr key={r.id}>
                              <td>
                                <span className="font-medium text-slate-800">{r.party}</span>{' '}
                                <button
                                  type="button"
                                  onClick={() => navigate(r.route)}
                                  className="font-mono text-[10.5px] text-slate-400 hover:text-blue-600 hover:underline"
                                >
                                  {r.ref}
                                </button>
                              </td>
                              <td className="text-right text-[11px] text-slate-500 tabular-nums">
                                ৳{fmt(r.bill)}
                                {r.paid > 0 ? ` · Paid ৳${fmt(r.paid)}` : ''}
                              </td>
                              <td
                                className={`text-right font-bold tabular-nums ${
                                  r.due < 0 ? 'text-emerald-700' : 'text-purple-900'
                                }`}
                              >
                                {fmtSigned(r.due)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="px-3 py-2 text-[11px] text-slate-400 border-t border-purple-200/60">
                        No credit / due purchases on {day.date}.
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {outCatEntries.length > 0 ? (
                      outCatEntries.map(([k, v]) => (
                        <span key={k}>
                          {k}: <b className="text-slate-700 tabular-nums">৳{fmt(v)}</b>
                        </span>
                      ))
                    ) : (
                      <span>No cash payments</span>
                    )}
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-400">
                    Page {String(idx * 2 + 2).padStart(2, '0')}
                  </span>
                </div>
              </div>

              {/* Interactive Curled Corners in Book Flip Mode */}
              {interactive && idx > 0 && (
                <button
                  type="button"
                  onClick={() => turnPage(-1)}
                  title={`Previous day (${visibleDays[idx - 1].date})`}
                  className="print:hidden cb-corner cb-corner-left"
                  aria-label="Previous Page"
                />
              )}
              {interactive && idx < visibleDays.length - 1 && (
                <button
                  type="button"
                  onClick={() => turnPage(1)}
                  title={`Next day (${visibleDays[idx + 1].date})`}
                  className="print:hidden cb-corner cb-corner-right"
                  aria-label="Next Page"
                />
              )}
            </div>
          </div>
        </div>

        {/* Daily Accrual Profit & Loss Memo Strip (Strictly Separate from Cash Drawer) */}
        {day.profit && (() => {
          const dp = day.profit;
          const mfsCard = +(dp.mfs_profit + dp.card_profit).toFixed(2);
          const isPos = dp.net_profit >= 0;
          return (
            <div
              className={`mt-2.5 rounded-xl border border-dashed px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                isPos
                  ? 'border-emerald-400/80 bg-emerald-50/60 text-emerald-950'
                  : 'border-rose-400/80 bg-rose-50/60 text-rose-950'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Day Profit &amp; Loss Memo · {day.date} (Accrual — Separate from Cash Drawer)
                </div>
                <div className="text-[11.5px] text-slate-700 tabular-nums">
                  Sales <b className="text-blue-800">৳{fmt(dp.sales_revenue)}</b> − FIFO COGS{' '}
                  <b className="text-slate-800">৳{fmt(dp.cogs)}</b>
                  {dp.sale_return_profit !== 0 && (
                    <>
                      {' '}− Return Rev. <b className="text-rose-700">৳{fmt(dp.sale_return_profit)}</b>
                    </>
                  )}{' '}
                  = Product GP <b className="text-emerald-800">৳{fmt(dp.product_gross_profit)}</b>
                  {mfsCard !== 0 && (
                    <>
                      {' '}+ MFS/Card <b className="text-indigo-700">৳{fmt(mfsCard)}</b>
                    </>
                  )}{' '}
                  − Operating Exp <b className="text-rose-700">৳{fmt(dp.operating_expenses)}</b>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">Day Net Profit</div>
                  <div className={`text-base font-extrabold ${isPos ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {fmtProfit(dp.net_profit)}
                  </div>
                </div>
                {interactive && (
                  <button
                    type="button"
                    onClick={() => setViewMode('profit')}
                    className="print:hidden px-2.5 py-1.5 rounded-lg bg-white/90 border border-emerald-300 hover:bg-emerald-100/70 text-emerald-900 text-[11px] font-semibold whitespace-nowrap"
                  >
                    Full Period P&amp;L →
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <div className="cashbook-root space-y-5">
      <style>{`
        .cb-book-stage { perspective: 2200px; }
        .cb-book-cover {
          background: linear-gradient(135deg, #3b2f23 0%, #261e16 100%);
          padding: 10px 12px 14px;
          border-radius: 14px;
          box-shadow: 0 18px 40px rgba(15, 23, 42, 0.18), 0 4px 10px rgba(15, 23, 42, 0.12);
        }
        .cb-clean-cover {
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          overflow: hidden;
          background: #ffffff;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
        }
        .cb-pages-stack {
          position: relative;
          background: #fdfbf4;
          border-radius: 6px;
          box-shadow:
            -4px 0 0 -1px #f3ede0,
            -7px 0 0 -2px #e5dcc8,
            4px 0 0 -1px #f3ede0,
            7px 0 0 -2px #e5dcc8,
            0 4px 12px rgba(0, 0, 0, 0.16);
          overflow: hidden;
        }
        .cb-clean-stack { position: relative; background: #ffffff; overflow: hidden; }
        .cb-spread { position: relative; min-height: 490px; }
        .cb-paper-khata { background-color: #fdfbf4; color: #1e293b; }
        .cb-paper-clean { background-color: #ffffff; color: #1e293b; }
        @media (min-width: 1024px) {
          .cb-paper-khata::before {
            content: '';
            position: absolute;
            top: 0; bottom: 0; left: 50%;
            width: 32px;
            transform: translateX(-50%);
            background: linear-gradient(90deg, rgba(30,20,10,0) 0%, rgba(30,20,10,0.04) 28%, rgba(30,20,10,0.13) 47%, rgba(160,40,40,0.45) 50%, rgba(30,20,10,0.11) 53%, rgba(30,20,10,0.04) 72%, rgba(30,20,10,0) 100%);
            pointer-events: none;
            z-index: 10;
          }
          .cb-paper-clean::before {
            content: '';
            position: absolute;
            top: 0; bottom: 0; left: 50%;
            width: 1px;
            background: #cbd5e1;
            pointer-events: none;
            z-index: 10;
          }
        }
        .cb-turn-leaf {
          position: absolute;
          top: 0; bottom: 0;
          width: 50%;
          background: linear-gradient(90deg, #f6f0e1 0%, #fdfbf4 18%, #fdfbf4 88%, #efe7d4 100%);
          z-index: 30;
          pointer-events: none;
          backface-visibility: hidden;
        }
        .cb-flip-next {
          right: 0;
          transform-origin: left center;
          animation: cbFlipNext 500ms cubic-bezier(0.32, 0.08, 0.24, 1) forwards;
        }
        .cb-flip-prev {
          left: 0;
          transform-origin: right center;
          animation: cbFlipPrev 500ms cubic-bezier(0.32, 0.08, 0.24, 1) forwards;
        }
        @keyframes cbFlipNext {
          0%   { transform: rotateY(0deg); opacity: 0.96; box-shadow: -8px 0 24px rgba(0,0,0,0.18); }
          45%  { transform: rotateY(-88deg); opacity: 1; box-shadow: -20px 0 36px rgba(0,0,0,0.28); }
          100% { transform: rotateY(-178deg); opacity: 0; }
        }
        @keyframes cbFlipPrev {
          0%   { transform: rotateY(0deg); opacity: 0.96; box-shadow: 8px 0 24px rgba(0,0,0,0.18); }
          45%  { transform: rotateY(88deg); opacity: 1; box-shadow: 20px 0 36px rgba(0,0,0,0.28); }
          100% { transform: rotateY(178deg); opacity: 0; }
        }
        .cb-corner {
          position: absolute;
          bottom: 0;
          width: 42px;
          height: 42px;
          z-index: 25;
          cursor: pointer;
          border: none;
          padding: 0;
          transition: width 180ms ease, height 180ms ease;
        }
        .cb-corner-right {
          right: 0;
          background: linear-gradient(315deg, #e5dac2 0%, #f5eedc 46%, rgba(0,0,0,0.08) 50%, transparent 52%);
          border-top-left-radius: 6px;
        }
        .cb-corner-right:hover { width: 58px; height: 58px; }
        .cb-corner-left {
          left: 0;
          background: linear-gradient(45deg, #e5dac2 0%, #f5eedc 46%, rgba(0,0,0,0.08) 50%, transparent 52%);
          border-top-right-radius: 6px;
        }
        .cb-corner-left:hover { width: 58px; height: 58px; }
        .cb-table { width: 100%; border-collapse: collapse; }
        .cb-table-khata th {
          border-top: 1.5px solid #b45353;
          border-bottom: 2px double #b45353;
          border-right: 1px solid #e6c6c6;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: #64748b;
          padding: 7px 9px;
          background: rgba(246, 240, 224, 0.55);
        }
        .cb-table-khata td {
          border-bottom: 1px solid #d9e6f2;
          border-right: 1px solid #ebd0d0;
          padding: 6.5px 9px;
          font-size: 12.5px;
          height: 34px;
          vertical-align: middle;
        }
        .cb-table-clean th {
          border-top: 1.5px solid #334155;
          border-bottom: 2px double #334155;
          border-right: 1px solid #e2e8f0;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: #475569;
          padding: 7px 9px;
          background: #f8fafc;
        }
        .cb-table-clean td {
          border-bottom: 1px solid #e2e8f0;
          border-right: 1px solid #e2e8f0;
          padding: 6.5px 9px;
          font-size: 12.5px;
          height: 34px;
          vertical-align: middle;
        }
        .cb-table th:last-child, .cb-table td:last-child { border-right: none; }
        .cb-row-opening td { background: rgba(239, 246, 255, 0.65); color: #1e3a8a; font-weight: 700; }
        .cb-row-ending td { background: rgba(236, 253, 245, 0.72); color: #065f46; font-weight: 700; }
        .cb-row-overdraft td { background: rgba(254, 242, 242, 0.78); color: #991b1b; font-weight: 700; }
        .cb-row-total td {
          border-top: 1.5px solid #6b2121 !important;
          border-bottom: 4px double #6b2121 !important;
          background: rgba(245, 238, 218, 0.72);
          font-weight: 800;
          color: #0f172a;
          height: 38px;
        }
        .cb-table-clean .cb-row-total td {
          border-top: 1.5px solid #0f172a !important;
          border-bottom: 4px double #0f172a !important;
          background: #f1f5f9;
        }
        .cb-due-col { border-left: 2px dashed #c8a97e !important; }
        .cb-due-table { width: 100%; border-collapse: collapse; }
        .cb-due-table th {
          border-top: 1px dashed #c4a77d;
          border-bottom: 1px solid #d4b991;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
          color: #78716c;
          padding: 5px 8px;
          background: rgba(244, 235, 212, 0.45);
        }
        .cb-due-table td {
          border-bottom: 1px solid #e7e0ce;
          padding: 5px 8px;
          font-size: 12px;
          color: #334155;
        }
        .cb-due-table tr:last-child td { border-bottom: none; }
        @media print {
          .cb-book-cover { background: none !important; padding: 0 !important; box-shadow: none !important; }
          .cb-pages-stack { box-shadow: none !important; }
        }
      `}</style>

      {/* Top Page Title & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </span>
              Cash &amp; Credit Book
            </h1>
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
                    <CheckCircle2 className="w-3 h-3" /> Reconciled ✓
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
            Daily hand-ruled Cash Book (Dr. Receipts / Cr. Payments) with separate Due Sales, Due Purchases &amp; Profit
          </p>
        </div>

        {/* 4 View Modes */}
        <div className="inline-flex flex-wrap rounded-xl border border-[#eceef5] bg-white p-1 text-xs gap-0.5">
          <button
            type="button"
            onClick={() => setViewMode('book')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'book' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Book Flip (Daily Pages)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('summary')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'summary' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Week / Range Summary
          </button>
          <button
            type="button"
            onClick={() => setViewMode('profit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'profit'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100/70'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Profit &amp; Loss (লাভ-ক্ষতি)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
              viewMode === 'all' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            All Pages (Print)
          </button>
        </div>
      </div>

      {/* Filters & Controls Bar */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
              <select
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value);
                  load(from, to, e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="">All Cash &amp; Bank</option>
                {(data?.accounts || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => load(from, to, accountId)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-50"
            >
              <Calendar className="w-3.5 h-3.5" /> {loading ? 'Loading...' : 'Apply'}
            </button>
            <div className="flex flex-wrap gap-1 text-xs">
              <button type="button" onClick={() => applyPreset('today')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium">
                Today
              </button>
              <button type="button" onClick={() => applyPreset('week')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium">
                This Week
              </button>
              <button type="button" onClick={() => applyPreset('last7')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium">
                7 Days
              </button>
              <button type="button" onClick={() => applyPreset('month')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium">
                This Month
              </button>
              <button type="button" onClick={() => applyPreset('lastMonth')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium">
                Last Month
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            >
              <option value="">All Categories</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Search memo, party..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs w-40"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showEmptyDays}
                onChange={(e) => setShowEmptyDays(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>All Dates</span>
            </label>
            <button
              type="button"
              onClick={() => setPaperTheme((t) => (t === 'khata' ? 'clean' : 'khata'))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium"
            >
              {paperTheme === 'khata' ? 'Khata Paper' : 'Clean White'}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>
      </div>

      {err && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
          {err}
        </div>
      )}

      {/* Book Flip Navigation Ribbon */}
      {data && viewMode === 'book' && visibleDays.length > 0 && (
        <div className="print:hidden bg-white rounded-xl border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={pageIdx <= 0 || !!flipDir}
            onClick={() => turnPage(-1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" /> Previous Page
          </button>

          <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
            {visibleDays.map((d, i) => {
              const lbl = getDayLabels(d.date);
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => jumpToDay(i)}
                  className={`px-2.5 py-1 rounded-md text-xs whitespace-nowrap transition ${
                    i === pageIdx
                      ? 'bg-amber-900 text-amber-50 font-bold shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 font-medium'
                  }`}
                >
                  {lbl.shortEn} · {d.date.slice(5)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={pageIdx >= visibleDays.length - 1 || !!flipDir}
            onClick={() => turnPage(1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
          >
            Next Page <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* VIEW 1: BOOK FLIP (DAILY 2-PAGE SPREAD) */}
      {data && viewMode === 'book' && (
        visibleDays.length > 0 ? (
          <div className="space-y-2">
            {renderSpread(visibleDays[Math.min(pageIdx, visibleDays.length - 1)], Math.min(pageIdx, visibleDays.length - 1), true)}
            <p className="text-center text-[11px] text-slate-400 print:hidden">
              Tip: Click the curled bottom-left / bottom-right paper corners or press ← / → arrow keys to turn pages.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
            No transactions in this date range.
          </div>
        )
      )}

      {/* VIEW 2: WHOLE WEEK / RANGE SUMMARY (Opening + Cash In - Cash Out = Closing + Due Sales/Purchases) */}
      {data && viewMode === 'summary' && (
        <div className="space-y-5">
          <div
            className={`rounded-xl border overflow-hidden ${
              paperTheme === 'khata'
                ? 'bg-[#fdfbf4] border-[#d6c8a5] shadow-md'
                : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div
              className="px-5 py-4 border-b border-amber-200/80 space-y-3"
              style={{ background: paperTheme === 'khata' ? 'rgba(246, 239, 218, 0.65)' : '#f8fafc' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-amber-900">
                    Cash &amp; Credit Summary Register
                  </div>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">
                    {data.from} &nbsp;→&nbsp; {data.to}
                    <span className="text-xs font-medium text-slate-500 ml-2">
                      · {visibleDays.length} day{visibleDays.length !== 1 ? 's' : ''} shown
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <label className="print:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 cursor-pointer select-none font-medium">
                    <input
                      type="checkbox"
                      checked={showProfitCol}
                      onChange={(e) => setShowProfitCol(e.target.checked)}
                      className="rounded border-emerald-400"
                    />
                    <span>Show Profit Column</span>
                  </label>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
                    Due Sales: <b>{fmtSigned(data.period_due_sales)}</b>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-300 text-purple-900">
                    Due Purchases: <b>{fmtSigned(data.period_due_purchases)}</b>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
                <div className="px-3.5 py-2.5 rounded-lg bg-white/90 border border-blue-200">
                  <div className="text-[10.5px] text-slate-500">Period Opening Cash</div>
                  <div className={`text-sm font-extrabold ${data.period_opening_cash < 0 ? 'text-rose-700' : 'text-blue-900'}`}>
                    {fmtSigned(data.period_opening_cash)}
                  </div>
                </div>
                <div className="px-3.5 py-2.5 rounded-lg bg-white/90 border border-emerald-200">
                  <div className="text-[10.5px] text-slate-500">+ Total Cash Received</div>
                  <div className="text-sm font-extrabold text-emerald-700">+৳ {fmt(data.period_total_in)}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-lg bg-white/90 border border-rose-200">
                  <div className="text-[10.5px] text-slate-500">− Total Cash Out</div>
                  <div className="text-sm font-extrabold text-rose-700">−৳ {fmt(data.period_total_out)}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-lg bg-slate-900 text-white">
                  <div className="text-[10.5px] text-slate-300">= Final Closing Cash</div>
                  <div className={`text-sm font-extrabold ${data.period_closing_cash < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                    {fmtSigned(data.period_closing_cash)}
                  </div>
                </div>
                {data.period_profit && (
                  <button
                    type="button"
                    onClick={() => setViewMode('profit')}
                    title="Click to open full Profit & Loss statement"
                    className={`text-left px-3.5 py-2.5 rounded-lg border-2 transition ${
                      data.period_profit.net_profit >= 0
                        ? 'bg-emerald-50 border-emerald-400 hover:bg-emerald-100/80'
                        : 'bg-rose-50 border-rose-400 hover:bg-rose-100/80'
                    }`}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-900 flex items-center justify-between">
                      <span>★ Net Profit (Accrual)</span>
                      <span className="font-mono text-[10px] opacity-75">
                        {data.period_profit.net_margin_pct.toFixed(1)}%
                      </span>
                    </div>
                    <div
                      className={`text-sm font-extrabold ${
                        data.period_profit.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {fmtProfit(data.period_profit.net_profit)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      GP ৳{fmt(data.period_profit.total_gross_profit)} − Exp ৳{fmt(data.period_profit.operating_expenses)}
                    </div>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto px-3 py-3">
              <table className={`cb-table ${paperTheme === 'khata' ? 'cb-table-khata' : 'cb-table-clean'}`}>
                <thead>
                  <tr>
                    <th className="text-left">Day &amp; Date</th>
                    <th className="text-right">Opening (৳)</th>
                    <th className="text-right">+ Cash In (৳)</th>
                    <th className="text-right">− Cash Out (৳)</th>
                    <th className="text-right">= Closing (৳)</th>
                    <th className="text-right cb-due-col text-amber-800">Due Sales (বাকি বিক্রি)</th>
                    <th className="text-right text-purple-800">Due Purchases (বাকি ক্রয়)</th>
                    {showProfitCol && (
                      <th className="text-right text-emerald-900 border-l-2 border-emerald-600/70 bg-emerald-50/70">
                        Day Net Profit (লাভ)
                      </th>
                    )}
                    <th className="text-center w-20 print:hidden">Page</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDays.map((d, idx) => {
                    const lbl = getDayLabels(d.date);
                    const inCats = Object.entries(d.in_by_category)
                      .map(([k, v]) => `${k} ৳${v.toLocaleString()}`)
                      .join(' · ');
                    const outCats = Object.entries(d.out_by_category)
                      .map(([k, v]) => `${k} ৳${v.toLocaleString()}`)
                      .join(' · ');
                    return (
                      <tr key={d.date} className="hover:bg-amber-50/75 transition">
                        <td>
                          <div className="font-bold text-slate-900">
                            {lbl.en} <span className="text-[11px] font-normal text-slate-500">({lbl.bn})</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">{d.date}</div>
                        </td>
                        <td
                          className={`text-right font-semibold tabular-nums bg-blue-50/35 ${
                            d.opening_cash < 0 ? 'text-rose-700' : 'text-blue-900'
                          }`}
                        >
                          {fmtSigned(d.opening_cash)}
                        </td>
                        <td className="text-right tabular-nums">
                          <div className="font-bold text-emerald-700">
                            {d.total_in > 0 ? `+৳ ${fmt(d.total_in)}` : '—'}
                          </div>
                          {inCats && (
                            <div className="text-[10px] text-slate-500 truncate max-w-[170px] ml-auto" title={inCats}>
                              {inCats}
                            </div>
                          )}
                        </td>
                        <td className="text-right tabular-nums">
                          <div className="font-bold text-rose-700">
                            {d.total_out > 0 ? `−৳ ${fmt(d.total_out)}` : '—'}
                          </div>
                          {outCats && (
                            <div className="text-[10px] text-slate-500 truncate max-w-[170px] ml-auto" title={outCats}>
                              {outCats}
                            </div>
                          )}
                        </td>
                        <td
                          className={`text-right font-extrabold tabular-nums bg-emerald-50/45 ${
                            d.closing_cash < 0 ? 'text-rose-700' : 'text-emerald-900'
                          }`}
                        >
                          {fmtSigned(d.closing_cash)}
                        </td>
                        <td className="text-right tabular-nums cb-due-col bg-amber-50/35">
                          {d.due_sales.length > 0 ? (
                            <>
                              <div className="font-bold text-amber-800">{fmtSigned(d.total_due_sales)}</div>
                              <div className="text-[10px] text-slate-500">
                                {d.due_sales.length} memo{d.due_sales.length > 1 ? 's' : ''}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="text-right tabular-nums bg-purple-50/30">
                          {d.due_purchases.length > 0 ? (
                            <>
                              <div className="font-bold text-purple-800">{fmtSigned(d.total_due_purchases)}</div>
                              <div className="text-[10px] text-slate-500">
                                {d.due_purchases.length} memo{d.due_purchases.length > 1 ? 's' : ''}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        {showProfitCol && (
                          <td className="text-right tabular-nums border-l-2 border-emerald-600/60 bg-emerald-50/35">
                            {d.profit &&
                            (d.profit.total_gross_profit !== 0 || d.profit.operating_expenses !== 0) ? (
                              <>
                                <div
                                  className={`font-extrabold ${
                                    d.profit.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {fmtProfit(d.profit.net_profit)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  GP ৳{fmt(d.profit.total_gross_profit)}
                                  {d.profit.operating_expenses > 0
                                    ? ` · Exp ৳${fmt(d.profit.operating_expenses)}`
                                    : ''}
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        )}
                        <td className="text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => openDayInBook(idx)}
                            className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-semibold whitespace-nowrap"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="cb-row-total">
                    <td className="uppercase text-[11px] tracking-wider text-slate-700">
                      Period Total ({data.days.length}d)
                    </td>
                    <td className="text-right tabular-nums text-blue-900">{fmtSigned(data.period_opening_cash)}</td>
                    <td className="text-right tabular-nums text-emerald-800">+৳ {fmt(data.period_total_in)}</td>
                    <td className="text-right tabular-nums text-rose-800">−৳ {fmt(data.period_total_out)}</td>
                    <td className="text-right tabular-nums text-emerald-900">{fmtSigned(data.period_closing_cash)}</td>
                    <td className="text-right tabular-nums cb-due-col text-amber-900">
                      {fmtSigned(data.period_due_sales)}
                    </td>
                    <td className="text-right tabular-nums text-purple-900">
                      {fmtSigned(data.period_due_purchases)}
                    </td>
                    {showProfitCol && data.period_profit && (
                      <td
                        className={`text-right tabular-nums border-l-2 border-emerald-700/80 ${
                          data.period_profit.net_profit >= 0 ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                      >
                        {fmtProfit(data.period_profit.net_profit)}
                      </td>
                    )}
                    <td className="print:hidden" />
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="px-5 py-2.5 border-t border-amber-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Cash Proof: <b>{fmtSigned(data.period_opening_cash)}</b> + <b>৳ {fmt(data.period_total_in)}</b> −{' '}
                <b>৳ {fmt(data.period_total_out)}</b> = <b className="text-emerald-800">{fmtSigned(data.period_closing_cash)}</b>
                {' · '}Due Sales &amp; Due Purchases stay separate from physical cash.
              </span>
              <span className="print:hidden">Click <b>Open</b> on any day to flip straight to its 2-page spread.</span>
            </div>
          </div>

          {/* Period Category Breakdown (CA Audit Summary) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex justify-between border-b border-slate-100 pb-2">
                <span>Cash Received by Category ({data.from} → {data.to})</span>
                <span className="tabular-nums">+৳ {fmt(data.period_total_in)}</span>
              </div>
              {Object.entries(data.in_by_category).length > 0 ? (
                <div className="space-y-1.5 text-xs">
                  {Object.entries(data.in_by_category)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cat, amt]) => (
                      <div key={cat} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                          <span className="w-2 h-2 rounded-full" style={{ background: CAT_DOT[cat] || '#64748b' }} />
                          {cat}
                        </span>
                        <span className="font-bold tabular-nums text-emerald-700">৳ {fmt(amt)}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-2">No cash receipts in this range.</div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-rose-800 flex justify-between border-b border-slate-100 pb-2">
                <span>Cash Out by Category ({data.from} → {data.to})</span>
                <span className="tabular-nums">−৳ {fmt(data.period_total_out)}</span>
              </div>
              {Object.entries(data.out_by_category).length > 0 ? (
                <div className="space-y-1.5 text-xs">
                  {Object.entries(data.out_by_category)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cat, amt]) => (
                      <div key={cat} className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                          <span className="w-2 h-2 rounded-full" style={{ background: CAT_DOT[cat] || '#64748b' }} />
                          {cat}
                        </span>
                        <span className="font-bold tabular-nums text-rose-700">৳ {fmt(amt)}</span>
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

      {/* VIEW 3: PROFIT & LOSS STATEMENT (লাভ-ক্ষতি হিসাব — Monthly / Selected Range) */}
      {data && viewMode === 'profit' && data.period_profit && (() => {
        const pp = data.period_profit;
        const isNetPos = pp.net_profit >= 0;
        const isKhata = paperTheme === 'khata';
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
            {data.account_id && (
              <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-2.5 rounded-xl text-xs">
                <strong>Accounting Note:</strong> Profit &amp; Loss always measures <b>whole-business accrual earnings</b> across{' '}
                <b>{data.from} → {data.to}</b> (sales COGS &amp; operating expenses belong to the business regardless of which cash/bank account held the cash).
              </div>
            )}

            {/* Main Profit & Loss Khata Statement */}
            <div
              className={`rounded-xl border overflow-hidden ${
                isKhata
                  ? 'bg-[#fdfbf4] border-[#c7b28a] shadow-md'
                  : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              {/* Header */}
              <div
                className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b-2 ${
                  isKhata
                    ? 'bg-gradient-to-r from-[#292524] to-[#3f362c] text-amber-50 border-amber-500/80'
                    : 'bg-slate-900 text-white border-emerald-500'
                }`}
              >
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                    লাভ-ক্ষতি হিসাব · Profit &amp; Loss Statement (Accrual / FIFO COGS)
                  </div>
                  <div className="text-lg font-extrabold mt-0.5">
                    {data.from} &nbsp;→&nbsp; {data.to}
                    <span className="text-xs font-normal opacity-80 ml-2">
                      · {pp.sales_count} sale{pp.sales_count !== 1 ? 's' : ''} · {data.days.length} day{data.days.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
                    True Net Profit ({pp.net_margin_pct.toFixed(2)}% Margin)
                  </div>
                  <div className={`text-2xl font-extrabold ${isNetPos ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {fmtProfit(pp.net_profit)}
                  </div>
                  <div className="text-[11px] opacity-80">
                    Gross Profit ৳{fmt(pp.total_gross_profit)} − Operating Exp ৳{fmt(pp.operating_expenses)}
                  </div>
                </div>
              </div>

              {/* Waterfall Statement + Margin Bars & Accountant Guardrail */}
              <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left 7 cols: Income Statement Waterfall */}
                <div className="lg:col-span-7">
                  <table className={`cb-table ${isKhata ? 'cb-table-khata' : 'cb-table-clean'}`}>
                    <thead>
                      <tr>
                        <th className="text-left">Income Statement Line Item</th>
                        <th className="text-right w-40">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      <tr>
                        <td>
                          <span className="font-bold text-slate-900">Product Sales Revenue</span>{' '}
                          <span className="text-[11px] text-slate-500">(Cash + Credit/Due Sales · {pp.sales_count} memos)</span>
                        </td>
                        <td className="text-right font-bold text-blue-800">৳ {fmt(pp.sales_revenue)}</td>
                      </tr>
                      {pp.sale_return_revenue > 0 && (
                        <tr>
                          <td className="pl-5 text-slate-600">Less: Sales Returns Revenue</td>
                          <td className="text-right text-rose-700">−৳ {fmt(pp.sale_return_revenue)}</td>
                        </tr>
                      )}
                      <tr>
                        <td className="pl-5 text-slate-600">Less: Cost of Goods Sold (FIFO COGS)</td>
                        <td className="text-right text-rose-700">−৳ {fmt(pp.cogs)}</td>
                      </tr>
                      {pp.sale_return_profit !== 0 && (
                        <tr>
                          <td className="pl-5 text-slate-600">Less: Sale Return Profit Reversal</td>
                          <td className="text-right text-rose-700">−৳ {fmt(pp.sale_return_profit)}</td>
                        </tr>
                      )}
                      <tr className="cb-row-opening">
                        <td>
                          Product Gross Profit{' '}
                          <span className="text-[11px] font-semibold">
                            ({pp.net_sales_revenue > 0 ? ((pp.product_gross_profit / pp.net_sales_revenue) * 100).toFixed(2) : '0.00'}%)
                          </span>
                        </td>
                        <td className="text-right">৳ {fmt(pp.product_gross_profit)}</td>
                      </tr>
                      <tr>
                        <td className="pl-5 text-slate-600">Add: Mobile / MFS Commission Profit</td>
                        <td className="text-right text-emerald-700">+৳ {fmt(pp.mfs_profit)}</td>
                      </tr>
                      <tr>
                        <td className="pl-5 text-slate-600">Add: Recharge Card Profit</td>
                        <td className="text-right text-emerald-700">+৳ {fmt(pp.card_profit)}</td>
                      </tr>
                      <tr className="bg-slate-100/70 font-bold">
                        <td>
                          Total Gross Profit{' '}
                          <span className="text-[11px] text-emerald-800">({pp.gross_margin_pct.toFixed(2)}%)</span>
                        </td>
                        <td className="text-right text-emerald-800">৳ {fmt(pp.total_gross_profit)}</td>
                      </tr>
                      <tr>
                        <td className="pl-5 text-slate-600">
                          Less: Operating Expenses{' '}
                          <span className="text-[11px] text-slate-400">(Rent, Utilities, Staff, Daily Ops)</span>
                        </td>
                        <td className="text-right font-semibold text-rose-700">−৳ {fmt(pp.operating_expenses)}</td>
                      </tr>
                      <tr className={`cb-row-total ${isNetPos ? '' : 'cb-row-overdraft'}`}>
                        <td className={isNetPos ? 'text-emerald-900' : 'text-rose-900'}>
                          TRUE NET PROFIT (নিট লাভ) · {pp.net_margin_pct.toFixed(2)}%
                        </td>
                        <td className={`text-right text-base ${isNetPos ? 'text-emerald-800' : 'text-rose-800'}`}>
                          {fmtProfit(pp.net_profit)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Right 5 cols: Margins, Expense Categories & Accountant Guardrail */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="rounded-xl border border-slate-200/90 bg-white/90 p-3.5 space-y-2.5 text-xs">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Margin Breakdown (% of Net Sales)
                    </div>
                    {[
                      { label: 'FIFO Cost of Goods Sold', pct: cogsPct, color: 'bg-slate-400', text: 'text-slate-700' },
                      { label: 'Total Gross Profit Margin', pct: gpPct, color: 'bg-blue-600', text: 'text-blue-700' },
                      { label: 'Operating Expense Ratio', pct: opexPct, color: 'bg-amber-500', text: 'text-amber-700' },
                      {
                        label: isNetPos ? 'Net Profit Margin' : 'Net Loss Margin',
                        pct: netPctAbs,
                        color: isNetPos ? 'bg-emerald-600' : 'bg-rose-600',
                        text: isNetPos ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold',
                      },
                    ].map((m) => (
                      <div key={m.label}>
                        <div className="flex justify-between mb-1 tabular-nums">
                          <span className="text-slate-600">{m.label}</span>
                          <span className={`font-semibold ${m.text}`}>{m.pct.toFixed(1)}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className={`h-full rounded-full ${m.color}`} style={{ width: `${m.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Operating Expense Breakdown */}
                  <div className="rounded-xl border border-slate-200/90 bg-white/90 p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-rose-800 border-b border-slate-100 pb-1.5">
                      <span>Operating Expenses by Category</span>
                      <span className="tabular-nums">−৳ {fmt(pp.operating_expenses)}</span>
                    </div>
                    {opexCats.length > 0 ? (
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {opexCats.map(([cat, amt]) => (
                          <div key={cat} className="flex justify-between tabular-nums">
                            <span className="text-slate-700">{cat}</span>
                            <span className="font-semibold text-rose-700">৳ {fmt(amt)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-400">No operating expenses in this period.</div>
                    )}
                  </div>

                  {/* Accountant Guardrail */}
                  <div className="rounded-xl border border-amber-300/90 bg-amber-50/80 p-3.5 text-[11.5px] text-amber-950 space-y-1">
                    <div className="font-bold text-amber-900">Accountant Guardrail (Excluded from Expenses)</div>
                    <p className="leading-relaxed">
                      {totalExcluded > 0 ? (
                        <>
                          {pp.excluded_fixed_assets > 0 && <>Fixed Assets (<b>৳{fmt(pp.excluded_fixed_assets)}</b>)</>}
                          {pp.excluded_fixed_assets > 0 && pp.excluded_security_deposits > 0 && ' · '}
                          {pp.excluded_security_deposits > 0 && (
                            <>Security Deposit (<b>৳{fmt(pp.excluded_security_deposits)}</b>)</>
                          )}
                          {(pp.excluded_fixed_assets > 0 || pp.excluded_security_deposits > 0) &&
                            pp.excluded_owner_drawings > 0 &&
                            ' · '}
                          {pp.excluded_owner_drawings > 0 && (
                            <>Owner Drawings (<b>৳{fmt(pp.excluded_owner_drawings)}</b>)</>
                          )}{' '}
                          are Balance Sheet / Equity items, <b>not business losses</b>, so they do not reduce Net Profit.
                        </>
                      ) : (
                        <>
                          Capital injections, inventory purchases, due settlements, Fixed Assets, Security Deposits, and Owner Drawings are Balance Sheet / Cash Flow items and never distort Net Profit.
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Accountant Bridge: Why Net Profit != Cash in Hand */}
              <div className="px-5 pb-5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Accountant Bridge: Why Net Profit ≠ Cash Movement in Drawer
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl bg-white/95 border border-emerald-200 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500">1. Earned Net Profit</div>
                    <div className={`text-base font-extrabold mt-0.5 ${isNetPos ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {fmtProfit(pp.net_profit)}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">True accrual earnings</div>
                  </div>
                  <div className="rounded-xl bg-white/95 border border-amber-200 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500">2. New Credit Sales (Due)</div>
                    <div className="text-base font-extrabold text-amber-700 mt-0.5">
                      {fmtSigned(data.period_due_sales)}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">Profit booked, cash pending</div>
                  </div>
                  <div className="rounded-xl bg-white/95 border border-purple-200 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500">3. Non-Expense Assets / Draws</div>
                    <div className="text-base font-extrabold text-purple-700 mt-0.5">৳ {fmt(totalExcluded)}</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">Fixed Assets, Deposit &amp; Drawings</div>
                  </div>
                  <div className="rounded-xl bg-white/95 border border-blue-200 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500">4. Net Cash Flow (In − Out)</div>
                    <div className={`text-base font-extrabold mt-0.5 ${periodCashDelta >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                      {fmtProfit(periodCashDelta)}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      Closing Cash: {fmtSigned(data.period_closing_cash)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Day-by-Day Profit & Loss Register */}
            <div
              className={`rounded-xl border overflow-hidden ${
                isKhata
                  ? 'bg-[#fdfbf4] border-[#d6c8a5] shadow-md'
                  : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div
                className="px-5 py-3 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2"
                style={{ background: isKhata ? 'rgba(246, 239, 218, 0.65)' : '#f8fafc' }}
              >
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-900">
                    Day-by-Day Profit &amp; Loss Register
                  </div>
                  <div className="text-xs text-slate-500">
                    Showing {profitVisibleDays.length} day{profitVisibleDays.length !== 1 ? 's' : ''} · Click <b>Open</b> to inspect that day&apos;s Cash &amp; Credit spread
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto px-3 py-3">
                <table className={`cb-table ${isKhata ? 'cb-table-khata' : 'cb-table-clean'}`}>
                  <thead>
                    <tr>
                      <th className="text-left">Day &amp; Date</th>
                      <th className="text-right">Product Sales</th>
                      <th className="text-right">FIFO COGS</th>
                      <th className="text-right">Product GP</th>
                      <th className="text-right">MFS + Card</th>
                      <th className="text-right">Operating Exp</th>
                      <th className="text-right">Day Net Profit</th>
                      <th className="text-center w-20 print:hidden">Page</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {profitVisibleDays.map((d) => {
                      const lbl = getDayLabels(d.date);
                      const dp = d.profit;
                      const mfsCard = +(dp.mfs_profit + dp.card_profit).toFixed(2);
                      const visIdx = visibleDays.findIndex((v) => v.date === d.date);
                      return (
                        <tr key={d.date} className="hover:bg-amber-50/75 transition">
                          <td>
                            <div className="font-bold text-slate-900">
                              {lbl.en} <span className="text-[11px] font-normal text-slate-500">({lbl.bn})</span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {d.date}
                              {dp.sales_count > 0 ? ` · ${dp.sales_count} memo${dp.sales_count > 1 ? 's' : ''}` : ''}
                            </div>
                          </td>
                          <td className="text-right font-semibold text-blue-800">
                            {dp.sales_revenue > 0 ? `৳ ${fmt(dp.sales_revenue)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="text-right text-slate-600">
                            {dp.cogs > 0 ? `৳ ${fmt(dp.cogs)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="text-right font-semibold text-emerald-700">
                            {dp.product_gross_profit !== 0 ? `৳ ${fmt(dp.product_gross_profit)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="text-right text-indigo-700">
                            {mfsCard !== 0 ? `৳ ${fmt(mfsCard)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="text-right text-rose-700">
                            {dp.operating_expenses > 0 ? `−৳ ${fmt(dp.operating_expenses)}` : <span className="text-slate-300">—</span>}
                          </td>
                          <td
                            className={`text-right font-extrabold ${
                              dp.net_profit >= 0 ? 'text-emerald-800 bg-emerald-50/40' : 'text-rose-700 bg-rose-50/40'
                            }`}
                          >
                            {fmtProfit(dp.net_profit)}
                          </td>
                          <td className="text-center print:hidden">
                            {visIdx >= 0 && (
                              <button
                                type="button"
                                onClick={() => openDayInBook(visIdx)}
                                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-semibold whitespace-nowrap"
                              >
                                Open <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="cb-row-total">
                      <td className="uppercase text-[11px] tracking-wider text-slate-700">
                        Period Total ({data.days.length}d)
                      </td>
                      <td className="text-right text-blue-900">৳ {fmt(pp.sales_revenue)}</td>
                      <td className="text-right text-slate-700">৳ {fmt(pp.cogs)}</td>
                      <td className="text-right text-emerald-800">৳ {fmt(pp.product_gross_profit)}</td>
                      <td className="text-right text-indigo-800">৳ {fmt(pp.mfs_profit + pp.card_profit)}</td>
                      <td className="text-right text-rose-800">−৳ {fmt(pp.operating_expenses)}</td>
                      <td className={`text-right ${isNetPos ? 'text-emerald-900' : 'text-rose-900'}`}>
                        {fmtProfit(pp.net_profit)}
                      </td>
                      <td className="print:hidden" />
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* VIEW 4: ALL PAGES (SCROLL / PRINT) */}
      {data && viewMode === 'all' && (
        <div className="space-y-6">
          {visibleDays.length > 0 ? (
            visibleDays.map((d, i) => renderSpread(d, i, false))
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
              No transactions in this date range.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
