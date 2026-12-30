import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Landmark,
  Trash2,
  Printer,
  Edit2,
  Truck,
  ArrowRight,
  Calculator,
  Wallet,
  RotateCcw,
  ArrowRightLeft,
  Plus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Search,
  Download,
  X,
  TrendingUp,
  Layers,
  ShieldAlert,
  Share2,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import UniversalShareModal, { type ShareTarget } from '../components/UniversalShareModal';

interface CashBreakdown {
  capital_in: number;
  sales_cash_in: number;
  customer_due_in: number;
  purchase_return_in: number;
  mobile_cash_in: number;
  card_cash_in: number;
  fund_deposit_in?: number;
  purchases_paid_out: number;
  supplier_due_out: number;
  operating_expenses_out: number;
  fixed_assets_out: number;
  security_deposit_out: number;
  owner_drawings_out: number;
  sale_return_out: number;
  mobile_cash_out: number;
  card_cash_out: number;
  fund_return_out?: number;
  reconciliation_adj: number;
  total_in: number;
  total_out: number;
  net_cash: number;
}

interface CashSummary {
  date: string;
  opening_cash: number;
  closing_cash: number;
  day_net_cash: number;
  opening_mfs: number;
  closing_mfs: number;
  opening_total_liquid: number;
  closing_total_liquid: number;
  accounts: Array<{
    id: number;
    name: string;
    type: string;
    opening_balance: number;
    day_change: number;
    closing_balance: number;
  }>;
  opening_breakdown: CashBreakdown;
  closing_breakdown: CashBreakdown;
}

interface SupplierPayRow {
  id: number;
  name: string;
  shop: string;
  phone: string;
  memo_count: number;
  opening_due: number;
  total_purchased: number;
  memo_paid: number;
  due_paid: number;
  total_paid: number;
  remaining_due: number;
}

interface SupLedgerMemo {
  id: number;
  memo_no: string;
  date: string;
  total_amount: number;
  paid_amount: number;
  paid_at_memo?: number;
  later_paid?: number;
  total_paid?: number;
  bill_due?: number;
  due_amount: number;
  payment_status?: 'paid' | 'partial' | 'unpaid';
}

interface SupLedgerPayment {
  id: number;
  paid_at: string;
  payment_type: string;
  memo_type?: string | null;
  memo_no: string | null;
  account_name: string | null;
  amount: number;
  note: string;
}

interface SupLedgerEntry {
  key: string;
  date: string;
  sortTs: string;
  kind: 'opening' | 'memo' | 'payment' | 'return';
  ref: string;
  detail: string;
  billed: number;
  paid: number;
  status?: string;
  runningBalance: number;
}

interface CapitalRow {
  id: number;
  date: string;
  source: string;
  amount: number;
  account_id?: number;
  account_name: string | null;
  note: string;
}

interface BalanceSheet {
  assets: {
    cash_and_mfs: number;
    cash_and_bank?: number;
    mfs_wallets?: number;
    stock_value: number;
    customer_due: number;
    fixed_assets: number;
    security_deposits: number;
    total_assets: number;
  };
  liabilities_equity: {
    supplier_due: number;
    member_deposits_payable?: number;
    total_capital: number;
    net_profit: number;
    owner_drawings: number;
    total_liabilities_equity: number;
  };
  fund_utilization: {
    purchases_paid: number;
    fixed_assets: number;
    security_deposits: number;
    operating_expenses: number;
  };
  supplier_summary?: {
    opening_due: number;
    total_purchased: number;
    total_paid: number;
    remaining_due: number;
    paid_pct: number;
    suppliers: SupplierPayRow[];
  };
}

interface FundHolder {
  id: number;
  name: string;
  phone: string;
  holder_type: 'member_deposit' | 'loan' | 'temporary_fund';
  note: string;
  total_in: number;
  total_out: number;
  remaining_liability: number;
  tx_count: number;
  status: 'active' | 'settled';
}

interface FundTx {
  id: number;
  holder_id: number;
  holder_name: string;
  holder_type: string;
  date: string;
  direction: 'in' | 'out';
  amount: number;
  account_id: number;
  account_name: string;
  note: string;
}

interface FundsData {
  holders: FundHolder[];
  transactions: FundTx[];
  summary: {
    total_in: number;
    total_out: number;
    total_liability: number;
    active_count: number;
  };
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const NAFISA_TARGET = 672000;
const PRESET_SOURCES = [
  'Nafisa Enterprise (Cement)',
  'Ijma Foundation',
  'Ijma Foundation Member Deposit',
  'Owner Personal',
];

export default function BalanceSheetPage() {
  const { can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);

  const canTabBalance = can('tab_capital_balance');
  const canTabCapital = can('tab_capital_sources');
  const canTabFunds = can('tab_capital_funds');
  const firstCapTab: 'balance' | 'capital' | 'funds' = canTabBalance ? 'balance' : canTabCapital ? 'capital' : 'funds';
  const [activeTab, setActiveTab] = useState<'balance' | 'capital' | 'funds'>(firstCapTab);
  const [loading, setLoading] = useState(true);
  const [capItems, setCapItems] = useState<CapitalRow[]>([]);
  const [capTotal, setCapTotal] = useState(0);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [bs, setBs] = useState<BalanceSheet | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Tab 1: Collapsible Cash Calculator
  const [showCashCalc, setShowCashCalc] = useState(false);
  const [cashDate, setCashDate] = useState(new Date().toISOString().slice(0, 10));
  const [cashSummary, setCashSummary] = useState<CashSummary | null>(null);
  const [cashViewMode, setCashViewMode] = useState<'opening' | 'closing'>('closing');

  // Tab 2: Capital & Suppliers state
  const [showAddCap, setShowAddCap] = useState(false);
  const [savingCap, setSavingCap] = useState(false);
  const [editingCap, setEditingCap] = useState<CapitalRow | null>(null);
  const [editSavingCap, setEditSavingCap] = useState(false);
  const [deleteCapTarget, setDeleteCapTarget] = useState<CapitalRow | null>(null);
  const [deleteCapConfirm, setDeleteCapConfirm] = useState('');
  const [deleteCapBusy, setDeleteCapBusy] = useState(false);

  const [capView, setCapView] = useState<'grouped' | 'all'>('grouped');
  const [capSearch, setCapSearch] = useState('');
  const [expandedSource, setExpandedSource] = useState<string | null>(null);
  const [expandedPage, setExpandedPage] = useState(1);
  const [expandedPerPage, setExpandedPerPage] = useState(10);
  const [expandedSearch, setExpandedSearch] = useState('');
  const [capAllPage, setCapAllPage] = useState(1);
  const [capAllPerPage, setCapAllPerPage] = useState(10);

  const [supFilter, setSupFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [supSearch, setSupSearch] = useState('');
  const [supPage, setSupPage] = useState(1);
  const [supPerPage, setSupPerPage] = useState(10);
  const [expandedSupId, setExpandedSupId] = useState<number | null>(null);
  const [supLedgerFilter, setSupLedgerFilter] = useState<'all' | 'memos' | 'payments'>('all');
  const [supLedgerPage, setSupLedgerPage] = useState(1);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [supLedgerCache, setSupLedgerCache] = useState<
    Record<number, { loading: boolean; error?: string; memos: SupLedgerMemo[]; payments: SupLedgerPayment[] }>
  >({});

  const toggleSupplierQuickView = async (supId: number) => {
    if (expandedSupId === supId) {
      setExpandedSupId(null);
      return;
    }
    setExpandedSupId(supId);
    setSupLedgerFilter('all');
    setSupLedgerPage(1);
    const cached = supLedgerCache[supId];
    if (cached && !cached.error && !cached.loading) return;

    setSupLedgerCache((prev) => ({
      ...prev,
      [supId]: { loading: true, memos: prev[supId]?.memos || [], payments: prev[supId]?.payments || [] },
    }));
    try {
      const res = await api<{ items: SupLedgerPayment[]; memos: SupLedgerMemo[] }>(
        `/api/parties/supplier/${supId}/payments`
      );
      setSupLedgerCache((prev) => ({
        ...prev,
        [supId]: { loading: false, memos: res.memos || [], payments: res.items || [] },
      }));
    } catch (err) {
      setSupLedgerCache((prev) => ({
        ...prev,
        [supId]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load supplier transactions',
          memos: [],
          payments: [],
        },
      }));
    }
  };

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    source: '',
    amount: '',
    account_id: '1',
    note: '',
  });

  // Tab 3: Member Deposits & Loans state
  const [fundsData, setFundsData] = useState<FundsData>({
    holders: [],
    transactions: [],
    summary: { total_in: 0, total_out: 0, total_liability: 0, active_count: 0 },
  });
  const [fundFilter, setFundFilter] = useState<'all' | 'active' | 'settled'>('all');
  const [fundSearch, setFundSearch] = useState('');
  const [selectedHolderId, setSelectedHolderId] = useState<number | null>(null);
  const [fundTxPage, setFundTxPage] = useState(1);
  const [fundTxPerPage, setFundTxPerPage] = useState(10);
  const [fundTxForm, setFundTxForm] = useState({
    direction: 'in' as 'in' | 'out',
    holder_name: '',
    amount: '',
    account_id: '1',
    date: new Date().toISOString().slice(0, 10),
    note: '',
  });
  const [savingFund, setSavingFund] = useState(false);

  const fmt = (n: number) =>
    Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const m = (n: number) => (privacyMode ? '৳ •••' : `৳ ${fmt(n)}`);
  const mSigned = (n: number) => (privacyMode ? '৳ •••' : n < 0 ? `−৳ ${fmt(Math.abs(n))}` : `৳ ${fmt(n)}`);

  const loadCashSummary = async (d = cashDate) => {
    try {
      const res = await api<CashSummary>(`/api/accounting/cash-summary?date=${d}`);
      setCashSummary(res);
    } catch {
      // ignore transient error
    }
  };

  const loadAll = async () => {
    try {
      const [capRes, bsRes, accRes, fundRes] = await Promise.all([
        api<{ items: CapitalRow[]; total: number }>('/api/expenses/capital'),
        api<BalanceSheet>('/api/expenses/balance-sheet'),
        api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
        api<FundsData>('/api/expenses/funds').catch(() => ({
          holders: [],
          transactions: [],
          summary: { total_in: 0, total_out: 0, total_liability: 0, active_count: 0 },
        })),
      ]);
      setCapItems(capRes.items || []);
      setCapTotal(capRes.total || 0);
      setBs(bsRes);
      setAccounts(accRes.accounts || []);
      setFundsData(fundRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (showCashCalc) loadCashSummary(cashDate);
  }, [cashDate, showCashCalc]);

  const setCashDateDaysAgo = (daysAgo: number) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - daysAgo);
    setCashDate(dt.toISOString().slice(0, 10));
  };

  // --- Grouped Capital Sources (e.g. Nafisa shows as 1 row -> click to expand!) ---
  const groupedCapital = useMemo(() => {
    const map = new Map<string, { source: string; total: number; count: number; lastDate: string; entries: CapitalRow[] }>();
    for (const c of capItems) {
      const key = (c.source || 'Other').trim();
      const g = map.get(key) || { source: key, total: 0, count: 0, lastDate: '', entries: [] };
      g.total = Math.round((g.total + Number(c.amount || 0)) * 100) / 100;
      g.count++;
      if (!g.lastDate || c.date > g.lastDate) g.lastDate = c.date;
      g.entries.push(c);
      map.set(key, g);
    }
    const arr = Array.from(map.values()).sort((a, b) => b.total - a.total);
    const q = capSearch.trim().toLowerCase();
    if (!q) return arr;
    return arr.filter(
      (g) =>
        g.source.toLowerCase().includes(q) ||
        g.entries.some((e) => (e.note || '').toLowerCase().includes(q) || e.date.includes(q))
    );
  }, [capItems, capSearch]);

  const filteredCapAll = useMemo(() => {
    const q = capSearch.trim().toLowerCase();
    if (!q) return capItems;
    return capItems.filter(
      (c) =>
        c.source.toLowerCase().includes(q) ||
        (c.note || '').toLowerCase().includes(q) ||
        c.date.includes(q) ||
        (c.account_name || '').toLowerCase().includes(q)
    );
  }, [capItems, capSearch]);

  const capAllTotalPages = Math.max(1, Math.ceil(filteredCapAll.length / capAllPerPage));
  const safeCapAllPage = Math.min(capAllPage, capAllTotalPages);

  // --- Supplier Payments Filtering & Pagination ---
  const filteredSups = useMemo(() => {
    const list = bs?.supplier_summary?.suppliers || [];
    const q = supSearch.trim().toLowerCase();
    return list.filter((s) => {
      if (supFilter === 'due' && s.remaining_due <= 0.005) return false;
      if (supFilter === 'paid' && s.remaining_due > 0.005) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || (s.shop || '').toLowerCase().includes(q);
    });
  }, [bs, supFilter, supSearch]);

  const supTotalPages = Math.max(1, Math.ceil(filteredSups.length / supPerPage));
  const safeSupPage = Math.min(supPage, supTotalPages);

  // --- Member Funds ---
  const matchedFormHolder = useMemo(() => {
    const q = fundTxForm.holder_name.trim().toLowerCase();
    if (!q) return null;
    return fundsData.holders.find((h) => h.name.trim().toLowerCase() === q) || null;
  }, [fundsData.holders, fundTxForm.holder_name]);

  const txWithRunning = useMemo(() => {
    const chrono = [...fundsData.transactions].sort((a, b) => {
      const dc = String(a.date).localeCompare(String(b.date));
      return dc !== 0 ? dc : a.id - b.id;
    });
    const runByHolder = new Map<number, number>();
    const enriched = chrono.map((t) => {
      const prev = runByHolder.get(t.holder_id) || 0;
      const next = Math.round((prev + (t.direction === 'in' ? t.amount : -t.amount)) * 100) / 100;
      runByHolder.set(t.holder_id, next);
      return { ...t, running_liability: next };
    });
    const filtered = selectedHolderId
      ? enriched.filter((t) => Number(t.holder_id) === Number(selectedHolderId))
      : enriched;
    return filtered.reverse();
  }, [fundsData.transactions, selectedHolderId]);

  const fundTxTotalPages = Math.max(1, Math.ceil(txWithRunning.length / fundTxPerPage));
  const safeFundTxPage = Math.min(fundTxPage, fundTxTotalPages);

  // --- Handlers ---
  const handleAddCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCap || !form.source.trim() || Number(form.amount) <= 0) return;
    setSavingCap(true);
    setNotice(null);
    try {
      await api('/api/expenses/capital', {
        method: 'POST',
        body: JSON.stringify({
          date: form.date,
          source: form.source.trim(),
          amount: Number(form.amount),
          account_id: Number(form.account_id),
          note: form.note.trim(),
        }),
      });
      setNotice({ type: 'ok', text: `Added ৳${Number(form.amount).toLocaleString()} capital from "${form.source.trim()}".` });
      setForm({ ...form, source: '', amount: '', note: '' });
      setShowAddCap(false);
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add capital' });
    } finally {
      setSavingCap(false);
    }
  };

  const handleConfirmDeleteCapital = async () => {
    if (!deleteCapTarget || deleteCapBusy) return;
    const isPastDate = deleteCapTarget.date < new Date().toISOString().slice(0, 10);
    if (isPastDate && deleteCapConfirm.trim().toUpperCase() !== 'CONFIRM') return;
    setDeleteCapBusy(true);
    try {
      await api(`/api/expenses/capital/${deleteCapTarget.id}`, { method: 'DELETE' });
      setNotice({
        type: 'ok',
        text: `Deleted capital entry (${deleteCapTarget.source} · ৳${Number(deleteCapTarget.amount).toLocaleString()}) and synced balances.`,
      });
      setDeleteCapTarget(null);
      setDeleteCapConfirm('');
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete capital entry' });
    } finally {
      setDeleteCapBusy(false);
    }
  };

  const handleMoveCapitalToLiability = async (c: CapitalRow) => {
    if (
      !confirm(
        `Move "${c.source}" (৳ ${Number(c.amount).toLocaleString()}) from Owner Capital to Member Deposits (Liability)?\n\nCash in Hand will NOT change (৳ 0.00 difference). You will then be able to pay back this fund anytime.`
      )
    ) {
      return;
    }
    try {
      const res = await api<{ ok: boolean; holder_id: number; holder_name: string }>(
        `/api/expenses/capital/${c.id}/move-to-liability`,
        { method: 'POST' }
      );
      await loadAll();
      setSelectedHolderId(res.holder_id);
      setActiveTab('funds');
      setNotice({
        type: 'ok',
        text: `Moved "${res.holder_name}" (৳ ${Number(c.amount).toLocaleString()}) to Member Deposits & Loans (Liability).`,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reclassify entry');
    }
  };

  const handleSaveFundTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingFund) return;
    setNotice(null);
    const name = fundTxForm.holder_name.trim();
    const amt = Number(fundTxForm.amount);
    if (!name || !amt || amt <= 0) {
      setNotice({ type: 'error', text: 'Enter a valid person name and amount > 0.' });
      return;
    }
    setSavingFund(true);
    try {
      await api('/api/expenses/funds/tx', {
        method: 'POST',
        body: JSON.stringify({
          holder_id: matchedFormHolder?.id,
          holder_name: name,
          direction: fundTxForm.direction,
          amount: amt,
          account_id: Number(fundTxForm.account_id || 1),
          date: fundTxForm.date,
          note: fundTxForm.note.trim(),
        }),
      });
      setFundTxForm((prev) => ({
        ...prev,
        holder_name: prev.direction === 'out' ? '' : prev.holder_name,
        amount: '',
        note: '',
      }));
      setNotice({
        type: 'ok',
        text:
          fundTxForm.direction === 'in'
            ? `Stored ৳${amt.toLocaleString()} from "${name}" as Liability (+৳${amt.toLocaleString()} added to Cash).`
            : `Paid back ৳${amt.toLocaleString()} to "${name}" (Liability reduced & Cash updated).`,
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save transaction' });
    } finally {
      setSavingFund(false);
    }
  };

  const exportSuppliersCsv = () => {
    if (filteredSups.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = 'supplier,shop,memos,opening_due,total_purchased,total_paid,remaining_due\n';
    const body = filteredSups
      .map((s) =>
        [
          esc(s.name),
          esc(s.shop || ''),
          s.memo_count,
          s.opening_due.toFixed(2),
          s.total_purchased.toFixed(2),
          s.total_paid.toFixed(2),
          s.remaining_due.toFixed(2),
        ].join(',')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplier_payments_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalLiabilities = bs
    ? Number(bs.liabilities_equity.supplier_due || 0) + Number(bs.liabilities_equity.member_deposits_payable || 0)
    : 0;
  const remainingFromCapital = bs
    ? capTotal -
      bs.fund_utilization.purchases_paid -
      bs.fund_utilization.fixed_assets -
      bs.fund_utilization.security_deposits -
      bs.fund_utilization.operating_expenses
    : 0;
  const bsBalanced = bs
    ? Math.abs(bs.assets.total_assets - bs.liabilities_equity.total_liabilities_equity) < 1
    : true;

  return (
    <div className="space-y-5">
      {/* Header + Clean 3-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Capital &amp; Balance</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Balance sheet, grouped capital sources, supplier payments &amp; returnable liabilities
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl border border-[#eceef5] bg-white p-1 gap-0.5">
            {canTabBalance && (
              <button
                type="button"
                onClick={() => setActiveTab('balance')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'balance' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Balance Sheet
              </button>
            )}
            {canTabCapital && (
              <button
                type="button"
                onClick={() => setActiveTab('capital')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'capital' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>Capital &amp; Suppliers</span>
              </button>
            )}
            {canTabFunds && (
              <button
                type="button"
                onClick={() => setActiveTab('funds')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'funds' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Wallet className={`w-3.5 h-3.5 ${activeTab === 'funds' ? 'text-white' : 'text-amber-500'}`} />
                <span>Member Deposits</span>
                {fundsData.summary.total_liability > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                      activeTab === 'funds' ? 'bg-indigo-400 text-white' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {privacyMode ? '•••' : `৳${Math.round(fundsData.summary.total_liability).toLocaleString()}`}
                  </span>
                )}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-slate-600 text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5 text-slate-400" /> Print
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 print:hidden ${
            notice.type === 'error'
              ? 'bg-rose-50 text-rose-700 border border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {loading && !bs ? (
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-12 text-center text-xs text-slate-400">
          Loading Capital &amp; Balance Sheet...
        </div>
      ) : activeTab === 'balance' && bs ? (
        /* ================================================================= */
        /* TAB 1: CLEAN EXECUTIVE BALANCE SHEET                              */
        /* ================================================================= */
        <div className="space-y-5">
          {/* 4 Clean KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400">Total Assets</div>
                <div className="text-lg font-extrabold text-slate-900 truncate mt-0.5">{m(bs.assets.total_assets)}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('capital')}
              className="text-left bg-white rounded-2xl border border-[#eef0f6] hover:border-indigo-200 shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400">Total Capital ({groupedCapital.length} sources)</div>
                <div className="text-lg font-extrabold text-emerald-600 truncate mt-0.5">{m(bs.liabilities_equity.total_capital)}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('funds')}
              className="text-left bg-white rounded-2xl border border-[#eef0f6] hover:border-amber-200 shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400">Total Liabilities (Due + Loans)</div>
                <div className="text-lg font-extrabold text-amber-600 truncate mt-0.5">{m(totalLiabilities)}</div>
              </div>
            </button>

            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 flex items-center gap-3.5">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${bs.liabilities_equity.net_profit >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400">Retained Net Profit</div>
                <div className={`text-lg font-extrabold truncate mt-0.5 ${bs.liabilities_equity.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {mSigned(bs.liabilities_equity.net_profit)}
                </div>
              </div>
            </div>
          </div>

          {/* Modern Balance Sheet T-Account Card */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 bg-[#fafbfe]">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Balance Sheet</h2>
                <p className="text-[11px] text-slate-400">Assets = Liabilities + Owner Equity</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  bsBalanced ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {bsBalanced ? 'Balanced' : 'Review Difference'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="bg-[#f8f9fc] border-b border-[#eef0f6] text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                    <th className="px-5 py-3 text-left border-r border-[#eef0f6] w-1/3">Assets (What Business Owns)</th>
                    <th className="px-4 py-3 text-right border-r border-[#e2e6f0] w-1/6">Amount</th>
                    <th className="px-5 py-3 text-left border-r border-[#eef0f6] w-1/3">Liabilities &amp; Equity (Sources)</th>
                    <th className="px-4 py-3 text-right w-1/6">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  <tr className="hover:bg-[#fafbfe]">
                    <td className="px-5 py-3 border-r border-[#f1f3f9] text-slate-700">
                      <div className="font-semibold text-slate-800">Cash &amp; MFS Balances</div>
                      {bs.assets.cash_and_bank !== undefined && (
                        <div className="text-[11px] text-slate-400">
                          Cash/Bank: {m(bs.assets.cash_and_bank)} · MFS/SIM: {m(bs.assets.mfs_wallets || 0)}
                        </div>
                      )}
                    </td>
                    <td className={`px-4 py-3 border-r border-[#e2e6f0] text-right font-bold ${bs.assets.cash_and_mfs < 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                      {mSigned(bs.assets.cash_and_mfs)}
                    </td>
                    <td className="px-5 py-3 border-r border-[#f1f3f9] text-slate-700">
                      <button type="button" onClick={() => setActiveTab('capital')} className="hover:text-indigo-600 hover:underline font-medium text-left">
                        Supplier Due (Payable)
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-rose-600">{m(bs.liabilities_equity.supplier_due)}</td>
                  </tr>
                  <tr className="hover:bg-[#fafbfe]">
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Inventory Stock Value (FIFO)</td>
                    <td className="px-4 py-3 border-r border-[#e2e6f0] text-right font-bold text-slate-800">{m(bs.assets.stock_value)}</td>
                    <td className="px-5 py-3 border-r border-[#f1f3f9]">
                      <button type="button" onClick={() => setActiveTab('funds')} className="hover:underline text-amber-700 font-semibold text-left">
                        Member Deposits &amp; Loans (Payable)
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-amber-600">
                      {m(bs.liabilities_equity.member_deposits_payable ?? 0)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#fafbfe]">
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Customer Due (Receivable)</td>
                    <td className="px-4 py-3 border-r border-[#e2e6f0] text-right font-bold text-slate-800">{m(bs.assets.customer_due)}</td>
                    <td className="px-5 py-3 border-r border-[#f1f3f9]">
                      <button type="button" onClick={() => setActiveTab('capital')} className="hover:underline text-indigo-600 font-semibold text-left">
                        Total Capital Received
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-indigo-600">{m(bs.liabilities_equity.total_capital)}</td>
                  </tr>
                  <tr className="hover:bg-[#fafbfe]">
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Fixed Assets (Decor, Furniture, Lighting)</td>
                    <td className="px-4 py-3 border-r border-[#e2e6f0] text-right font-bold text-slate-800">{m(bs.assets.fixed_assets)}</td>
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Retained Net Profit</td>
                    <td className={`px-4 py-3 text-right font-bold ${bs.liabilities_equity.net_profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {mSigned(bs.liabilities_equity.net_profit)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#fafbfe]">
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Shop Security Deposit &amp; Advance Rent</td>
                    <td className="px-4 py-3 border-r border-[#e2e6f0] text-right font-bold text-slate-800">{m(bs.assets.security_deposits)}</td>
                    <td className="px-5 py-3 border-r border-[#f1f3f9] font-medium text-slate-700">Less: Owner Drawings</td>
                    <td className="px-4 py-3 text-right font-bold text-amber-600">−{m(bs.liabilities_equity.owner_drawings)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-[#f8f9fc] border-t-2 border-[#e2e6f0] font-extrabold text-slate-900 tabular-nums">
                    <td className="px-5 py-3.5 border-r border-[#f1f3f9]">Total Assets</td>
                    <td className="px-4 py-3.5 border-r border-[#e2e6f0] text-right text-emerald-700 text-sm">
                      {m(bs.assets.total_assets)}
                    </td>
                    <td className="px-5 py-3.5 border-r border-[#f1f3f9]">Total Liabilities &amp; Equity</td>
                    <td className="px-4 py-3.5 text-right text-slate-900 text-sm">
                      {m(bs.liabilities_equity.total_liabilities_equity)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Compact Fund Utilization Strip */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3 print:hidden">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Where Capital Went (Fund Utilization)</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs tabular-nums">
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl p-3">
                <div className="text-slate-400">Purchases Paid</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{m(bs.fund_utilization.purchases_paid)}</div>
              </div>
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl p-3">
                <div className="text-slate-400">Fixed Assets</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{m(bs.fund_utilization.fixed_assets)}</div>
              </div>
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl p-3">
                <div className="text-slate-400">Security Deposit</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{m(bs.fund_utilization.security_deposits)}</div>
              </div>
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl p-3">
                <div className="text-slate-400">Operating Expenses</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{m(bs.fund_utilization.operating_expenses)}</div>
              </div>
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                <div className="text-indigo-600 font-semibold">Remaining from Capital</div>
                <div className="text-sm font-extrabold text-indigo-800 mt-0.5">{mSigned(remainingFromCapital)}</div>
              </div>
            </div>
          </div>

          {/* Collapsible Cash in Hand Formula & Historical Date Checker */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden print:hidden">
            <button
              type="button"
              onClick={() => setShowCashCalc((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#fafbfe] transition"
            >
              <div className="flex items-center gap-2.5">
                {showCashCalc ? <ChevronDown className="w-4 h-4 text-indigo-500" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <Calculator className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="text-xs font-bold text-slate-800">Cash in Hand Formula &amp; Date Checker</div>
                  <div className="text-[11px] text-slate-400">Click to audit exact Opening &amp; Closing Cash proof on any historical date</div>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-indigo-600">{showCashCalc ? 'Hide' : 'Inspect →'}</span>
            </button>

            {showCashCalc && cashSummary && (() => {
              const bd = cashViewMode === 'opening' ? cashSummary.opening_breakdown : cashSummary.closing_breakdown;
              return (
                <div className="px-5 pb-5 pt-3 border-t border-[#f1f3f9] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => setCashDateDaysAgo(0)} className="px-2.5 py-1 rounded-xl border border-[#eceef5] text-xs font-semibold hover:bg-slate-50">Today</button>
                      <button type="button" onClick={() => setCashDateDaysAgo(1)} className="px-2.5 py-1 rounded-xl border border-[#eceef5] text-xs font-semibold hover:bg-slate-50">Yesterday</button>
                      <button type="button" onClick={() => setCashDate(new Date().toISOString().slice(0, 8) + '01')} className="px-2.5 py-1 rounded-xl border border-[#eceef5] text-xs font-semibold hover:bg-slate-50">1st of Month</button>
                      <input type="date" value={cashDate} onChange={(e) => setCashDate(e.target.value)} className="px-2.5 py-1 rounded-xl border border-[#eceef5] bg-[#f8f9fc] text-xs font-medium" />
                    </div>
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                      <button type="button" onClick={() => setCashViewMode('opening')} className={`px-2.5 py-1 rounded-lg font-semibold ${cashViewMode === 'opening' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'}`}>Opening Proof</button>
                      <button type="button" onClick={() => setCashViewMode('closing')} className={`px-2.5 py-1 rounded-lg font-semibold ${cashViewMode === 'closing' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'}`}>Closing Proof</button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                      <div className="text-slate-400">Opening ({cashSummary.date})</div>
                      <div className="text-sm font-extrabold text-slate-900 mt-0.5">{mSigned(cashSummary.opening_cash)}</div>
                    </div>
                    <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3">
                      <div className="text-slate-400">Day Net Change</div>
                      <div className={`text-sm font-extrabold mt-0.5 ${cashSummary.day_net_cash >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {cashSummary.day_net_cash >= 0 ? '+' : '−'}{m(Math.abs(cashSummary.day_net_cash))}
                      </div>
                    </div>
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3">
                      <div className="text-indigo-600 font-semibold">Closing Cash</div>
                      <div className="text-sm font-extrabold text-indigo-900 mt-0.5">{mSigned(cashSummary.closing_cash)}</div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                      <div className="text-emerald-700 font-semibold">MFS / SIM Wallets</div>
                      <div className="text-sm font-extrabold text-emerald-900 mt-0.5">{m(cashSummary.closing_mfs)}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs tabular-nums">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/35 p-3.5 space-y-1.5">
                      <div className="font-bold text-emerald-800 uppercase border-b border-emerald-200/70 pb-1 flex justify-between">
                        <span>Cash In (+)</span>
                        <span>+{m(bd.total_in)}</span>
                      </div>
                      <div className="flex justify-between"><span>Capital &amp; Fund Sources</span><b>{m(bd.capital_in)}</b></div>
                      <div className="flex justify-between"><span>Sales Cash Received</span><b>{m(bd.sales_cash_in)}</b></div>
                      <div className="flex justify-between"><span>Customer Due Received</span><b>{m(bd.customer_due_in)}</b></div>
                      <div className="flex justify-between"><span>Purchase Return Refunds</span><b>{m(bd.purchase_return_in)}</b></div>
                      <div className="flex justify-between"><span>Mobile / Card Cash In</span><b>{m(bd.mobile_cash_in + bd.card_cash_in)}</b></div>
                      {(bd.fund_deposit_in ?? 0) > 0 && (
                        <div className="flex justify-between text-violet-700"><span>Member Deposits / Loans</span><b>{m(bd.fund_deposit_in ?? 0)}</b></div>
                      )}
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/35 p-3.5 space-y-1.5">
                      <div className="font-bold text-rose-800 uppercase border-b border-rose-200/70 pb-1 flex justify-between">
                        <span>Cash Out (−)</span>
                        <span>−{m(bd.total_out)}</span>
                      </div>
                      <div className="flex justify-between"><span>Purchases Paid</span><b>{m(bd.purchases_paid_out)}</b></div>
                      <div className="flex justify-between"><span>Supplier Due Paid</span><b>{m(bd.supplier_due_out)}</b></div>
                      <div className="flex justify-between"><span>Operating Expenses</span><b>{m(bd.operating_expenses_out)}</b></div>
                      <div className="flex justify-between"><span>Fixed Assets + Security Deposit</span><b>{m(bd.fixed_assets_out + bd.security_deposit_out)}</b></div>
                      <div className="flex justify-between"><span>Drawings + Sale Return Refunds</span><b>{m(bd.owner_drawings_out + bd.sale_return_out)}</b></div>
                      <div className="flex justify-between"><span>Mobile Loads / Cash-Out / Cards</span><b>{m(bd.mobile_cash_out + bd.card_cash_out)}</b></div>
                      {(bd.fund_return_out ?? 0) > 0 && (
                        <div className="flex justify-between text-rose-700"><span>Member Deposits Returned</span><b>{m(bd.fund_return_out ?? 0)}</b></div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      ) : activeTab === 'capital' ? (
        /* ================================================================= */
        /* TAB 2: GROUPED CAPITAL SOURCES + PAGINATED SUPPLIER PAYMENTS      */
        /* ================================================================= */
        <div className="space-y-5">
          {/* 1. CAPITAL & FUND SOURCES (Grouped Expandable Rows + All Entries Toggle) */}
          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-emerald-600" />
                  <span>Capital &amp; Fund Sources</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums">
                    Total {m(capTotal)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Click any source (like Nafisa Enterprise) to expand all dated entries
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setCapView('grouped')}
                    className={`px-3 py-1 rounded-lg font-semibold transition ${
                      capView === 'grouped' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Grouped ({groupedCapital.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCapView('all');
                      setCapAllPage(1);
                    }}
                    className={`px-3 py-1 rounded-lg font-semibold transition ${
                      capView === 'all' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    All Entries ({capItems.length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search source or note..."
                    value={capSearch}
                    onChange={(e) => {
                      setCapSearch(e.target.value);
                      setCapAllPage(1);
                    }}
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-44 focus:outline-none focus:bg-white focus:border-indigo-400"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddCap((v) => !v)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Capital
                </button>
              </div>
            </div>

            {/* Collapsible Add Capital Form */}
            {showAddCap && (
              <form
                onSubmit={handleAddCapital}
                className="p-5 bg-indigo-50/35 border-b border-indigo-100 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end print:hidden"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                  <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Capital Source / From *</label>
                  <select
                    required
                    value={PRESET_SOURCES.includes(form.source) ? form.source : form.source ? '__custom__' : ''}
                    onChange={(e) => setForm({ ...form, source: e.target.value === '__custom__' ? ' ' : e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Select capital source...</option>
                    {PRESET_SOURCES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                    <option value="__custom__">Other (Type Custom)...</option>
                  </select>
                  {form.source !== '' && !PRESET_SOURCES.includes(form.source) && (
                    <input
                      type="text"
                      required
                      placeholder="Enter custom source name..."
                      value={form.source.trimStart()}
                      onChange={(e) => setForm({ ...form, source: e.target.value || ' ' })}
                      className={`${inputCls} mt-1.5`}
                    />
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
                  <input type="number" step="0.01" min="0.01" required placeholder="0.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                  <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className={inputCls}>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2 flex gap-1.5">
                  <button type="submit" disabled={savingCap} className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold">
                    {savingCap ? '...' : 'Save'}
                  </button>
                  <button type="button" onClick={() => setShowAddCap(false)} className="px-2.5 py-2 rounded-xl border border-[#eceef5] bg-white text-xs text-slate-500 hover:bg-slate-50">
                    ✕
                  </button>
                </div>
                <div className="sm:col-span-12">
                  <input type="text" placeholder="Note (optional)..." value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />
                </div>
              </form>
            )}

            {capView === 'grouped' ? (
              /* GROUPED ACCORDION VIEW (Nafisa = 1 row -> click to expand all 24 paginated records!) */
              <div className="divide-y divide-[#f1f3f9]">
                {groupedCapital.map((grp) => {
                  const isOpen = expandedSource === grp.source;
                  const isNafisa = grp.source.toLowerCase().includes('nafisa') || grp.source.toLowerCase().includes('nafiza');
                  const nafisaPct = isNafisa ? Math.min(100, Math.round((grp.total / NAFISA_TARGET) * 100)) : null;
                  const nafisaRem = isNafisa ? Math.max(0, NAFISA_TARGET - grp.total) : 0;
                  const sharePct = capTotal > 0 ? Math.round((grp.total / capTotal) * 100) : 0;

                  const subFiltered = isOpen
                    ? grp.entries.filter((e) => {
                        const q = expandedSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (e.note || '').toLowerCase().includes(q) || e.date.includes(q) || String(e.amount).includes(q);
                      })
                    : [];
                  const subTotalPages = Math.max(1, Math.ceil(subFiltered.length / expandedPerPage));
                  const safeSubPage = Math.min(expandedPage, subTotalPages);
                  const subPaged = subFiltered.slice((safeSubPage - 1) * expandedPerPage, safeSubPage * expandedPerPage);

                  return (
                    <div key={grp.source}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isOpen) {
                            setExpandedSource(null);
                          } else {
                            setExpandedSource(grp.source);
                            setExpandedPage(1);
                            setExpandedSearch('');
                          }
                        }}
                        className={`w-full px-5 py-4 text-left flex flex-wrap items-center justify-between gap-4 transition-colors ${
                          isOpen ? 'bg-indigo-50/40' : 'hover:bg-[#f8f9fc]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition ${isOpen ? 'bg-indigo-500 text-white' : 'bg-[#f4f5fb] text-slate-500'}`}>
                            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900 text-sm">{grp.source}</span>
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 text-[11px] font-semibold tabular-nums">
                                {grp.count} {grp.count === 1 ? 'entry' : 'entries'}
                              </span>
                              <span className="text-[11px] text-slate-400">Last: {grp.lastDate}</span>
                            </div>
                            {isNafisa ? (
                              <div className="mt-1.5 max-w-md space-y-1">
                                <div className="flex justify-between text-[11px] tabular-nums">
                                  <span className="text-slate-500">
                                    Investment Target ({nafisaPct}% of {m(NAFISA_TARGET)})
                                  </span>
                                  <span className="text-rose-600 font-semibold">Remaining: {m(nafisaRem)}</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                                  <div style={{ width: `${nafisaPct}%` }} className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full" />
                                </div>
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400 mt-0.5">{sharePct}% of total capital</div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 tabular-nums">
                          <div className="text-right">
                            <div className="text-base font-extrabold text-emerald-600">{m(grp.total)}</div>
                            <div className="text-[10.5px] text-indigo-600 font-semibold">
                              {isOpen ? 'Hide records' : 'Click to view all →'}
                            </div>
                          </div>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareTarget({
                                type: 'capital_source',
                                key: grp.source,
                                label: grp.source,
                                sublabel: `${grp.count} entries · Total ${m(grp.total)}`,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setShareTarget({
                                  type: 'capital_source',
                                  key: grp.source,
                                  label: grp.source,
                                  sublabel: `${grp.count} entries · Total ${m(grp.total)}`,
                                });
                              }
                            }}
                            title={`Share all ${grp.source} details`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold transition print:hidden"
                          >
                            <Share2 className="w-3.5 h-3.5" /> Share
                          </span>
                        </div>
                      </button>

                      {/* Expanded Individual Records with Search & 10-Row Pagination */}
                      {isOpen && (
                        <div className="bg-[#fafbfe] border-t border-indigo-100/80 px-5 py-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-600">
                              All entries for <b className="text-slate-900">{grp.source}</b> ({subFiltered.length})
                            </div>
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                placeholder="Filter date, note, amount..."
                                value={expandedSearch}
                                onChange={(e) => {
                                  setExpandedSearch(e.target.value);
                                  setExpandedPage(1);
                                }}
                                className="pl-8 pr-3 py-1 rounded-xl bg-white border border-[#eceef5] text-xs w-48"
                              />
                            </div>
                          </div>

                          <div className="bg-white rounded-xl border border-[#eef0f6] overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                                  <tr>
                                    <th className="px-4 py-2.5">#</th>
                                    <th className="px-3 py-2.5">Date</th>
                                    <th className="px-3 py-2.5">Account</th>
                                    <th className="px-3 py-2.5">Note</th>
                                    <th className="px-3 py-2.5 text-right">Amount</th>
                                    <th className="px-4 py-2.5 text-right print:hidden">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                                  {subPaged.map((c, idx) => (
                                    <tr key={c.id} className="hover:bg-[#f8f9fc]">
                                      <td className="px-4 py-2.5 text-slate-400">{(safeSubPage - 1) * expandedPerPage + idx + 1}</td>
                                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap font-medium">{c.date}</td>
                                      <td className="px-3 py-2.5 text-slate-500">{c.account_name || 'Cash'}</td>
                                      <td className="px-3 py-2.5 text-slate-600">{c.note || '—'}</td>
                                      <td className="px-3 py-2.5 text-right font-bold text-emerald-600 whitespace-nowrap">+{m(c.amount)}</td>
                                      <td className="px-4 py-2.5 text-right print:hidden space-x-1 whitespace-nowrap">
                                        <button
                                          type="button"
                                          onClick={() => handleMoveCapitalToLiability(c)}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100"
                                          title="Reclassify to Member Deposit (Liability) with ৳0 cash change"
                                        >
                                          <ArrowRightLeft className="w-3 h-3" /> Liability
                                        </button>
                                        <button type="button" onClick={() => setEditingCap({ ...c })} className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50" title="Edit">
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDeleteCapTarget(c);
                                            setDeleteCapConfirm('');
                                          }}
                                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                          title="Delete"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                  {subPaged.length === 0 && (
                                    <tr>
                                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">No matching entries.</td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {subFiltered.length > 0 && (
                              <div className="px-4 py-2.5 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                <div className="flex items-center gap-2">
                                  <span>Rows</span>
                                  <select
                                    value={expandedPerPage}
                                    onChange={(e) => {
                                      setExpandedPerPage(Number(e.target.value));
                                      setExpandedPage(1);
                                    }}
                                    className="px-2 py-0.5 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs"
                                  >
                                    <option value={10}>10</option>
                                    <option value={25}>25</option>
                                    <option value={50}>50</option>
                                  </select>
                                  <span>
                                    {(safeSubPage - 1) * expandedPerPage + 1}–{Math.min(safeSubPage * expandedPerPage, subFiltered.length)} of {subFiltered.length}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button type="button" disabled={safeSubPage <= 1} onClick={() => setExpandedPage(Math.max(1, safeSubPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                                  <span className="px-1.5 font-semibold text-slate-700">{safeSubPage} / {subTotalPages}</span>
                                  <button type="button" disabled={safeSubPage >= subTotalPages} onClick={() => setExpandedPage(Math.min(subTotalPages, safeSubPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {groupedCapital.length === 0 && (
                  <div className="px-5 py-10 text-center text-xs text-slate-400">No capital entries found.</div>
                )}
              </div>
            ) : (
              /* ALL ENTRIES CHRONOLOGICAL VIEW (10-Row Paginated) */
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-3 py-3">Source / From</th>
                        <th className="px-3 py-3">Account</th>
                        <th className="px-3 py-3">Note</th>
                        <th className="px-3 py-3 text-right">Amount</th>
                        <th className="px-5 py-3 text-right print:hidden">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {filteredCapAll
                        .slice((safeCapAllPage - 1) * capAllPerPage, safeCapAllPage * capAllPerPage)
                        .map((c) => (
                          <tr key={c.id} className="hover:bg-[#f8f9fc]">
                            <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">{c.date}</td>
                            <td className="px-3 py-3 font-semibold text-slate-800">{c.source}</td>
                            <td className="px-3 py-3 text-xs text-slate-500">{c.account_name || 'Cash'}</td>
                            <td className="px-3 py-3 text-xs text-slate-500">{c.note || '—'}</td>
                            <td className="px-3 py-3 text-right font-bold text-emerald-600 whitespace-nowrap">+{m(c.amount)}</td>
                            <td className="px-5 py-3 text-right print:hidden space-x-1 whitespace-nowrap">
                              <button type="button" onClick={() => handleMoveCapitalToLiability(c)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100">
                                <ArrowRightLeft className="w-3 h-3" /> Liability
                              </button>
                              <button type="button" onClick={() => setEditingCap({ ...c })} className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50" title="Edit">
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteCapTarget(c);
                                  setDeleteCapConfirm('');
                                }}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      {filteredCapAll.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">No capital entries match.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span>Rows</span>
                    <select value={capAllPerPage} onChange={(e) => { setCapAllPerPage(Number(e.target.value)); setCapAllPage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                    <span>
                      Showing {filteredCapAll.length === 0 ? 0 : (safeCapAllPage - 1) * capAllPerPage + 1}–{Math.min(safeCapAllPage * capAllPerPage, filteredCapAll.length)} of {filteredCapAll.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" disabled={safeCapAllPage <= 1} onClick={() => setCapAllPage(Math.max(1, safeCapAllPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                    <span className="px-2 font-semibold text-slate-700">{safeCapAllPage} / {capAllTotalPages}</span>
                    <button type="button" disabled={safeCapAllPage >= capAllTotalPages} onClick={() => setCapAllPage(Math.min(capAllTotalPages, safeCapAllPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 2. SUPPLIER PRODUCT PAYMENTS & REMAINING DUE (10-Row Paginated) */}
          {bs?.supplier_summary && (() => {
            const ss = bs.supplier_summary;
            const dueCount = ss.suppliers.filter((s) => s.remaining_due > 0.005).length;
            const pagedSups = filteredSups.slice((safeSupPage - 1) * supPerPage, safeSupPage * supPerPage);

            return (
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                <div className="p-5 border-b border-[#f1f3f9] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Truck className="w-4 h-4 text-indigo-500" />
                        Supplier Product Payments &amp; Remaining Due
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Click any supplier row to inspect purchase memos &amp; payment history inline
                      </p>
                    </div>
                    <div className="flex items-center gap-2 print:hidden">
                      <button
                        type="button"
                        onClick={exportSuppliersCsv}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
                      >
                        <Download className="w-3.5 h-3.5 text-indigo-500" /> CSV
                      </button>
                      <Link
                        to="/customers?tab=suppliers"
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
                      >
                        Pay Supplier Due <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                    <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5">
                      <div className="text-slate-400">Total Purchased</div>
                      <div className="text-base font-extrabold text-slate-900 mt-0.5">{m(ss.total_purchased)}</div>
                    </div>
                    <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-3.5">
                      <div className="text-emerald-700 font-medium">Paid to Suppliers ({ss.paid_pct}%)</div>
                      <div className="text-base font-extrabold text-emerald-700 mt-0.5">{m(ss.total_paid)}</div>
                    </div>
                    <div className="rounded-xl bg-rose-50/60 border border-rose-200 p-3.5">
                      <div className="text-rose-700 font-medium">Remaining Due ({dueCount})</div>
                      <div className="text-base font-extrabold text-rose-600 mt-0.5">{m(ss.remaining_due)}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                      {(
                        [
                          { key: 'all', label: `All (${ss.suppliers.length})` },
                          { key: 'due', label: `Due (${dueCount})` },
                          { key: 'paid', label: `Paid (${ss.suppliers.length - dueCount})` },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.key}
                          type="button"
                          onClick={() => {
                            setSupFilter(btn.key);
                            setSupPage(1);
                          }}
                          className={`px-3 py-1 rounded-lg font-semibold transition ${
                            supFilter === btn.key ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search supplier..."
                        value={supSearch}
                        onChange={(e) => {
                          setSupSearch(e.target.value);
                          setSupPage(1);
                        }}
                        className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-52 focus:outline-none focus:bg-white focus:border-indigo-400"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-5 py-3">Supplier</th>
                        <th className="px-3 py-3 text-center">Memos</th>
                        <th className="px-3 py-3 text-right">Purchased</th>
                        <th className="px-3 py-3 text-right">Paid</th>
                        <th className="px-3 py-3 text-right">Remaining Due</th>
                        <th className="px-4 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {pagedSups.map((s) => {
                        const isSupOpen = expandedSupId === s.id;
                        const cache = supLedgerCache[s.id];

                        // Build unified chronological statement (identical math to backend supplier current_due)
                        let statementRows: SupLedgerEntry[] = [];
                        let standalonePayCount = 0;
                        if (isSupOpen && cache && !cache.loading && !cache.error) {
                          const raw: Omit<SupLedgerEntry, 'runningBalance'>[] = [];
                          const openDue = Number(s.opening_due || 0);
                          if (Math.abs(openDue) > 0.005) {
                            raw.push({
                              key: `open-${s.id}`,
                              date: '—',
                              sortTs: '0000-00-00 00:00:00',
                              kind: 'opening',
                              ref: 'Opening Due',
                              detail: 'Brought forward balance',
                              billed: openDue > 0 ? openDue : 0,
                              paid: openDue < 0 ? Math.abs(openDue) : 0,
                            });
                          }
                          for (const memo of cache.memos) {
                            const billed = Number(memo.total_amount || 0);
                            const day1Paid = Number(memo.paid_amount || 0);
                            raw.push({
                              key: `memo-${memo.id}`,
                              date: memo.date || '',
                              sortTs: `${memo.date || ''} 00:00:${String(memo.id).padStart(6, '0')}`,
                              kind: 'memo',
                              ref: memo.memo_no || `PUR-${memo.id}`,
                              detail:
                                day1Paid > 0
                                  ? `Purchase bill · Paid ${m(day1Paid)} on memo`
                                  : 'Purchase bill (credit)',
                              billed,
                              paid: day1Paid,
                              status: memo.payment_status,
                            });
                          }
                          for (const pay of cache.payments) {
                            if (pay.payment_type === 'cash_paid') continue;
                            standalonePayCount++;
                            const isRet = pay.memo_type === 'return';
                            const dStr = String(pay.paid_at || '').slice(0, 10);
                            raw.push({
                              key: `pay-${pay.id}`,
                              date: dStr,
                              sortTs: `${pay.paid_at || dStr} 99:${String(pay.id).padStart(6, '0')}`,
                              kind: isRet ? 'return' : 'payment',
                              ref: isRet
                                ? `Return ${pay.memo_no || ''}`.trim()
                                : pay.account_name || 'Cash',
                              detail:
                                [pay.memo_no && !isRet ? `For ${pay.memo_no}` : '', pay.note || '']
                                  .filter(Boolean)
                                  .join(' · ') || (isRet ? 'Purchase return due adjustment' : 'Supplier due payment'),
                              billed: 0,
                              paid: Number(pay.amount || 0),
                            });
                          }
                          raw.sort((a, b) => a.sortTs.localeCompare(b.sortTs));
                          let running = 0;
                          const withBal = raw.map((r) => {
                            running = Math.round((running + r.billed - r.paid) * 100) / 100;
                            return { ...r, runningBalance: running };
                          });
                          statementRows = withBal.reverse();
                        }

                        const filteredLedger = statementRows.filter((r) => {
                          if (supLedgerFilter === 'memos') return r.kind === 'memo';
                          if (supLedgerFilter === 'payments') return r.kind === 'payment' || r.kind === 'return';
                          return true;
                        });
                        const supLedPerPage = 10;
                        const supLedTotalPages = Math.max(1, Math.ceil(filteredLedger.length / supLedPerPage));
                        const safeSupLedPage = Math.min(supLedgerPage, supLedTotalPages);
                        const pagedLedger = filteredLedger.slice(
                          (safeSupLedPage - 1) * supLedPerPage,
                          safeSupLedPage * supLedPerPage
                        );

                        return (
                          <Fragment key={s.id}>
                            <tr
                              onClick={() => toggleSupplierQuickView(s.id)}
                              className={`cursor-pointer transition-colors ${isSupOpen ? 'bg-[#fafbff]' : 'hover:bg-[#f8f9fc]'}`}
                            >
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${
                                      isSupOpen ? 'bg-indigo-500 text-white' : 'bg-[#f4f5fb] text-slate-400'
                                    }`}
                                  >
                                    {isSupOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-800">{s.name}</div>
                                    {s.shop && s.shop !== s.name && <div className="text-[11px] text-slate-400">{s.shop}</div>}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-center text-xs text-slate-500">{s.memo_count}</td>
                              <td className="px-3 py-3 text-right font-medium text-slate-700">{m(s.total_purchased)}</td>
                              <td className="px-3 py-3 text-right font-semibold text-emerald-600">{m(s.total_paid)}</td>
                              <td className={`px-3 py-3 text-right font-bold ${s.remaining_due > 0.005 ? 'text-rose-600' : s.remaining_due < -0.005 ? 'text-indigo-600' : 'text-emerald-600'}`}>
                                {s.remaining_due < -0.005 ? `Adv ${m(Math.abs(s.remaining_due))}` : m(s.remaining_due)}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <div className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-lg text-[10.5px] font-semibold ${
                                      s.remaining_due <= 0.005
                                        ? 'bg-emerald-50 text-emerald-600'
                                        : s.total_paid > 0
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-rose-50 text-rose-600'
                                    }`}
                                  >
                                    {s.remaining_due < -0.005 ? 'Advance' : s.remaining_due <= 0.005 ? 'Paid' : s.total_paid > 0 ? 'Partial' : 'Unpaid'}
                                  </span>
                                  {s.id > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setShareTarget({
                                          type: 'supplier',
                                          key: s.id,
                                          label: s.name,
                                          sublabel: `${s.memo_count} memos · Paid ${m(s.total_paid)}`,
                                          phone: s.phone,
                                        });
                                      }}
                                      title="Share Supplier Product & Payment Statement"
                                      className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white transition print:hidden"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {isSupOpen && (
                              <tr className="bg-[#fbfcff]">
                                <td colSpan={6} className="px-5 py-4 border-t border-[#eef0f6]">
                                  <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-bold text-slate-700">
                                          Transaction History · {s.name}
                                        </span>
                                        {cache && !cache.loading && !cache.error && (
                                          <div className="inline-flex rounded-lg bg-[#f1f3f9] p-0.5 text-[11px]">
                                            {(
                                              [
                                                { k: 'all', label: `All (${statementRows.length})` },
                                                { k: 'memos', label: `Memos (${cache.memos.length})` },
                                                { k: 'payments', label: `Payments (${standalonePayCount})` },
                                              ] as const
                                            ).map((b) => (
                                              <button
                                                key={b.k}
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSupLedgerFilter(b.k);
                                                  setSupLedgerPage(1);
                                                }}
                                                className={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                                                  supLedgerFilter === b.k
                                                    ? 'bg-white text-indigo-600 shadow-xs'
                                                    : 'text-slate-500 hover:text-slate-900'
                                                }`}
                                              >
                                                {b.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2 print:hidden">
                                        {s.phone && (
                                          <span className="text-[11px] text-slate-400 hidden sm:inline">
                                            {s.phone}
                                          </span>
                                        )}
                                        <Link
                                          to={`/customers?tab=suppliers&open=${s.id}`}
                                          onClick={(e) => e.stopPropagation()}
                                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-[11px] font-semibold shadow-xs transition"
                                        >
                                          Pay / Open in Khata <ArrowRight className="w-3 h-3" />
                                        </Link>
                                      </div>
                                    </div>

                                    {!cache || cache.loading ? (
                                      <div className="py-6 text-center text-xs text-slate-400">
                                        Loading supplier transactions...
                                      </div>
                                    ) : cache.error ? (
                                      <div className="py-4 px-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                                        {cache.error}
                                      </div>
                                    ) : (
                                      <div className="rounded-xl border border-[#eef0f6] bg-white overflow-hidden">
                                        <div className="overflow-x-auto">
                                          <table className="w-full text-xs text-left">
                                            <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10px] font-semibold text-slate-400 uppercase">
                                              <tr>
                                                <th className="px-3.5 py-2.5">Date</th>
                                                <th className="px-3 py-2.5">Type</th>
                                                <th className="px-3 py-2.5">Memo / Account</th>
                                                <th className="px-3 py-2.5">Details</th>
                                                <th className="px-3 py-2.5 text-right">Billed (+)</th>
                                                <th className="px-3 py-2.5 text-right">Paid (−)</th>
                                                <th className="px-3.5 py-2.5 text-right">Balance</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                                              {pagedLedger.map((r) => (
                                                <tr key={r.key} className="hover:bg-[#fafbff]">
                                                  <td className="px-3.5 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">{r.date}</td>
                                                  <td className="px-3 py-2 whitespace-nowrap">
                                                    <span
                                                      className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                                        r.kind === 'memo'
                                                          ? 'bg-indigo-50 text-indigo-600'
                                                          : r.kind === 'payment'
                                                          ? 'bg-emerald-50 text-emerald-700'
                                                          : r.kind === 'return'
                                                          ? 'bg-amber-50 text-amber-700'
                                                          : 'bg-slate-100 text-slate-600'
                                                      }`}
                                                    >
                                                      {r.kind === 'memo'
                                                        ? 'Purchase'
                                                        : r.kind === 'payment'
                                                        ? 'Payment'
                                                        : r.kind === 'return'
                                                        ? 'Return'
                                                        : 'Opening'}
                                                    </span>
                                                  </td>
                                                  <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                                                    {r.ref}
                                                    {r.status && (
                                                      <span
                                                        className={`ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold capitalize ${
                                                          r.status === 'paid'
                                                            ? 'bg-emerald-50 text-emerald-600'
                                                            : r.status === 'partial'
                                                            ? 'bg-amber-50 text-amber-700'
                                                            : 'bg-rose-50 text-rose-600'
                                                        }`}
                                                      >
                                                        {r.status}
                                                      </span>
                                                    )}
                                                  </td>
                                                  <td className="px-3 py-2 text-slate-500 max-w-[260px] truncate" title={r.detail}>
                                                    {r.detail}
                                                  </td>
                                                  <td className="px-3 py-2 text-right font-medium text-slate-700 whitespace-nowrap">
                                                    {r.billed > 0 ? m(r.billed) : '—'}
                                                  </td>
                                                  <td className="px-3 py-2 text-right font-semibold text-emerald-600 whitespace-nowrap">
                                                    {r.paid > 0 ? m(r.paid) : '—'}
                                                  </td>
                                                  <td
                                                    className={`px-3.5 py-2 text-right font-bold whitespace-nowrap ${
                                                      r.runningBalance > 0.005
                                                        ? 'text-rose-600'
                                                        : r.runningBalance < -0.005
                                                        ? 'text-indigo-600'
                                                        : 'text-emerald-600'
                                                    }`}
                                                  >
                                                    {r.runningBalance < -0.005
                                                      ? `Adv ${m(Math.abs(r.runningBalance))}`
                                                      : m(r.runningBalance)}
                                                  </td>
                                                </tr>
                                              ))}
                                              {pagedLedger.length === 0 && (
                                                <tr>
                                                  <td colSpan={7} className="px-4 py-5 text-center text-slate-400">
                                                    No transactions found for this filter.
                                                  </td>
                                                </tr>
                                              )}
                                            </tbody>
                                          </table>
                                        </div>

                                        {filteredLedger.length > supLedPerPage && (
                                          <div className="px-3.5 py-2 border-t border-[#f1f3f9] bg-[#f8f9fc] flex items-center justify-between text-[11px] text-slate-500">
                                            <span>
                                              Showing {(safeSupLedPage - 1) * supLedPerPage + 1}–{Math.min(safeSupLedPage * supLedPerPage, filteredLedger.length)} of {filteredLedger.length}
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                disabled={safeSupLedPage <= 1}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSupLedgerPage(Math.max(1, safeSupLedPage - 1));
                                                }}
                                                className="px-2 py-0.5 rounded-md border border-[#e2e6f0] bg-white disabled:opacity-40 font-semibold"
                                              >
                                                Prev
                                              </button>
                                              <span className="font-semibold text-slate-700">
                                                {safeSupLedPage} / {supLedTotalPages}
                                              </span>
                                              <button
                                                type="button"
                                                disabled={safeSupLedPage >= supLedTotalPages}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSupLedgerPage(Math.min(supLedTotalPages, safeSupLedPage + 1));
                                                }}
                                                className="px-2 py-0.5 rounded-md border border-[#e2e6f0] bg-white disabled:opacity-40 font-semibold"
                                              >
                                                Next
                                              </button>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                      {pagedSups.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-400">No matching suppliers.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* 10-Row Pagination Footer for Suppliers */}
                <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span>Rows</span>
                    <select value={supPerPage} onChange={(e) => { setSupPerPage(Number(e.target.value)); setSupPage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                    <span>
                      Showing {filteredSups.length === 0 ? 0 : (safeSupPage - 1) * supPerPage + 1}–{Math.min(safeSupPage * supPerPage, filteredSups.length)} of {filteredSups.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" disabled={safeSupPage <= 1} onClick={() => setSupPage(Math.max(1, safeSupPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                    <span className="px-2 font-semibold text-slate-700">{safeSupPage} / {supTotalPages}</span>
                    <button type="button" disabled={safeSupPage >= supTotalPages} onClick={() => setSupPage(Math.min(supTotalPages, safeSupPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* ================================================================= */
        /* TAB 3: MEMBER DEPOSITS & LOANS (Clean SalesPilot + Paginated)     */
        /* ================================================================= */
        (() => {
          const filteredHolders = fundsData.holders.filter((h) => {
            if (fundFilter === 'active' && h.status !== 'active') return false;
            if (fundFilter === 'settled' && h.status !== 'settled') return false;
            if (fundSearch.trim()) {
              const q = fundSearch.toLowerCase();
              return h.name.toLowerCase().includes(q) || h.phone.toLowerCase().includes(q) || h.note.toLowerCase().includes(q);
            }
            return true;
          });
          const selectedHolder = fundsData.holders.find((h) => h.id === selectedHolderId) || null;
          const pagedFundTx = txWithRunning.slice((safeFundTxPage - 1) * fundTxPerPage, safeFundTxPage * fundTxPerPage);

          return (
            <div className="space-y-5">
              {/* 3 Clean KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
                <div className="bg-white rounded-2xl border border-amber-200 shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5">
                  <div className="text-xs font-medium text-amber-700">Remaining Payable (Liability)</div>
                  <div className="text-2xl font-extrabold text-amber-700 mt-1">{m(fundsData.summary.total_liability)}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{fundsData.summary.active_count} active · Included in Cash &amp; Liabilities</div>
                </div>
                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5">
                  <div className="text-xs font-medium text-slate-400">Total Received (Cash In)</div>
                  <div className="text-2xl font-extrabold text-emerald-600 mt-1">{m(fundsData.summary.total_in)}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">All member deposits &amp; temporary funds</div>
                </div>
                <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5">
                  <div className="text-xs font-medium text-slate-400">Total Paid Back (Cash Out)</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{m(fundsData.summary.total_out)}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Zero impact on Profit &amp; Loss</div>
                </div>
              </div>

              {/* 1-Step Receive / Pay Back Form */}
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setFundTxForm((p) => ({ ...p, direction: 'in' }))}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        fundTxForm.direction === 'in' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      + Receive Fund (Liability)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFundTxForm((p) => ({ ...p, direction: 'out' }))}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                        fundTxForm.direction === 'out' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ✓ Pay Back / Return
                    </button>
                  </div>
                  {matchedFormHolder && (
                    <div className="text-xs text-slate-600 tabular-nums">
                      Current Liability for <b>{matchedFormHolder.name}</b>:{' '}
                      <span className="font-bold text-amber-600">{m(matchedFormHolder.remaining_liability)}</span>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSaveFundTx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-6 lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Person Name *</label>
                    <input
                      type="text"
                      list="fund-holders-datalist"
                      required
                      placeholder="Type person name..."
                      value={fundTxForm.holder_name}
                      onChange={(e) => setFundTxForm({ ...fundTxForm, holder_name: e.target.value })}
                      className={inputCls}
                    />
                    <datalist id="fund-holders-datalist">
                      {fundsData.holders.map((h) => <option key={h.id} value={h.name} />)}
                    </datalist>
                  </div>
                  <div className="sm:col-span-6 lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Detail / Note</label>
                    <input type="text" placeholder="Phone or details..." value={fundTxForm.note} onChange={(e) => setFundTxForm({ ...fundTxForm, note: e.target.value })} className={inputCls} />
                  </div>
                  <div className="sm:col-span-4 lg:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-500">Amount (৳) *</label>
                      {fundTxForm.direction === 'out' && matchedFormHolder && matchedFormHolder.remaining_liability > 0 && (
                        <button type="button" onClick={() => setFundTxForm((p) => ({ ...p, amount: String(matchedFormHolder.remaining_liability) }))} className="text-[10px] font-bold text-rose-600 hover:underline">
                          Pay Full
                        </button>
                      )}
                    </div>
                    <input type="number" step="0.01" min="0.01" required placeholder="0.00" value={fundTxForm.amount} onChange={(e) => setFundTxForm({ ...fundTxForm, amount: e.target.value })} className={inputCls} />
                  </div>
                  <div className="sm:col-span-4 lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                    <select value={fundTxForm.account_id} onChange={(e) => setFundTxForm({ ...fundTxForm, account_id: e.target.value })} className={inputCls}>
                      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </div>
                  <div className="sm:col-span-4 lg:col-span-3 flex gap-2 items-end">
                    <div className="flex-1 min-w-[132px]">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                      <input type="date" required value={fundTxForm.date} onChange={(e) => setFundTxForm({ ...fundTxForm, date: e.target.value })} className={`${inputCls} text-xs px-2`} />
                    </div>
                    <button
                      type="submit"
                      disabled={savingFund}
                      className={`px-4 py-2 rounded-xl text-white text-xs font-bold whitespace-nowrap transition shrink-0 ${
                        fundTxForm.direction === 'in' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                      } disabled:opacity-50`}
                    >
                      {savingFund ? '...' : fundTxForm.direction === 'in' ? 'Save' : 'Pay'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Person Balances Table */}
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">Person Balances</span>
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-xs">
                      {(
                        [
                          { key: 'all', label: `All (${fundsData.holders.length})` },
                          { key: 'active', label: `Payable (${fundsData.summary.active_count})` },
                          { key: 'settled', label: `Paid (${fundsData.holders.length - fundsData.summary.active_count})` },
                        ] as const
                      ).map((b) => (
                        <button key={b.key} type="button" onClick={() => setFundFilter(b.key)} className={`px-2.5 py-1 rounded-lg font-semibold ${fundFilter === b.key ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'}`}>
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input type="text" placeholder="Search person..." value={fundSearch} onChange={(e) => setFundSearch(e.target.value)} className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-44" />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-5 py-3">Person</th>
                        <th className="px-3 py-3 text-right">Received</th>
                        <th className="px-3 py-3 text-right">Paid Back</th>
                        <th className="px-3 py-3 text-right">Remaining Liability</th>
                        <th className="px-3 py-3 text-center">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {filteredHolders.map((h) => {
                        const isSelected = selectedHolderId === h.id;
                        return (
                          <tr key={h.id} onClick={() => { setSelectedHolderId(isSelected ? null : h.id); setFundTxPage(1); }} className={`cursor-pointer ${isSelected ? 'bg-indigo-50/40' : 'hover:bg-[#f8f9fc]'}`}>
                            <td className="px-5 py-3">
                              <div className="font-semibold text-slate-800">{h.name}</div>
                              {(h.note || h.phone) && <div className="text-[11px] text-slate-400">{[h.phone, h.note].filter(Boolean).join(' · ')}</div>}
                            </td>
                            <td className="px-3 py-3 text-right font-medium text-emerald-600">{m(h.total_in)}</td>
                            <td className="px-3 py-3 text-right text-slate-500">{m(h.total_out)}</td>
                            <td className={`px-3 py-3 text-right font-bold ${h.remaining_liability > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{m(h.remaining_liability)}</td>
                            <td className="px-3 py-3 text-center">
                              <span className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold ${h.status === 'active' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-600'}`}>
                                {h.status === 'active' ? 'Payable' : 'Paid OK'}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap space-x-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() =>
                                  setShareTarget({
                                    type: 'fund_holder',
                                    key: h.id,
                                    label: h.name,
                                    sublabel: `Received ${m(h.total_in)} · Balance ${m(h.remaining_liability)}`,
                                    phone: h.phone,
                                  })
                                }
                                title="Share Statement"
                                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white transition"
                              >
                                <Share2 className="w-3 h-3" /> Share
                              </button>
                              <button type="button" onClick={() => { setFundTxForm((p) => ({ ...p, direction: 'in', holder_name: h.name, amount: '' })); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
                                <Plus className="w-3 h-3" /> Add
                              </button>
                              {h.remaining_liability > 0 && (
                                <button type="button" onClick={() => { setFundTxForm((p) => ({ ...p, direction: 'out', holder_name: h.name, amount: String(h.remaining_liability) })); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700">
                                  <RotateCcw className="w-3 h-3" /> Pay Back
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredHolders.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-400">No entries yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Paginated Transaction Records */}
              <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {selectedHolder ? `Transactions: ${selectedHolder.name} (${txWithRunning.length})` : `Transaction Records (${txWithRunning.length})`}
                    </span>
                    {selectedHolder && (
                      <button type="button" onClick={() => { setSelectedHolderId(null); setFundTxPage(1); }} className="text-xs font-semibold text-indigo-600 hover:underline">
                        Show All
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">Click any person row above to filter</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Ref</th>
                        <th className="px-3 py-2.5">Person</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Note</th>
                        <th className="px-3 py-2.5">Account</th>
                        <th className="px-3 py-2.5 text-right">Received</th>
                        <th className="px-3 py-2.5 text-right">Paid Back</th>
                        <th className="px-3 py-2.5 text-right">Balance</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                      {pagedFundTx.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{tx.date}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-400">{tx.direction === 'in' ? `FND-${tx.id}` : `FRT-${tx.id}`}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-800">{tx.holder_name}</td>
                          <td className="px-3 py-2.5">
                            <span className={`px-2 py-0.5 rounded-lg font-semibold ${tx.direction === 'in' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                              {tx.direction === 'in' ? 'Received' : 'Paid Back'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-500">{tx.note || '—'}</td>
                          <td className="px-3 py-2.5 text-slate-500">{tx.account_name}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-emerald-600">{tx.direction === 'in' ? `+${m(tx.amount)}` : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-rose-600">{tx.direction === 'out' ? `−${m(tx.amount)}` : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-bold text-slate-900">{m(tx.running_liability)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm('Delete this transaction and recalculate Cash & Liability?')) return;
                                try {
                                  await api(`/api/expenses/funds/tx/${tx.id}`, { method: 'DELETE' });
                                  setNotice({ type: 'ok', text: 'Transaction deleted and balances updated.' });
                                  await loadAll();
                                } catch (err) {
                                  setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Could not delete entry' });
                                }
                              }}
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-50"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {pagedFundTx.length === 0 && (
                        <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No transaction records yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {txWithRunning.length > 0 && (
                  <div className="px-5 py-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>Rows</span>
                      <select value={fundTxPerPage} onChange={(e) => { setFundTxPerPage(Number(e.target.value)); setFundTxPage(1); }} className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs">
                        <option value={10}>10</option>
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                      </select>
                      <span>
                        {(safeFundTxPage - 1) * fundTxPerPage + 1}–{Math.min(safeFundTxPage * fundTxPerPage, txWithRunning.length)} of {txWithRunning.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" disabled={safeFundTxPage <= 1} onClick={() => setFundTxPage(Math.max(1, safeFundTxPage - 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Prev</button>
                      <span className="px-2 font-semibold text-slate-700">{safeFundTxPage} / {fundTxTotalPages}</span>
                      <button type="button" disabled={safeFundTxPage >= fundTxTotalPages} onClick={() => setFundTxPage(Math.min(fundTxTotalPages, safeFundTxPage + 1))} className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold">Next</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()
      )}

      {/* Edit Capital Modal */}
      {editingCap && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => !editSavingCap && setEditingCap(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (editSavingCap) return;
              setEditSavingCap(true);
              try {
                await api(`/api/expenses/capital/${editingCap.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    date: editingCap.date,
                    source: editingCap.source,
                    amount: Number(editingCap.amount),
                    account_id: Number(editingCap.account_id || 1),
                    note: editingCap.note || '',
                  }),
                });
                setEditingCap(null);
                setNotice({ type: 'ok', text: 'Capital entry updated and balances synced.' });
                await loadAll();
              } catch (err) {
                alert(err instanceof Error ? err.message : 'Failed to update capital entry');
              } finally {
                setEditSavingCap(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900 text-sm">Edit Capital Entry #{editingCap.id}</h3>
              <button type="button" disabled={editSavingCap} onClick={() => setEditingCap(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
              <input type="date" required value={editingCap.date} onChange={(e) => setEditingCap({ ...editingCap, date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Source / From *</label>
              <input type="text" required value={editingCap.source} onChange={(e) => setEditingCap({ ...editingCap, source: e.target.value })} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳)</label>
                <input type="number" step="0.01" min="0.01" required value={editingCap.amount} onChange={(e) => setEditingCap({ ...editingCap, amount: Number(e.target.value) })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                <select value={editingCap.account_id || 1} onChange={(e) => setEditingCap({ ...editingCap, account_id: Number(e.target.value) })} className={inputCls}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
              <input type="text" value={editingCap.note || ''} onChange={(e) => setEditingCap({ ...editingCap, note: e.target.value })} className={inputCls} />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
              <button type="button" disabled={editSavingCap} onClick={() => setEditingCap(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={editSavingCap} className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold">
                {editSavingCap ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete Capital Entry Modal (past-date CONFIRM guard) */}
      {deleteCapTarget && (() => {
        const isPastDate = deleteCapTarget.date < new Date().toISOString().slice(0, 10);
        const canConfirm = !isPastDate || deleteCapConfirm.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/45 z-[60] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Delete Capital Entry?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {deleteCapTarget.source} · <b>৳{Number(deleteCapTarget.amount).toLocaleString()}</b> ({deleteCapTarget.date})
                  </p>
                </div>
                <button type="button" disabled={deleteCapBusy} onClick={() => setDeleteCapTarget(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                Deleting this capital entry will automatically subtract <b>৳{Number(deleteCapTarget.amount).toLocaleString()}</b> from Total Capital and Cash Book balance.
              </div>
              {isPastDate && (
                <div>
                  <label className="block text-[11px] font-semibold text-rose-600 mb-1">
                    Past-date entry — type <b>CONFIRM</b> to unlock
                  </label>
                  <input type="text" placeholder="Type CONFIRM" value={deleteCapConfirm} onChange={(e) => setDeleteCapConfirm(e.target.value)} className={inputCls} />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={deleteCapBusy} onClick={() => setDeleteCapTarget(null)} className="px-4 py-2 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  Keep Entry
                </button>
                <button
                  type="button"
                  disabled={!canConfirm || deleteCapBusy}
                  onClick={handleConfirmDeleteCapital}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold"
                >
                  {deleteCapBusy ? 'Deleting...' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      <UniversalShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
