import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Printer,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api';

interface PurchaseMemoRow {
  id: number;
  memo_no: string;
  date: string;
  supplier_name: string;
  final_payable: number;
  paid_amount: number;
  memo_due: number;
}

interface SaleMemoRow {
  id: number;
  memo_no: string;
  date: string;
  customer_name: string;
  net_total: number;
  paid_amount: number;
  memo_due: number;
  total_profit: number;
}

interface MonthlyStatementData {
  from: string;
  to: string;
  shop: { name: string; name_bn: string; address: string; phone: string };
  purchases: {
    memo_count: number;
    total_billed: number;
    returns: number;
    net_purchases: number;
    memo_paid: number;
    due_paid: number;
    total_paid: number;
    period_credit: number;
    closing_supplier_due: number;
    memos: PurchaseMemoRow[];
  };
  sales: {
    memo_count: number;
    gross_sales: number;
    returns: number;
    net_sales: number;
    memo_cash_received: number;
    due_collected: number;
    total_cash_received: number;
    period_due_sales: number;
    closing_customer_due: number;
    memos: SaleMemoRow[];
  };
  profit_loss: {
    net_sales: number;
    cogs: number;
    product_gross_profit: number;
    gross_margin_pct: number;
    mfs_card_profit: number;
    supplier_commission_profit?: number;
    supplier_commissions?: Array<{
      id: number;
      supplier_name: string;
      date: string;
      target_month: string;
      title: string;
      memo_nos_summary: string;
      amount: number;
      settlement_mode: string;
      account_name: string;
      note: string;
    }>;
    total_gross_income: number;
    operating_expenses: number;
    net_profit: number;
    net_margin_pct: number;
    expense_categories: Array<{ category: string; cnt: number; total: number }>;
  };
  liabilities_funding: {
    supplier_due_closing: number;
    loans_period_in: number;
    loans_period_out: number;
    loans_closing: number;
    total_liabilities_closing: number;
    loan_holders: Array<{
      holder_id: number;
      name: string;
      holder_type: string;
      period_in: number;
      period_out: number;
      closing_liability: number;
    }>;
    capital_period_in: number;
    capital_closing: number;
    fixed_assets_period: number;
    security_deposits_period: number;
    owner_drawings_period: number;
    capital_outflows_period: number;
  };
  cash_flow: {
    opening_cash_bank: number;
    opening_mfs: number;
    opening_total_liquid: number;
    total_in: number;
    total_out: number;
    reconciliation_adj: number;
    net_cash_change: number;
    closing_cash_bank: number;
    cash_in_hand: number;
    bank_balance: number;
    mfs_wallets: number;
    total_liquid_closing: number;
    reconciled: boolean;
    inflows: {
      sales_cash: number;
      customer_due: number;
      capital_in: number;
      loans_deposits_in: number;
      mobile_mfs_in: number;
      card_sales_in: number;
      purchase_return_in: number;
      supplier_commission_in?: number;
    };
    outflows: {
      purchases_paid: number;
      supplier_due_paid: number;
      operating_expenses: number;
      fixed_assets: number;
      security_deposits: number;
      owner_drawings: number;
      loans_deposits_out: number;
      mobile_mfs_out: number;
      card_purchase_out: number;
      sale_return_out: number;
    };
  };
  position: {
    total_liquid: number;
    stock_value: number;
    customer_due: number;
    fixed_assets: number;
    security_deposits: number;
    total_assets: number;
    total_liabilities: number;
    net_worth: number;
  };
}

const fmt = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function monthBounds(ym: string, todayIso: string): { from: string; to: string } {
  const [y, mo] = ym.split('-').map(Number);
  const lastDay = new Date(y, mo, 0).getDate();
  const from = `${ym}-01`;
  const endMonth = `${ym}-${String(lastDay).padStart(2, '0')}`;
  return { from, to: ym === todayIso.slice(0, 7) && endMonth > todayIso ? todayIso : endMonth };
}

function shiftMonth(ym: string, delta: number): string {
  const [y, mo] = ym.split('-').map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatMonthTitle(ym: string): string {
  const [y, mo] = ym.split('-').map(Number);
  return `${MONTH_NAMES[(mo || 1) - 1] || ''} ${y}`;
}

export default function MonthlyStatementPanel({ privacyMode }: { privacyMode: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const curYm = today.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState(curYm);
  const [preset, setPreset] = useState<'month' | 'last_month' | '30d' | 'year' | 'custom'>('month');
  const [from, setFrom] = useState(`${curYm}-01`);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<MonthlyStatementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // Expandable proof drawers (10-row paginated for memos!)
  const [showPurMemos, setShowPurMemos] = useState(false);
  const [purPage, setPurPage] = useState(1);
  const [showSaleMemos, setShowSaleMemos] = useState(false);
  const [salePage, setSalePage] = useState(1);
  const [showOpexCats, setShowOpexCats] = useState(true);
  const [showLoanHolders, setShowLoanHolders] = useState(true);
  const [showCashDetails, setShowCashDetails] = useState(false);

  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmt(n)}`);
  const mSigned = (n: number) =>
    privacyMode ? '৳ •••' : n < 0 ? `(৳ ${fmt(Math.abs(n))})` : `৳ ${fmt(n)}`;
  const mParens = (n: number) => (privacyMode ? '(৳ •••)' : `(৳ ${fmt(Math.abs(n))})`);

  const loadStatement = async (f = from, t = to) => {
    setLoading(true);
    setErr('');
    try {
      const res = await api<MonthlyStatementData>(`/api/accounting/monthly-statement?from=${f}&to=${t}`);
      setData(res);
      setPurPage(1);
      setSalePage(1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load monthly statement');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatement(from, to);
  }, []);

  const pickMonth = (ym: string) => {
    setSelectedMonth(ym);
    setPreset(ym === curYm ? 'month' : ym === shiftMonth(curYm, -1) ? 'last_month' : 'custom');
    const b = monthBounds(ym, today);
    setFrom(b.from);
    setTo(b.to);
    loadStatement(b.from, b.to);
  };

  const applyQuickPreset = (p: 'month' | 'last_month' | '30d' | 'year') => {
    setPreset(p);
    if (p === 'month') {
      pickMonth(curYm);
      return;
    }
    if (p === 'last_month') {
      pickMonth(shiftMonth(curYm, -1));
      return;
    }
    let fStr = today;
    if (p === '30d') {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      fStr = d.toISOString().slice(0, 10);
    } else if (p === 'year') {
      fStr = `${today.slice(0, 4)}-01-01`;
    }
    setFrom(fStr);
    setTo(today);
    loadStatement(fStr, today);
  };

  const exportCsv = () => {
    if (!data) return;
    const rows: Array<[string, string, string]> = [
      ['Schedule', 'Account Head / Particular', 'Amount (BDT)'],
      ['1. Purchases', `Total Purchases Billed (${data.purchases.memo_count} memos)`, data.purchases.total_billed.toFixed(2)],
      ['1. Purchases', 'Less: Purchase Returns', (-data.purchases.returns).toFixed(2)],
      ['1. Purchases', 'Net Purchases', data.purchases.net_purchases.toFixed(2)],
      ['1. Purchases', 'Paid on Purchase Memos (Day-1)', data.purchases.memo_paid.toFixed(2)],
      ['1. Purchases', 'Supplier Due Paid (Khata)', data.purchases.due_paid.toFixed(2)],
      ['1. Purchases', 'Total Paid to Suppliers', data.purchases.total_paid.toFixed(2)],
      ['1. Purchases', 'Period Credit / Unpaid on Memos', data.purchases.period_credit.toFixed(2)],
      ['1. Purchases', `Closing Supplier Due (as of ${data.to})`, data.purchases.closing_supplier_due.toFixed(2)],
      ['2. Sales', `Total Sales Billed (${data.sales.memo_count} memos)`, data.sales.gross_sales.toFixed(2)],
      ['2. Sales', 'Less: Sales Returns', (-data.sales.returns).toFixed(2)],
      ['2. Sales', 'Net Sales Revenue', data.sales.net_sales.toFixed(2)],
      ['2. Sales', 'Cash Received on Sales Memos (Day-1)', data.sales.memo_cash_received.toFixed(2)],
      ['2. Sales', 'Customer Due Collected (Khata)', data.sales.due_collected.toFixed(2)],
      ['2. Sales', 'Total Cash Received from Customers', data.sales.total_cash_received.toFixed(2)],
      ['2. Sales', 'Period Due Sales (Credit Given)', data.sales.period_due_sales.toFixed(2)],
      ['2. Sales', `Closing Customer Due (as of ${data.to})`, data.sales.closing_customer_due.toFixed(2)],
      ['3. Profit & Loss', 'Net Sales Revenue', data.profit_loss.net_sales.toFixed(2)],
      ['3. Profit & Loss', 'Less: Cost of Goods Sold (FIFO COGS)', (-data.profit_loss.cogs).toFixed(2)],
      ['3. Profit & Loss', `Gross Profit on Products (${data.profit_loss.gross_margin_pct}%)`, data.profit_loss.product_gross_profit.toFixed(2)],
      ['3. Profit & Loss', 'Add: Flexiload / MFS & Card Profit', data.profit_loss.mfs_card_profit.toFixed(2)],
      ['3. Profit & Loss', 'Add: Supplier Commissions / Rebates Earned', (data.profit_loss.supplier_commission_profit || 0).toFixed(2)],
      ...(data.profit_loss.supplier_commissions || []).map((sc) => [
        '3. Profit & Loss',
        `  - ${sc.title}`,
        Number(sc.amount || 0).toFixed(2),
      ] as [string, string, string]),
      ['3. Profit & Loss', 'Total Gross Income', data.profit_loss.total_gross_income.toFixed(2)],
      ['3. Profit & Loss', 'Less: Operating Expenses', (-data.profit_loss.operating_expenses).toFixed(2)],
      ['3. Profit & Loss', `Net Profit / (Loss) (${data.profit_loss.net_margin_pct}%)`, data.profit_loss.net_profit.toFixed(2)],
      ['4. Liabilities', `Supplier Payables (as of ${data.to})`, data.liabilities_funding.supplier_due_closing.toFixed(2)],
      ['4. Liabilities', `Loans & Member Deposits Payable (as of ${data.to})`, data.liabilities_funding.loans_closing.toFixed(2)],
      ['4. Liabilities', `Total Liabilities (as of ${data.to})`, data.liabilities_funding.total_liabilities_closing.toFixed(2)],
      ['4. Funding Memo', 'Owner Capital Injected in Period', data.liabilities_funding.capital_period_in.toFixed(2)],
      ['4. Funding Memo', 'Capital Outflows (Fixed Assets + Deposits + Drawings)', data.liabilities_funding.capital_outflows_period.toFixed(2)],
      ['5. Cash & Final Balance', `Opening Cash & Bank (before ${data.from})`, data.cash_flow.opening_cash_bank.toFixed(2)],
      ['5. Cash & Final Balance', 'Total Cash Inflows in Period', data.cash_flow.total_in.toFixed(2)],
      ['5. Cash & Final Balance', '  - Supplier Commissions Received (Cash)', (data.cash_flow.inflows.supplier_commission_in || 0).toFixed(2)],
      ['5. Cash & Final Balance', 'Total Cash Outflows in Period', (-data.cash_flow.total_out).toFixed(2)],
      ['5. Cash & Final Balance', 'Net Cash Movement', data.cash_flow.net_cash_change.toFixed(2)],
      ['5. Cash & Final Balance', `Final Closing Cash & Bank (as of ${data.to})`, data.cash_flow.closing_cash_bank.toFixed(2)],
      ['5. Cash & Final Balance', 'Cash in Hand', data.cash_flow.cash_in_hand.toFixed(2)],
      ['5. Cash & Final Balance', 'Bank Accounts', data.cash_flow.bank_balance.toFixed(2)],
      ['5. Cash & Final Balance', 'MFS / Flexiload Wallets', data.cash_flow.mfs_wallets.toFixed(2)],
      ['5. Cash & Final Balance', 'Total Liquid Balance (Cash + Bank + MFS)', data.cash_flow.total_liquid_closing.toFixed(2)],
      ['Position Snapshot', 'Total Assets', data.position.total_assets.toFixed(2)],
      ['Position Snapshot', 'Total Liabilities', data.position.total_liabilities.toFixed(2)],
      ['Position Snapshot', 'Net Business Worth', data.position.net_worth.toFixed(2)],
    ];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `monthly_financial_statement_${data.from}_to_${data.to}.csv`;
    a.click();
  };

  const perPage = 10;
  const purMemos = data?.purchases.memos || [];
  const purTotalPages = Math.max(1, Math.ceil(purMemos.length / perPage));
  const safePurPage = Math.min(purPage, purTotalPages);
  const pagedPurMemos = purMemos.slice((safePurPage - 1) * perPage, safePurPage * perPage);

  const saleMemos = data?.sales.memos || [];
  const saleTotalPages = Math.max(1, Math.ceil(saleMemos.length / perPage));
  const safeSalePage = Math.min(salePage, saleTotalPages);
  const pagedSaleMemos = saleMemos.slice((safeSalePage - 1) * perPage, safeSalePage * perPage);

  return (
    <div className="space-y-5">
      {/* Period Selector Bar */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 1-Click Month Stepper */}
          <div className="inline-flex items-center rounded-xl bg-[#f4f5fb] p-0.5 border border-[#eceef5]">
            <button
              type="button"
              onClick={() => pickMonth(shiftMonth(selectedMonth, -1))}
              title="Previous Month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-indigo-600 transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && pickMonth(e.target.value)}
              className="bg-transparent px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => pickMonth(shiftMonth(selectedMonth, 1))}
              title="Next Month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-indigo-600 transition"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick Presets */}
          <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
            {(
              [
                { id: 'month', label: 'This Month' },
                { id: 'last_month', label: 'Last Month' },
                { id: '30d', label: 'Last 30D' },
                { id: 'year', label: 'This Year' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => (p.id === 'custom' ? setPreset('custom') : applyQuickPreset(p.id))}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  preset === p.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs"
              />
              <button
                type="button"
                onClick={() => loadStatement(from, to)}
                className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold"
              >
                Apply
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadStatement(from, to)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-500' : 'text-slate-400'}`} />
          </button>
          <button
            type="button"
            disabled={!data}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            disabled={!data}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {err && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {err}
        </div>
      )}

      {loading && !data && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-12 text-center text-xs text-slate-400">
          Compiling Monthly Financial Statement...
        </div>
      )}

      {data && (
        <>
          {/* 4 Top Executive KPI Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 tabular-nums print:hidden">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
              <div className="text-[11px] font-semibold text-slate-400">Net Sales ({data.sales.memo_count} memos)</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{m(data.sales.net_sales)}</div>
              <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
                Cash Received: {m(data.sales.total_cash_received)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
              <div className="text-[11px] font-semibold text-slate-400">Total Purchases ({data.purchases.memo_count} memos)</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{m(data.purchases.total_billed)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Paid: <b className="text-slate-700">{m(data.purchases.total_paid)}</b> · Due: <b className="text-rose-600">{m(data.purchases.closing_supplier_due)}</b>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
              <div className="text-[11px] font-semibold text-slate-400">Net Profit / (Loss)</div>
              <div className={`text-xl font-extrabold mt-1 ${data.profit_loss.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {mSigned(data.profit_loss.net_profit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                GP {m(data.profit_loss.total_gross_income)} − Exp {m(data.profit_loss.operating_expenses)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 bg-gradient-to-br from-indigo-50/50 to-white">
              <div className="text-[11px] font-semibold text-indigo-600">Final Liquid Balance ({data.to})</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{m(data.cash_flow.total_liquid_closing)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Cash {m(data.cash_flow.cash_in_hand)} · MFS {m(data.cash_flow.mfs_wallets)}
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* FORMAL CORPORATE ACCOUNTING STATEMENT DOCUMENT                  */}
          {/* =============================================================== */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_14px_rgba(15,23,42,0.03)] overflow-hidden print:border-slate-300 print:shadow-none">
            {/* Corporate Statement Letterhead */}
            <div className="px-6 py-5 border-b-2 border-slate-900 bg-gradient-to-r from-[#fafbff] via-white to-[#fafbff] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500 text-white flex items-center justify-center shrink-0 print:bg-slate-900">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-slate-900 uppercase">
                    {data.shop.name} — Monthly Financial Statement
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {preset === 'month' || preset === 'last_month'
                      ? `${formatMonthTitle(selectedMonth)} (${data.from} to ${data.to})`
                      : `Period: ${data.from} to ${data.to}`}
                    {data.shop.address ? ` · ${data.shop.address}` : ''}
                    {data.shop.phone ? ` · ${data.shop.phone}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {data.cash_flow.reconciled && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Reconciled to Cash Book
                  </span>
                )}
                <span className="text-[11px] text-slate-400">Currency: BDT (৳)</span>
              </div>
            </div>

            <div className="divide-y divide-[#eef0f6]">
              {/* =========================================================== */}
              {/* SCHEDULE 1: PURCHASE SUMMARY (PROCUREMENT & PAYABLES)       */}
              {/* =========================================================== */}
              <section className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Schedule 1 · Purchase Summary (Procurement &amp; Supplier Payables)
                    </h3>
                    <p className="text-[11px] text-slate-400">All purchase memos billed in period, cash paid, and supplier payable balance</p>
                  </div>
                  {purMemos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPurMemos((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 print:hidden"
                    >
                      {showPurMemos ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      {showPurMemos ? 'Hide' : 'View'} Purchase Memos ({purMemos.length})
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Particular (Account Head)</th>
                        <th className="px-4 py-2.5">Accounting Basis</th>
                        <th className="px-4 py-2.5 text-right w-44">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          Total Purchases Billed <span className="text-xs font-normal text-slate-400">({data.purchases.memo_count} memos)</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">All purchase invoices in period</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900">{m(data.purchases.total_billed)}</td>
                      </tr>
                      {data.purchases.returns > 0 && (
                        <tr>
                          <td className="px-4 py-2 text-slate-600 pl-7">Less: Purchase Returns</td>
                          <td className="px-4 py-2 text-xs text-slate-400">Stock returned to suppliers</td>
                          <td className="px-4 py-2 text-right text-amber-700 font-medium">{mParens(data.purchases.returns)}</td>
                        </tr>
                      )}
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-bold text-slate-900">Net Purchases</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">Added to Inventory Asset (not Expense)</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">{m(data.purchases.net_purchases)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700 pl-7">Paid on Purchase Memos (Day-1 Cash)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Paid immediately at purchase</td>
                        <td className="px-4 py-2 text-right font-medium text-emerald-700">{m(data.purchases.memo_paid)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700 pl-7">Supplier Due Paid (Khata Payments)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Payments toward previous/credit bills</td>
                        <td className="px-4 py-2 text-right font-medium text-emerald-700">{m(data.purchases.due_paid)}</td>
                      </tr>
                      <tr className="bg-emerald-50/40">
                        <td className="px-4 py-2.5 font-bold text-emerald-900">Total Paid to Suppliers (Period)</td>
                        <td className="px-4 py-2.5 text-xs text-emerald-700">Memo Paid + Khata Due Paid</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700">{m(data.purchases.total_paid)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700">Period Credit Purchase (Unpaid on Memos)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Billed − Day-1 Cash Paid</td>
                        <td className="px-4 py-2 text-right font-semibold text-amber-700">{m(data.purchases.period_credit)}</td>
                      </tr>
                      <tr className="bg-rose-50/40 border-t-2 border-slate-200">
                        <td className="px-4 py-2.5 font-extrabold text-slate-900">
                          Closing Supplier Due (Trade Payables as of {data.to})
                        </td>
                        <td className="px-4 py-2.5 text-xs text-rose-700">Carried to Schedule 4 (Liabilities)</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-rose-600">{mSigned(data.purchases.closing_supplier_due)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Expandable 10-Row Paginated Purchase Memos */}
                {showPurMemos && purMemos.length > 0 && (
                  <div className="rounded-xl border border-[#eef0f6] bg-[#fbfcff] overflow-hidden print:hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left tabular-nums">
                        <thead className="bg-[#f4f5fb] text-[10px] font-bold text-slate-500 uppercase">
                          <tr>
                            <th className="px-3.5 py-2">Date</th>
                            <th className="px-3 py-2">Memo #</th>
                            <th className="px-3 py-2">Supplier</th>
                            <th className="px-3 py-2 text-right">Billed</th>
                            <th className="px-3 py-2 text-right">Paid</th>
                            <th className="px-3.5 py-2 text-right">Memo Due</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eef0f6]">
                          {pagedPurMemos.map((pm) => (
                            <tr key={pm.id} className="hover:bg-white">
                              <td className="px-3.5 py-2 font-mono text-slate-500">{pm.date}</td>
                              <td className="px-3 py-2 font-bold text-indigo-600">{pm.memo_no}</td>
                              <td className="px-3 py-2 text-slate-700">{pm.supplier_name}</td>
                              <td className="px-3 py-2 text-right font-semibold">{m(pm.final_payable)}</td>
                              <td className="px-3 py-2 text-right text-emerald-600 font-semibold">{m(pm.paid_amount)}</td>
                              <td className={`px-3.5 py-2 text-right font-bold ${pm.memo_due > 0.005 ? 'text-rose-600' : 'text-slate-400'}`}>
                                {m(pm.memo_due)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {purMemos.length > perPage && (
                      <div className="px-3.5 py-2 border-t border-[#eef0f6] flex items-center justify-between text-[11px] text-slate-500">
                        <span>Showing {(safePurPage - 1) * perPage + 1}–{Math.min(safePurPage * perPage, purMemos.length)} of {purMemos.length}</span>
                        <div className="flex items-center gap-1.5">
                          <button type="button" disabled={safePurPage <= 1} onClick={() => setPurPage(safePurPage - 1)} className="px-2 py-0.5 rounded border border-[#dce2ee] bg-white disabled:opacity-40 font-semibold">Prev</button>
                          <span className="font-bold text-slate-700">{safePurPage} / {purTotalPages}</span>
                          <button type="button" disabled={safePurPage >= purTotalPages} onClick={() => setPurPage(safePurPage + 1)} className="px-2 py-0.5 rounded border border-[#dce2ee] bg-white disabled:opacity-40 font-semibold">Next</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* =========================================================== */}
              {/* SCHEDULE 2: SALES & CASH COLLECTION SUMMARY                 */}
              {/* =========================================================== */}
              <section className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Schedule 2 · Sales &amp; Collection Summary (Revenue &amp; Receivables)
                    </h3>
                    <p className="text-[11px] text-slate-400">Accrual sales vs. actual cash received and customer credit receivables</p>
                  </div>
                  {saleMemos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSaleMemos((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 print:hidden"
                    >
                      {showSaleMemos ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      {showSaleMemos ? 'Hide' : 'View'} Sales Memos ({saleMemos.length})
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Particular (Account Head)</th>
                        <th className="px-4 py-2.5">Accounting Basis</th>
                        <th className="px-4 py-2.5 text-right w-44">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          Total Sales Billed <span className="text-xs font-normal text-slate-400">({data.sales.memo_count} memos)</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">Cash + Credit sales memos in period</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900">{m(data.sales.gross_sales)}</td>
                      </tr>
                      {data.sales.returns > 0 && (
                        <tr>
                          <td className="px-4 py-2 text-slate-600 pl-7">Less: Sales Returns</td>
                          <td className="px-4 py-2 text-xs text-slate-400">Goods returned by customers</td>
                          <td className="px-4 py-2 text-right text-amber-700 font-medium">{mParens(data.sales.returns)}</td>
                        </tr>
                      )}
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-bold text-slate-900">Net Sales Revenue</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">Carried to Schedule 3 (Profit &amp; Loss)</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">{m(data.sales.net_sales)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700 pl-7">Cash Received on Sales Memos (Day-1)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Paid immediately on invoice</td>
                        <td className="px-4 py-2 text-right font-medium text-emerald-700">{m(data.sales.memo_cash_received)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700 pl-7">Customer Due Collected (Khata Receipts)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Collected against old/credit dues</td>
                        <td className="px-4 py-2 text-right font-medium text-emerald-700">{m(data.sales.due_collected)}</td>
                      </tr>
                      <tr className="bg-emerald-50/40">
                        <td className="px-4 py-2.5 font-bold text-emerald-900">Total Cash Received from Customers</td>
                        <td className="px-4 py-2.5 text-xs text-emerald-700">Memo Cash + Khata Collections</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700">{m(data.sales.total_cash_received)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700">Period Due Sales (Credit Extended)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Unpaid balance of memos billed in period</td>
                        <td className="px-4 py-2 text-right font-semibold text-amber-700">{m(data.sales.period_due_sales)}</td>
                      </tr>
                      <tr className="bg-amber-50/40 border-t-2 border-slate-200">
                        <td className="px-4 py-2.5 font-extrabold text-slate-900">
                          Closing Customer Due (Trade Receivables as of {data.to})
                        </td>
                        <td className="px-4 py-2.5 text-xs text-amber-800">Current Asset receivable from market</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-amber-700">{mSigned(data.sales.closing_customer_due)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Expandable 10-Row Paginated Sales Memos */}
                {showSaleMemos && saleMemos.length > 0 && (
                  <div className="rounded-xl border border-[#eef0f6] bg-[#fbfcff] overflow-hidden print:hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left tabular-nums">
                        <thead className="bg-[#f4f5fb] text-[10px] font-bold text-slate-500 uppercase">
                          <tr>
                            <th className="px-3.5 py-2">Date</th>
                            <th className="px-3 py-2">Memo #</th>
                            <th className="px-3 py-2">Customer</th>
                            <th className="px-3 py-2 text-right">Net Total</th>
                            <th className="px-3 py-2 text-right">Cash Paid</th>
                            <th className="px-3 py-2 text-right">Due</th>
                            <th className="px-3.5 py-2 text-right">Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eef0f6]">
                          {pagedSaleMemos.map((sm) => (
                            <tr key={sm.id} className="hover:bg-white">
                              <td className="px-3.5 py-2 font-mono text-slate-500">{sm.date}</td>
                              <td className="px-3 py-2 font-bold text-indigo-600">#{sm.memo_no}</td>
                              <td className="px-3 py-2 text-slate-700">{sm.customer_name}</td>
                              <td className="px-3 py-2 text-right font-semibold">{m(sm.net_total)}</td>
                              <td className="px-3 py-2 text-right text-emerald-600 font-semibold">{m(sm.paid_amount)}</td>
                              <td className={`px-3 py-2 text-right font-bold ${sm.memo_due > 0.005 ? 'text-amber-700' : 'text-slate-400'}`}>
                                {m(sm.memo_due)}
                              </td>
                              <td className={`px-3.5 py-2 text-right font-semibold ${sm.total_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {mSigned(sm.total_profit)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {saleMemos.length > perPage && (
                      <div className="px-3.5 py-2 border-t border-[#eef0f6] flex items-center justify-between text-[11px] text-slate-500">
                        <span>Showing {(safeSalePage - 1) * perPage + 1}–{Math.min(safeSalePage * perPage, saleMemos.length)} of {saleMemos.length}</span>
                        <div className="flex items-center gap-1.5">
                          <button type="button" disabled={safeSalePage <= 1} onClick={() => setSalePage(safeSalePage - 1)} className="px-2 py-0.5 rounded border border-[#dce2ee] bg-white disabled:opacity-40 font-semibold">Prev</button>
                          <span className="font-bold text-slate-700">{safeSalePage} / {saleTotalPages}</span>
                          <button type="button" disabled={safeSalePage >= saleTotalPages} onClick={() => setSalePage(safeSalePage + 1)} className="px-2 py-0.5 rounded border border-[#dce2ee] bg-white disabled:opacity-40 font-semibold">Next</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* =========================================================== */}
              {/* SCHEDULE 3: INCOME, EXPENSES & NET PROFIT (IAS 1 P&L)       */}
              {/* =========================================================== */}
              <section className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Schedule 3 · Statement of Profit &amp; Loss (Income &amp; Operating Expenses)
                    </h3>
                    <p className="text-[11px] text-slate-400">IAS 1 accrual profitability — Fixed Assets, Deposits &amp; Loans excluded per accounting rules</p>
                  </div>
                  {data.profit_loss.expense_categories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOpexCats((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 print:hidden"
                    >
                      {showOpexCats ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      {showOpexCats ? 'Hide' : 'Show'} Expense Breakdown ({data.profit_loss.expense_categories.length})
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Particular (Income / Expense Head)</th>
                        <th className="px-4 py-2.5">Notes / Margin</th>
                        <th className="px-4 py-2.5 text-right w-44">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">Net Sales Revenue</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">From Schedule 2</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900">{m(data.profit_loss.net_sales)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-600 pl-7">Less: Cost of Goods Sold (FIFO COGS)</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Exact FIFO landed purchase cost of items sold</td>
                        <td className="px-4 py-2 text-right font-medium text-slate-600">{mParens(data.profit_loss.cogs)}</td>
                      </tr>
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-bold text-slate-900">Gross Profit on Products</td>
                        <td className="px-4 py-2.5 text-xs font-semibold text-emerald-600">{data.profit_loss.gross_margin_pct}% gross margin</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700">{m(data.profit_loss.product_gross_profit)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 text-slate-700 pl-7">Add: Flexiload, MFS &amp; Card Commission Profit</td>
                        <td className="px-4 py-2 text-xs text-slate-400">Service commission income earned in period</td>
                        <td className="px-4 py-2 text-right font-semibold text-indigo-600">+{m(data.profit_loss.mfs_card_profit)}</td>
                      </tr>
                      {(Number(data.profit_loss.supplier_commission_profit || 0) > 0.005 || (data.profit_loss.supplier_commissions?.length ?? 0) > 0) && (
                        <>
                          <tr className="bg-emerald-50/30">
                            <td className="px-4 py-2 text-emerald-800 font-semibold pl-7">
                              Add: Supplier Commissions / Rebates ({data.profit_loss.supplier_commissions?.length || 0})
                            </td>
                            <td className="px-4 py-2 text-xs text-emerald-700">Earned-month supplier target bonuses &amp; rebates</td>
                            <td className="px-4 py-2 text-right font-bold text-emerald-700">
                              +{m(Number(data.profit_loss.supplier_commission_profit || 0))}
                            </td>
                          </tr>
                          {(data.profit_loss.supplier_commissions || []).map((sc) => (
                            <tr key={sc.id} className="bg-emerald-50/15 text-xs">
                              <td className="px-4 py-1.5 pl-10 text-slate-700 font-medium">
                                ↳ {sc.title}
                              </td>
                              <td className="px-4 py-1.5 text-slate-400">
                                Received {sc.date} · {sc.settlement_mode === 'cash_received' ? `Cash (${sc.account_name || 'Cash'})` : 'Due Credit'}
                              </td>
                              <td className="px-4 py-1.5 text-right text-emerald-700 font-semibold">+{m(Number(sc.amount || 0))}</td>
                            </tr>
                          ))}
                        </>
                      )}
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-bold text-slate-900">Total Gross Income</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">Product Gross Profit + MFS / Card + Supplier Commissions</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">{m(data.profit_loss.total_gross_income)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-rose-700">Less: Total Operating Expenses</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">
                          {data.profit_loss.expense_categories.length} categor{data.profit_loss.expense_categories.length === 1 ? 'y' : 'ies'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-rose-600">{mParens(data.profit_loss.operating_expenses)}</td>
                      </tr>
                      {showOpexCats &&
                        data.profit_loss.expense_categories.map((cat) => (
                          <tr key={cat.category} className="bg-rose-50/20 text-xs">
                            <td className="px-4 py-1.5 pl-10 text-slate-600">
                              ↳ {cat.category} <span className="text-slate-400">({cat.cnt})</span>
                            </td>
                            <td className="px-4 py-1.5 text-slate-400">Operating expense</td>
                            <td className="px-4 py-1.5 text-right text-rose-600 font-medium">{m(cat.total)}</td>
                          </tr>
                        ))}
                      <tr className={`border-t-2 border-slate-900 ${data.profit_loss.net_profit >= 0 ? 'bg-emerald-50/60' : 'bg-rose-50/60'}`}>
                        <td className="px-4 py-3 font-extrabold text-slate-900">
                          NET PROFIT / (LOSS) FOR THE PERIOD
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-slate-600">{data.profit_loss.net_margin_pct}% net margin</td>
                        <td className={`px-4 py-3 text-right text-base font-extrabold underline decoration-double ${data.profit_loss.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {mSigned(data.profit_loss.net_profit)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* =========================================================== */}
              {/* SCHEDULE 4: LOANS, MEMBER DEPOSITS & TOTAL LIABILITIES      */}
              {/* =========================================================== */}
              <section className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Schedule 4 · Loans, Member Deposits &amp; Total Liabilities (as of {data.to})
                    </h3>
                    <p className="text-[11px] text-slate-400">External obligations separated cleanly from Owner Capital &amp; Asset purchases</p>
                  </div>
                  {data.liabilities_funding.loan_holders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowLoanHolders((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 print:hidden"
                    >
                      {showLoanHolders ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      {showLoanHolders ? 'Hide' : 'Show'} Loan / Deposit Holders ({data.liabilities_funding.loan_holders.length})
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Liability / Funding Head</th>
                        <th className="px-4 py-2.5 text-right">Period Activity</th>
                        <th className="px-4 py-2.5 text-right w-52 whitespace-nowrap">Closing Balance ({data.to})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">Trade Payables (Supplier Due)</td>
                        <td className="px-4 py-2.5 text-right text-xs text-slate-500">
                          Billed {m(data.purchases.total_billed)} · Paid {m(data.purchases.total_paid)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-rose-600">{mSigned(data.liabilities_funding.supplier_due_closing)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">Loans &amp; Member Deposits Payable</td>
                        <td className="px-4 py-2.5 text-right text-xs text-slate-500">
                          In +{m(data.liabilities_funding.loans_period_in)} · Returned −{m(data.liabilities_funding.loans_period_out)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-amber-700">{m(data.liabilities_funding.loans_closing)}</td>
                      </tr>
                      {showLoanHolders &&
                        data.liabilities_funding.loan_holders.map((h) => (
                          <tr key={h.holder_id} className="bg-amber-50/20 text-xs">
                            <td className="px-4 py-1.5 pl-10 text-slate-700 font-medium">
                              ↳ {h.name}{' '}
                              <span className="text-[10px] uppercase text-slate-400">({h.holder_type.replace('_', ' ')})</span>
                            </td>
                            <td className="px-4 py-1.5 text-right text-slate-400">
                              In +{m(h.period_in)} · Out −{m(h.period_out)}
                            </td>
                            <td className="px-4 py-1.5 text-right font-bold text-amber-700">{m(h.closing_liability)}</td>
                          </tr>
                        ))}
                      <tr className="bg-rose-50/50 border-t-2 border-slate-900">
                        <td className="px-4 py-3 font-extrabold text-slate-900">TOTAL LIABILITIES (ALL OBLIGATIONS)</td>
                        <td className="px-4 py-3 text-right text-xs text-slate-500">Supplier Due + Loans / Deposits</td>
                        <td className="px-4 py-3 text-right text-base font-extrabold text-rose-600 underline decoration-double">
                          {mSigned(data.liabilities_funding.total_liabilities_closing)}
                        </td>
                      </tr>
                      <tr className="bg-[#fafbff] text-xs">
                        <td className="px-4 py-2 text-slate-600">
                          <i>Memo: Owner Capital Injected</i>
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-700 font-semibold">Period +{m(data.liabilities_funding.capital_period_in)}</td>
                        <td className="px-4 py-2 text-right font-bold text-slate-800">{m(data.liabilities_funding.capital_closing)}</td>
                      </tr>
                      <tr className="bg-[#fafbff] text-xs">
                        <td className="px-4 py-2 text-slate-600">
                          <i>Memo: Capital Outflows (Fixed Assets + Deposits + Drawings)</i>
                        </td>
                        <td className="px-4 py-2 text-right text-slate-500">
                          Fixed {m(data.liabilities_funding.fixed_assets_period)} · Dep {m(data.liabilities_funding.security_deposits_period)} · Draw {m(data.liabilities_funding.owner_drawings_period)}
                        </td>
                        <td className="px-4 py-2 text-right font-bold text-slate-700">{m(data.liabilities_funding.capital_outflows_period)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* =========================================================== */}
              {/* SCHEDULE 5: CASH FLOW RECONCILIATION & FINAL BALANCE (IAS 7) */}
              {/* =========================================================== */}
              <section className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                      Schedule 5 · Cash Flow Reconciliation &amp; Final Balance (Direct Method)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Exact mathematical bridge: Opening Balance + Cash In − Cash Out = Final Closing Balance
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCashDetails((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 print:hidden"
                  >
                    {showCashDetails ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    {showCashDetails ? 'Hide' : 'Show'} Inflow / Outflow Details
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eef0f6]">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-bold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Cash Flow Statement Line</th>
                        <th className="px-4 py-2.5">Details</th>
                        <th className="px-4 py-2.5 text-right w-44">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-bold text-slate-800">Opening Cash &amp; Bank Balance</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">Carried forward before {data.from}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">{mSigned(data.cash_flow.opening_cash_bank)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-emerald-700">(+) Total Cash Inflows in Period</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">Sales, Due Receipts, Capital, Loans &amp; MFS Cash-In</td>
                        <td className="px-4 py-2.5 text-right font-bold text-emerald-600">+{m(data.cash_flow.total_in)}</td>
                      </tr>
                      {showCashDetails &&
                        [
                          { label: 'Sales Cash (Day-1)', val: data.cash_flow.inflows.sales_cash },
                          { label: 'Customer Due Collected', val: data.cash_flow.inflows.customer_due },
                          { label: 'Capital / Fund Sources In', val: data.cash_flow.inflows.capital_in },
                          { label: 'Loans / Member Deposits In', val: data.cash_flow.inflows.loans_deposits_in },
                          { label: 'MFS / Flexiload Cash In', val: data.cash_flow.inflows.mobile_mfs_in },
                          { label: 'Recharge Card Sales In', val: data.cash_flow.inflows.card_sales_in },
                          { label: 'Supplier Commissions Received (Cash)', val: Number(data.cash_flow.inflows.supplier_commission_in || 0) },
                          { label: 'Purchase Return Refunds', val: data.cash_flow.inflows.purchase_return_in },
                        ]
                          .filter((x) => x.val > 0.005)
                          .map((x) => (
                            <tr key={x.label} className="bg-emerald-50/20 text-xs">
                              <td className="px-4 py-1.5 pl-10 text-slate-600">↳ {x.label}</td>
                              <td className="px-4 py-1.5 text-slate-400">Cash inflow</td>
                              <td className="px-4 py-1.5 text-right font-medium text-emerald-700">+{m(x.val)}</td>
                            </tr>
                          ))}
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-rose-700">(−) Total Cash Outflows in Period</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">Purchases, Supplier Due, Expenses, Assets, Loans &amp; MFS Load</td>
                        <td className="px-4 py-2.5 text-right font-bold text-rose-600">{mParens(data.cash_flow.total_out)}</td>
                      </tr>
                      {showCashDetails &&
                        [
                          { label: 'Purchases Paid (Day-1)', val: data.cash_flow.outflows.purchases_paid },
                          { label: 'Supplier Due Paid', val: data.cash_flow.outflows.supplier_due_paid },
                          { label: 'Operating Expenses Paid', val: data.cash_flow.outflows.operating_expenses },
                          { label: 'Fixed Assets Purchased', val: data.cash_flow.outflows.fixed_assets },
                          { label: 'Security Deposits Paid', val: data.cash_flow.outflows.security_deposits },
                          { label: 'Owner Drawings', val: data.cash_flow.outflows.owner_drawings },
                          { label: 'Loan / Member Deposit Returns', val: data.cash_flow.outflows.loans_deposits_out },
                          { label: 'MFS / SIM Wallet Loads Out', val: data.cash_flow.outflows.mobile_mfs_out },
                          { label: 'Card Stock Purchase Out', val: data.cash_flow.outflows.card_purchase_out },
                          { label: 'Sale Return Cash Refunds', val: data.cash_flow.outflows.sale_return_out },
                        ]
                          .filter((x) => x.val > 0.005)
                          .map((x) => (
                            <tr key={x.label} className="bg-rose-50/20 text-xs">
                              <td className="px-4 py-1.5 pl-10 text-slate-600">↳ {x.label}</td>
                              <td className="px-4 py-1.5 text-slate-400">Cash outflow</td>
                              <td className="px-4 py-1.5 text-right font-medium text-rose-600">{mParens(x.val)}</td>
                            </tr>
                          ))}
                      {Math.abs(data.cash_flow.reconciliation_adj) > 0.005 && (
                        <tr>
                          <td className="px-4 py-2 text-slate-600">Cash Reconciliation Adjustments</td>
                          <td className="px-4 py-2 text-xs text-slate-400">Physical drawer count adjustment</td>
                          <td className="px-4 py-2 text-right font-medium">{mSigned(data.cash_flow.reconciliation_adj)}</td>
                        </tr>
                      )}
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-slate-700">Net Cash Movement (Surplus / Deficit)</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">Cash In − Cash Out</td>
                        <td className={`px-4 py-2.5 text-right font-bold ${data.cash_flow.net_cash_change >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {mSigned(data.cash_flow.net_cash_change)}
                        </td>
                      </tr>
                      <tr className="bg-indigo-50/60 border-t-2 border-slate-900">
                        <td className="px-4 py-3 font-extrabold text-slate-900">
                          FINAL CLOSING CASH &amp; BANK BALANCE{' '}
                          <span className="whitespace-nowrap">(as of {data.to})</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-indigo-700 font-semibold">
                          Cash in Hand {m(data.cash_flow.cash_in_hand)} · Bank {m(data.cash_flow.bank_balance)}
                        </td>
                        <td className="px-4 py-3 text-right text-base font-extrabold text-indigo-700 underline decoration-double">
                          {mSigned(data.cash_flow.closing_cash_bank)}
                        </td>
                      </tr>
                      <tr className="bg-[#fafbff]">
                        <td className="px-4 py-2.5 font-semibold text-slate-700 pl-7">Add: MFS &amp; Flexiload Wallet Balances</td>
                        <td className="px-4 py-2.5 text-xs text-slate-400">bKash, Nagad, Rocket, GP/BL/Robi SIMs as of {data.to}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-800">{m(data.cash_flow.mfs_wallets)}</td>
                      </tr>
                      <tr className="bg-slate-900 text-white">
                        <td className="px-4 py-3 font-extrabold">TOTAL FINAL LIQUID BALANCE (CASH + BANK + MFS)</td>
                        <td className="px-4 py-3 text-xs text-slate-300">Total cash &amp; digital wallets available</td>
                        <td className="px-4 py-3 text-right text-base font-extrabold">{mSigned(data.cash_flow.total_liquid_closing)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Net Financial Position Strip */}
                <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-4 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                    <span className="font-bold text-slate-800">Financial Position Snapshot:</span>
                    <span>Liquid <b>{m(data.position.total_liquid)}</b></span>
                    <span>+ Stock <b>{m(data.position.stock_value)}</b></span>
                    <span>+ Cust. Due <b>{m(data.position.customer_due)}</b></span>
                    <span>+ Fixed &amp; Dep <b>{m(data.position.fixed_assets + data.position.security_deposits)}</b></span>
                    <span>− Liabilities <b className="text-rose-600">{m(data.position.total_liabilities)}</b></span>
                  </div>
                  <div className="text-sm font-extrabold text-indigo-700">
                    Net Business Worth: {mSigned(data.position.net_worth)}
                  </div>
                </div>

                {/* Corporate Print Signature Lines (visible on Print / PDF) */}
                <div className="hidden print:grid grid-cols-3 gap-8 pt-12 text-xs text-slate-600">
                  <div className="border-t border-slate-400 pt-2 text-center">Prepared By (Accounts)</div>
                  <div className="border-t border-slate-400 pt-2 text-center">Verified By (Manager)</div>
                  <div className="border-t border-slate-400 pt-2 text-center">Approved By (Proprietor)</div>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
