import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit2,
  Link2,
  Zap,
  CheckCircle2,
  Search,
  Users,
  Wallet,
  AlertCircle,
  X,
  Wrench,
  Download,
  Trash2,
  XCircle,
  ArrowDownLeft,
  Printer,
  WifiOff,
  Phone,
  MapPin,
  Eye,
  TrendingUp,
  ShoppingBag,
  Receipt,
  Sparkles,
  Share2,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  ShieldOff,
  MessageCircle,
} from 'lucide-react';
import { api, isNetworkError } from '../api';
import { useAuth } from '../AuthContext';
import TechniciansPanel from '../components/TechniciansPanel';
import UniversalShareModal, { type ShareTarget } from '../components/UniversalShareModal';

interface Party {
  id: number;
  name: string;
  shop: string;
  phone: string;
  address: string;
  route?: string;
  point?: string;
  opening_due?: number;
  current_due: number;
  memos_count?: number;
  payments_count?: number;
  total_billed?: number;
  last_tx_date?: string;
}

interface PaymentAllocTag {
  id: number;
  memo_id: number;
  memo_no: string;
  amount: number;
}

interface PartyPaymentRow {
  id: number;
  paid_at: string;
  payment_type: string;
  memo_type?: string | null;
  memo_no: string | null;
  account_name: string | null;
  amount: number;
  note: string;
  allocations?: PaymentAllocTag[];
  allocated_total?: number;
  unallocated_amount?: number;
}

interface PartyMemoRow {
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
  total_profit?: number;
  payment_status?: 'paid' | 'partial' | 'unpaid';
}

interface PartyLedgerSummary {
  opening_due: number;
  total_billed: number;
  memo_paid: number;
  due_paid: number;
  total_paid: number;
  returns_total: number;
  returns_count: number;
  current_due: number;
  advance_amount: number;
  memo_count: number;
  unpaid_memo_count: number;
  payment_count: number;
  total_profit: number | null;
  profit_margin_pct: number | null;
  total_commissions?: number;
  commissions_count?: number;
}

interface SupplierCommissionRow {
  id: number;
  supplier_id: number;
  date: string;
  target_month: string;
  earned_date: string;
  title: string;
  memo_nos_summary: string;
  amount: number;
  settlement_mode: 'due_adjust' | 'cash_received';
  account_id: number | null;
  account_name: string;
  party_payment_id: number | null;
  note: string;
}

interface CustomerShareStatus {
  is_active: boolean;
  portal_configured: boolean;
  url: string;
  last_synced_at: string | null;
  last_sync_status: string;
  last_sync_error: string;
  sync_ok?: boolean;
  sync_error?: string;
}

interface UnifiedTxRow {
  key: string;
  date: string;
  sortTs: string;
  kind: 'opening' | 'memo' | 'payment' | 'return' | 'commission';
  ref: string;
  detail: string;
  billed: number;
  paid: number;
  profit?: number;
  status?: string;
  runningBalance: number;
  rawPay?: PartyPaymentRow;
}

const statusBadgeCls = (status?: string) =>
  status === 'paid'
    ? 'bg-emerald-50 text-emerald-600'
    : status === 'partial'
    ? 'bg-amber-50 text-amber-600'
    : 'bg-rose-50 text-rose-600';

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const CANCEL_PAY_REASONS = ['Wrong amount entered', 'Wrong customer/supplier', 'Duplicate payment', 'Payment bounced / cancelled', 'Other'];
const makePayReqId = () => `pay-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export default function CustomersPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const isAdmin = can('edit_delete_records');
  const canEditParty = can('tab_khata_customers') || can('tab_khata_suppliers');
  const canSeeCustomers = can('tab_khata_customers');
  const canSeeSuppliers = can('tab_khata_suppliers');
  const canSeeTechnicians = can('tab_khata_technicians');
  const canShareLinks = can('share_links');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const firstKhataTab: 'customers' | 'suppliers' | 'referrers' = canSeeCustomers
    ? 'customers'
    : canSeeSuppliers
    ? 'suppliers'
    : 'referrers';
  const [tab, setTab] = useState<'customers' | 'suppliers' | 'referrers'>(
    initialTab === 'suppliers' && canSeeSuppliers
      ? 'suppliers'
      : initialTab === 'referrers' && canSeeTechnicians
      ? 'referrers'
      : firstKhataTab
  );
  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'customers' && canSeeCustomers) setTab('customers');
    else if (qTab === 'referrers' && canSeeTechnicians) setTab('referrers');
    else if (qTab === 'suppliers' && canSeeSuppliers) setTab('suppliers');
  }, [searchParams, canSeeCustomers, canSeeSuppliers, canSeeTechnicians]);

  const [items, setItems] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [pageMsg, setPageMsg] = useState('');

  // Rich Search, Filter, Sort & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'advance' | 'settled'>('all');
  const [routeFilter, setRouteFilter] = useState('');
  const [sortBy, setSortBy] = useState<'due_desc' | 'name' | 'recent' | 'billed_desc' | 'advance_desc'>('due_desc');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const [showAdd, setShowAdd] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);

  // Khata & Payment Allocation Modal state
  const [ledgerParty, setLedgerParty] = useState<Party | null>(null);
  const [ledgerSummary, setLedgerSummary] = useState<PartyLedgerSummary | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [showPayDrawer, setShowPayDrawer] = useState(false);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [shareModalTarget, setShareModalTarget] = useState<ShareTarget | null>(null);
  const [shareStatus, setShareStatus] = useState<CustomerShareStatus | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<'all' | 'memos' | 'history'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPerPage, setLedgerPerPage] = useState(10);
  const [memoStatusFilter, setMemoStatusFilter] = useState<'all' | 'open' | 'paid'>('all');
  const [payments, setPayments] = useState<PartyPaymentRow[]>([]);
  const [memos, setMemos] = useState<PartyMemoRow[]>([]);
  const [commissions, setCommissions] = useState<SupplierCommissionRow[]>([]);
  const [showCommDrawer, setShowCommDrawer] = useState(false);
  const [commSaving, setCommSaving] = useState(false);
  const [commReqId, setCommReqId] = useState(() => `com-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const [commForm, setCommForm] = useState({
    target_month: new Date().toISOString().slice(0, 7),
    date: new Date().toISOString().slice(0, 10),
    memo_ids: [] as number[],
    amount: '',
    settlement_mode: 'due_adjust' as 'due_adjust' | 'cash_received',
    account_id: '1',
    note: '',
  });
  const [allocMode, setAllocMode] = useState<'fifo' | 'against' | 'onacct'>('fifo');
  const [draftAllocs, setDraftAllocs] = useState<Record<number, string>>({});
  const [payNotice, setPayNotice] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payNetErr, setPayNetErr] = useState('');
  const [payReqId, setPayReqId] = useState(makePayReqId);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [assigningPay, setAssigningPay] = useState<PartyPaymentRow | null>(null);
  const [assignDraft, setAssignDraft] = useState<Record<number, string>>({});
  const [assignSaving, setAssignSaving] = useState(false);

  // Safe Payment Reversal Modal (Admin)
  const [reversePay, setReversePay] = useState<PartyPaymentRow | null>(null);
  const [reverseReason, setReverseReason] = useState(CANCEL_PAY_REASONS[0]);
  const [reverseConfirm, setReverseConfirm] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);

  const [payForm, setPayForm] = useState({
    payment_type: 'due_payment',
    amount: '',
    account_id: '1',
    paid_at: new Date().toISOString().slice(0, 16),
    note: '',
  });
  const [form, setForm] = useState({
    name: '',
    shop: '',
    phone: '',
    address: '',
    route: '',
    point: '',
    opening_due: '0',
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const load = () => {
    if (tab === 'referrers') return;
    setLoading(true);
    api<{ items: Party[] }>(`/api/parties/${tab}`)
      .then((r) => setItems(r.items || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (tab !== 'referrers') {
      setSearch('');
      setStatusFilter('all');
      setRouteFilter('');
      setPage(1);
      setShowAdd(false);
      load();
    }
  }, [tab]);

  const openPartyLedger = async (
    p: Party,
    targetTab: 'customers' | 'suppliers' = tab === 'suppliers' ? 'suppliers' : 'customers',
    openPaymentForm = false
  ) => {
    setLedgerParty(p);
    setLedgerSummary(null);
    setLedgerLoading(true);
    setShowPayDrawer(openPaymentForm);
    setShowCommDrawer(false);
    setCommissions([]);
    setShowSharePanel(false);
    setCommReqId(`com-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
    setCommForm({
      target_month: new Date().toISOString().slice(0, 7),
      date: new Date().toISOString().slice(0, 10),
      memo_ids: [],
      amount: '',
      settlement_mode: 'due_adjust',
      account_id: '1',
      note: '',
    });
    setShareStatus(null);
    setShareCopied(false);
    setLedgerTab('all');
    setLedgerSearch('');
    setLedgerPage(1);
    setMemoStatusFilter('all');
    setDraftAllocs({});
    setAllocMode('fifo');
    setPayNotice('');
    setPayNetErr('');
    setPayReqId(makePayReqId());
    setAssigningPay(null);
    setPayForm({
      payment_type: 'due_payment',
      amount: '',
      account_id: '1',
      paid_at: new Date().toISOString().slice(0, 16),
      note: '',
    });
    try {
      const pType = targetTab === 'suppliers' ? 'supplier' : 'customer';
      const [payRes, accRes, shRes, commRes] = await Promise.all([
        api<{ items: PartyPaymentRow[]; memos: PartyMemoRow[]; summary?: PartyLedgerSummary }>(
          `/api/parties/${pType}/${p.id}/payments`
        ),
        api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
        pType === 'customer' && canEditParty
          ? api<CustomerShareStatus>(`/api/parties/customer/${p.id}/share`).catch(() => null)
          : Promise.resolve(null),
        pType === 'supplier'
          ? api<{ items: SupplierCommissionRow[] }>(`/api/parties/supplier/${p.id}/commissions`).catch(() => ({ items: [] }))
          : Promise.resolve(null),
      ]);
      setPayments(payRes.items || []);
      setMemos(payRes.memos || []);
      setLedgerSummary(payRes.summary || null);
      setAccounts(accRes.accounts || []);
      if (shRes) setShareStatus(shRes);
      if (commRes) setCommissions(commRes.items || []);
    } finally {
      setLedgerLoading(false);
    }
  };

  // Deep-link support: /customers?tab=suppliers&open=12 opens that supplier's Khata automatically
  useEffect(() => {
    const openId = Number(searchParams.get('open') || 0);
    if (!openId || tab === 'referrers' || loading || items.length === 0) return;
    const match = items.find((x) => x.id === openId);
    if (!match) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('open');
    setSearchParams(nextParams, { replace: true });
    openPartyLedger(match, tab, false);
  }, [items, loading, tab, searchParams]);

  const refreshLedger = async (partyId: number) => {
    const pType = tab === 'suppliers' ? 'supplier' : 'customer';
    const [payRes, listRes, commRes] = await Promise.all([
      api<{ items: PartyPaymentRow[]; memos: PartyMemoRow[]; summary?: PartyLedgerSummary }>(
        `/api/parties/${pType}/${partyId}/payments`
      ),
      api<{ items: Party[] }>(`/api/parties/${tab}`),
      pType === 'supplier'
        ? api<{ items: SupplierCommissionRow[] }>(`/api/parties/supplier/${partyId}/commissions`).catch(() => ({ items: [] }))
        : Promise.resolve(null),
    ]);
    setPayments(payRes.items || []);
    setMemos(payRes.memos || []);
    if (payRes.summary) setLedgerSummary(payRes.summary);
    if (commRes) setCommissions(commRes.items || []);
    setItems(listRes.items || []);
    const updated = listRes.items.find((x) => x.id === partyId);
    if (updated) setLedgerParty(updated);
  };

  const computeFifoDraft = (amountNum: number, memoList: PartyMemoRow[], existingForSamePay?: PaymentAllocTag[]) => {
    const ownByMemo = new Map<number, number>();
    for (const a of existingForSamePay || []) ownByMemo.set(a.memo_id, Number(a.amount || 0));
    let left = Math.max(0, Number(amountNum || 0));
    const sorted = [...memoList].sort((a, b) => {
      const dc = String(a.date || '').localeCompare(String(b.date || ''));
      return dc !== 0 ? dc : a.id - b.id;
    });
    const next: Record<number, string> = {};
    for (const m of sorted) {
      if (left <= 0.005) break;
      const maxDue = Math.round(((m.bill_due ?? m.due_amount ?? 0) + (ownByMemo.get(m.id) || 0)) * 100) / 100;
      if (maxDue <= 0.005) continue;
      const take = Math.round(Math.min(left, maxDue) * 100) / 100;
      if (take > 0) {
        next[m.id] = take.toFixed(2);
        left = Math.round((left - take) * 100) / 100;
      }
    }
    return next;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !form.name.trim()) return;
    setCreating(true);
    try {
      await api(`/api/parties/${tab}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, opening_due: Number(form.opening_due || 0) }),
      });
      setForm({ name: '', shop: '', phone: '', address: '', route: '', point: '', opening_due: '0' });
      setShowAdd(false);
      setPageMsg(`${tab === 'customers' ? 'Customer' : 'Supplier'} added cleanly.`);
      setTimeout(() => setPageMsg(''), 3500);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to create contact');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteParty = async (p: Party) => {
    if (!confirm(`Permanently delete "${p.name}"?\n\nThis contact has 0 memos, 0 payments, and ৳0 balance, so deleting is completely safe.`)) {
      return;
    }
    try {
      await api(`/api/parties/${tab}/${p.id}`, { method: 'DELETE' });
      setPageMsg(`Deleted "${p.name}".`);
      setTimeout(() => setPageMsg(''), 3500);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  // KPI Metrics
  const kpis = useMemo(() => {
    let netDue = 0;
    let totalDueOnly = 0;
    let totalAdvance = 0;
    let dueCount = 0;
    let advCount = 0;
    let settledCount = 0;
    for (const p of items) {
      const d = Number(p.current_due || 0);
      netDue += d;
      if (d > 0.01) {
        dueCount++;
        totalDueOnly += d;
      } else if (d < -0.01) {
        advCount++;
        totalAdvance += Math.abs(d);
      } else {
        settledCount++;
      }
    }
    return { netDue, totalDueOnly, totalAdvance, dueCount, advCount, settledCount };
  }, [items]);

  const availableRoutes = useMemo(() => {
    if (tab !== 'customers') return [] as string[];
    return Array.from(new Set(items.map((p) => (p.route || '').trim()).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [items, tab]);

  const hasActiveFilter = Boolean(search.trim() || statusFilter !== 'all' || routeFilter);

  const filtered = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items
      .filter((p) => {
        const d = Number(p.current_due || 0);
        if (statusFilter === 'due' && d <= 0.01) return false;
        if (statusFilter === 'advance' && d >= -0.01) return false;
        if (statusFilter === 'settled' && Math.abs(d) > 0.01) return false;

        if (tab === 'customers' && routeFilter) {
          if (routeFilter === '__none__' ? Boolean((p.route || '').trim()) : (p.route || '').trim() !== routeFilter) {
            return false;
          }
        }

        if (tokens.length > 0) {
          const hay = `${p.name} ${p.shop || ''} ${p.phone || ''} ${p.address || ''} ${p.route || ''} ${p.point || ''}`.toLowerCase();
          if (!tokens.every((tk) => hay.includes(tk))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'due_desc') return Number(b.current_due || 0) - Number(a.current_due || 0);
        if (sortBy === 'advance_desc') return Number(a.current_due || 0) - Number(b.current_due || 0);
        if (sortBy === 'billed_desc') return Number(b.total_billed || 0) - Number(a.total_billed || 0);
        if (sortBy === 'recent') return String(b.last_tx_date || '').localeCompare(String(a.last_tx_date || ''));
        return a.name.localeCompare(b.name);
      });
  }, [items, search, statusFilter, routeFilter, sortBy, tab]);

  const filteredNetDue = useMemo(
    () => filtered.reduce((s, p) => s + Number(p.current_due || 0), 0),
    [filtered]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filtered.slice((safePage - 1) * perPage, safePage * perPage),
    [filtered, safePage, perPage]
  );

  const money = (v: number) =>
    privacyMode
      ? '৳ •••'
      : `৳ ${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const exportDueListCsv = () => {
    if (filtered.length === 0) return;
    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header =
      tab === 'customers'
        ? 'name,shop,phone,address,route,point,memos,total_billed,current_due,last_activity\n'
        : 'name,shop,phone,address,memos,total_billed,current_due,last_activity\n';
    const body = filtered
      .map((p) =>
        (tab === 'customers'
          ? [
              esc(p.name),
              esc(p.shop || ''),
              esc(p.phone || ''),
              esc(p.address || ''),
              esc(p.route || ''),
              esc(p.point || ''),
              p.memos_count ?? 0,
              Number(p.total_billed || 0).toFixed(2),
              Number(p.current_due || 0).toFixed(2),
              esc(p.last_tx_date || ''),
            ]
          : [
              esc(p.name),
              esc(p.shop || ''),
              esc(p.phone || ''),
              esc(p.address || ''),
              p.memos_count ?? 0,
              Number(p.total_billed || 0).toFixed(2),
              Number(p.current_due || 0).toFixed(2),
              esc(p.last_tx_date || ''),
            ]
        ).join(',')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tab}_khata_${routeFilter || statusFilter}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printPartyStatement = () => {
    if (!ledgerParty) return;
    const w = window.open('', '_blank', 'width=820,height=700');
    if (!w) return;
    const escHtml = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const dueLabel =
      ledgerParty.current_due < -0.01
        ? `Advance ৳ ${Math.abs(ledgerParty.current_due).toFixed(2)}`
        : `Total Due ৳ ${Number(ledgerParty.current_due).toFixed(2)}`;
    const memoRowsHtml = memos
      .map(
        (m) => `<tr>
          <td>${escHtml(m.date)}</td>
          <td><b>${escHtml(m.memo_no)}</b></td>
          <td style="text-align:right">৳ ${Number(m.total_amount).toFixed(2)}</td>
          <td style="text-align:right">৳ ${Number(m.total_paid ?? m.paid_amount).toFixed(2)}</td>
          <td style="text-align:right"><b>৳ ${Number(m.bill_due ?? m.due_amount).toFixed(2)}</b></td>
          <td style="text-align:right;text-transform:capitalize">${escHtml(m.payment_status || '')}</td>
        </tr>`
      )
      .join('');
    const payRowsHtml = payments
      .map(
        (p) => `<tr>
          <td>${escHtml(p.paid_at)}</td>
          <td>${escHtml(p.account_name || 'Cash')}</td>
          <td>${escHtml(p.note || p.memo_no || '—')}</td>
          <td style="text-align:right"><b>৳ ${Number(p.amount).toFixed(2)}</b></td>
        </tr>`
      )
      .join('');
    const metaText = [ledgerParty.shop, ledgerParty.phone, ledgerParty.address, ledgerParty.route].filter(Boolean).join(' · ') || '—';
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Khata Statement — ${escHtml(ledgerParty.name)}</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a;font-size:12px}
        h2{margin:0 0 4px} .meta{color:#475569;margin-bottom:16px}
        table{width:100%;border-collapse:collapse;margin:10px 0 20px}
        th,td{border-bottom:1px solid #e2e8f0;padding:7px 8px;text-align:left}
        th{background:#f8fafc;font-size:11px;text-transform:uppercase;color:#64748b}
        .badge{display:inline-block;padding:4px 10px;border-radius:6px;background:#eef2ff;color:#4338ca;font-weight:700}
      </style></head><body>
      <h2>${escHtml(ledgerParty.name)} — ${tab === 'suppliers' ? 'Supplier' : 'Customer'} Khata Statement</h2>
      <div class="meta">${escHtml(metaText)} · Printed ${new Date().toISOString().slice(0, 10)}</div>
      <div style="margin-bottom:16px"><span class="badge">${escHtml(dueLabel)}</span></div>
      <h3>Memos (${memos.length})</h3>
      <table><thead><tr><th>Date</th><th>Memo</th><th style="text-align:right">Bill</th><th style="text-align:right">Paid</th><th style="text-align:right">Due</th><th style="text-align:right">Status</th></tr></thead><tbody>${memoRowsHtml || '<tr><td colspan="6">No memos</td></tr>'}</tbody></table>
      <h3>Payments (${payments.length})</h3>
      <table><thead><tr><th>Date</th><th>Account</th><th>Note / Link</th><th style="text-align:right">Amount</th></tr></thead><tbody>${payRowsHtml || '<tr><td colspan="4">No payments</td></tr>'}</tbody></table>
      <script>window.print();</script></body></html>`);
    w.document.close();
  };

  const handleConfirmReversePayment = async () => {
    if (!reversePay || !ledgerParty || reverseBusy) return;
    const payDate = String(reversePay.paid_at || '').slice(0, 10);
    const isPastDate = payDate < new Date().toISOString().slice(0, 10);
    if (isPastDate && reverseConfirm.trim().toUpperCase() !== 'CONFIRM') return;

    setReverseBusy(true);
    try {
      const pType = tab === 'suppliers' ? 'supplier' : 'customer';
      await api(`/api/parties/${pType}/${ledgerParty.id}/payments/${reversePay.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: reverseReason }),
      });
      await refreshLedger(ledgerParty.id);
      setPayNotice(`Reversed payment ৳${Number(reversePay.amount).toFixed(2)} — Khata Due & Cash Book restored.`);
      setReversePay(null);
      setReverseConfirm('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reverse payment');
    } finally {
      setReverseBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{t('customers')}</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track customer receivables, supplier payables, bill-by-bill allocations &amp; route dues
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1 gap-0.5">
            {canSeeCustomers && (
              <button
                type="button"
                onClick={() => { setTab('customers'); setSearchParams({}); }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'customers' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Customers
              </button>
            )}
            {canSeeSuppliers && (
              <button
                type="button"
                onClick={() => { setTab('suppliers'); setSearchParams({ tab: 'suppliers' }); }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'suppliers' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Suppliers
              </button>
            )}
            {canSeeTechnicians && (
              <button
                type="button"
                onClick={() => { setTab('referrers'); setSearchParams({ tab: 'referrers' }); }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === 'referrers' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Technicians / Referrers</span>
              </button>
            )}
          </div>
          {tab !== 'referrers' && (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs shadow-sm shadow-indigo-500/20 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add {tab === 'customers' ? 'Customer' : 'Supplier'}
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>You are offline. Reconnect before recording Khata payments.</span>
        </div>
      )}

      {pageMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {pageMsg}
          </span>
          <button type="button" onClick={() => setPageMsg('')} className="text-emerald-600 hover:text-emerald-900">✕</button>
        </div>
      )}

      {tab === 'referrers' ? (
        <TechniciansPanel privacyMode={privacyMode} />
      ) : (
      <>
      {/* 4 Clickable Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => { setStatusFilter('all'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'all' ? 'border-indigo-300 ring-2 ring-indigo-500/10' : 'border-[#eef0f6] hover:border-indigo-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">
              Total {tab === 'customers' ? 'Customers' : 'Suppliers'}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">{items.length}</div>
          </div>
        </button>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tab === 'customers' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">
              Net {tab === 'customers' ? 'Receivable Due' : 'Payable Due'}
            </div>
            <div className={`text-xl font-extrabold tabular-nums mt-0.5 truncate ${kpis.netDue < -0.01 ? 'text-emerald-600' : tab === 'customers' ? 'text-slate-900' : 'text-rose-600'}`}>
              {kpis.netDue < -0.01 ? `Adv ${money(Math.abs(kpis.netDue))}` : money(kpis.netDue)}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setStatusFilter(statusFilter === 'due' ? 'all' : 'due'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'due' ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-[#eef0f6] hover:border-rose-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Accounts With Due</div>
            <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-0.5">
              {kpis.dueCount}
            </div>
            <div className="text-[10.5px] text-slate-400 tabular-nums truncate">{money(kpis.totalDueOnly)}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter(statusFilter === 'advance' ? 'all' : 'advance'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'advance' ? 'border-emerald-300 ring-2 ring-emerald-500/10' : 'border-[#eef0f6] hover:border-emerald-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Advance Balances</div>
            <div className="text-2xl font-extrabold text-emerald-600 tabular-nums mt-0.5">
              {kpis.advCount}
            </div>
            <div className="text-[10.5px] text-slate-400 tabular-nums truncate">{money(kpis.totalAdvance)}</div>
          </div>
        </button>
      </div>

      {/* Add Party Form */}
      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-2xl border border-indigo-200 shadow-[0_4px_20px_rgba(99,102,241,0.06)] p-5 grid grid-cols-1 sm:grid-cols-3 gap-3.5"
        >
          <div className="sm:col-span-3 flex items-center justify-between border-b border-[#f1f3f9] pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">New {tab === 'customers' ? 'Customer' : 'Supplier'}</h3>
            <button type="button" onClick={() => setShowAdd(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Name *</label>
            <input type="text" required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Shop / Company</label>
            <input type="text" placeholder="Optional shop name" value={form.shop} onChange={(e) => setForm({ ...form, shop: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
            <input type="text" placeholder="01XXXXXXXXX" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Address</label>
            <input type="text" placeholder="Market / Area" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
          </div>
          {tab === 'customers' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Route</label>
                <input type="text" placeholder="e.g. Nalitabari" value={form.route} onChange={(e) => setForm({ ...form, route: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Point</label>
                <input type="text" placeholder="e.g. Sherpur-L" value={form.point} onChange={(e) => setForm({ ...form, point: e.target.value })} className={inputCls} />
              </div>
            </>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Opening Balance (৳)</label>
            <input type="number" step="0.01" placeholder="0 (+ due, - advance)" value={form.opening_due} onChange={(e) => setForm({ ...form, opening_due: e.target.value })} className={inputCls} />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20">
              {creating ? 'Saving...' : 'Save Contact'}
            </button>
          </div>
        </form>
      )}

      {/* Modern 1-Row Search, Filter & Sort Card */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={`Search name, shop, phone, address${tab === 'customers' ? ', route' : ''}...`}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value as 'all' | 'due' | 'advance' | 'settled'); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
          >
            <option value="all">All Status ({items.length})</option>
            <option value="due">Has Due ({kpis.dueCount})</option>
            <option value="advance">Advance ({kpis.advCount})</option>
            <option value="settled">Settled ৳0 ({kpis.settledCount})</option>
          </select>

          {tab === 'customers' && availableRoutes.length > 0 && (
            <select
              value={routeFilter}
              onChange={(e) => { setRouteFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 max-w-[180px]"
            >
              <option value="">All Routes ({availableRoutes.length})</option>
              {availableRoutes.map((rt) => (
                <option key={rt} value={rt}>{rt}</option>
              ))}
              <option value="__none__">No Route</option>
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'due_desc' | 'name' | 'recent' | 'billed_desc' | 'advance_desc')}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
          >
            <option value="due_desc">Highest Due First</option>
            <option value="name">Name (A – Z)</option>
            <option value="recent">Most Recent Activity</option>
            <option value="billed_desc">Highest Total Business</option>
            <option value="advance_desc">Highest Advance First</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setRouteFilter('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 transition"
            >
              Reset
            </button>
          )}

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={exportDueListCsv}
              title="Export current filtered Khata list to CSV"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
            >
              <Download className="w-3.5 h-3.5 text-indigo-500" /> Export CSV
            </button>
          )}
        </div>

        {hasActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1f3f9] text-xs text-slate-600 tabular-nums">
            <span>
              Showing <b className="text-slate-900">{filtered.length}</b> matching {tab === 'customers' ? 'customer' : 'supplier'}{filtered.length === 1 ? '' : 's'}
              {routeFilter && routeFilter !== '__none__' ? ` in route "${routeFilter}"` : ''}
            </span>
            <span>
              Filtered Net Balance:{' '}
              <b className={filteredNetDue > 0.01 ? 'text-rose-600' : filteredNetDue < -0.01 ? 'text-emerald-600' : 'text-slate-700'}>
                {filteredNetDue < -0.01 ? `Adv ${money(Math.abs(filteredNetDue))}` : money(filteredNetDue)}
              </b>
            </span>
          </div>
        )}
      </div>

      {/* Main Khata Table Card */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3">#</th>
                <th className="px-3 py-3">Name / Shop</th>
                <th className="px-3 py-3">Contact</th>
                {tab === 'customers' && <th className="px-3 py-3">Route / Point</th>}
                <th className="px-3 py-3">Activity</th>
                <th className="px-3 py-3 text-right">Total Business</th>
                <th className="px-3 py-3 text-right">Due / Advance</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {pagedItems.map((p, idx) => {
                const canHardDelete =
                  isAdmin &&
                  Number(p.memos_count || 0) === 0 &&
                  Number(p.payments_count || 0) === 0 &&
                  Math.abs(Number(p.opening_due || 0)) < 0.005 &&
                  Math.abs(Number(p.current_due || 0)) < 0.005;
                return (
                  <tr key={p.id} className="hover:bg-[#f8f9fc] transition-colors">
                    <td className="px-5 py-3 text-slate-400 text-xs">{(safePage - 1) * perPage + idx + 1}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openPartyLedger(p, tab === 'suppliers' ? 'suppliers' : 'customers', false)}
                        className="text-left group"
                      >
                        <div className="font-semibold text-slate-800 group-hover:text-indigo-600 transition-colors">
                          {p.name}
                        </div>
                        {p.shop && <div className="text-[11px] text-slate-400">{p.shop}</div>}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <div className="text-slate-600 flex items-center gap-1">
                        {p.phone ? (
                          <>
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{p.phone}</span>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                      {p.address && (
                        <div className="text-[11px] text-slate-400 truncate max-w-[160px]" title={p.address}>
                          {p.address}
                        </div>
                      )}
                    </td>
                    {tab === 'customers' && (
                      <td className="px-3 py-3 text-xs">
                        {p.route || p.point ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#f4f5fb] text-slate-600 text-[11px] font-medium">
                            <MapPin className="w-3 h-3 text-indigo-400" />
                            {[p.route, p.point].filter(Boolean).join(' · ')}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <div className="font-semibold text-slate-700">
                        {p.memos_count ?? 0} memo{(p.memos_count ?? 0) === 1 ? '' : 's'}
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {p.last_tx_date ? `Last: ${p.last_tx_date}` : 'No activity'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600 font-medium whitespace-nowrap">
                      {money(Number(p.total_billed || 0))}
                    </td>
                    <td className="px-3 py-3 text-right font-bold whitespace-nowrap">
                      {p.current_due < -0.01 ? (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-bold">
                          Adv {money(Math.abs(p.current_due))}
                        </span>
                      ) : p.current_due > 0.01 ? (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-600 text-xs font-bold">
                          {money(Number(p.current_due))}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">Settled</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openPartyLedger(p, tab === 'suppliers' ? 'suppliers' : 'customers', false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-500 text-indigo-600 hover:text-white text-xs font-semibold transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => openPartyLedger(p, tab === 'suppliers' ? 'suppliers' : 'customers', true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-semibold transition"
                      >
                        <Wallet className="w-3 h-3" /> Pay
                      </button>
                      {canShareLinks && (
                        <button
                          type="button"
                          onClick={() =>
                            setShareModalTarget({
                              type: tab === 'suppliers' ? 'supplier' : 'customer',
                              key: p.id,
                              label: p.name,
                              sublabel: p.shop || (tab === 'suppliers' ? 'Supplier Khata' : 'Customer Khata'),
                              phone: p.phone,
                            })
                          }
                          title={`Share ${tab === 'suppliers' ? 'Supplier' : 'Customer'} Khata`}
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canEditParty && (
                        <button
                          type="button"
                          onClick={() => setEditingParty({ ...p })}
                          title="Edit Details"
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canHardDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteParty(p)}
                          title="Delete (0 history)"
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {pagedItems.length === 0 && (
                <tr>
                  <td colSpan={tab === 'customers' ? 8 : 7} className="px-5 py-10 text-center text-xs text-slate-400">
                    {loading ? `Loading ${tab}...` : 'No contacts match your filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Pagination Footer (Default 10) */}
        <div className="px-5 py-3.5 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <span>Rows</span>
            <select
              value={perPage}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span>
              Showing {filtered.length === 0 ? 0 : (safePage - 1) * perPage + 1}–{Math.min(safePage * perPage, filtered.length)} of {filtered.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
              className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-[#f8f9fc] font-semibold"
            >
              Prev
            </button>
            <span className="px-2 font-semibold text-slate-700 tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-[#f8f9fc] font-semibold"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Edit Party Modal (with Route/Point for Customers + Opening Due replay!) */}
      {editingParty && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => !editSaving && setEditingParty(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingParty.name.trim() || editSaving) return;
              setEditSaving(true);
              try {
                await api(`/api/parties/${tab}/${editingParty.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    name: editingParty.name.trim(),
                    shop: editingParty.shop || '',
                    phone: editingParty.phone || '',
                    address: editingParty.address || '',
                    route: editingParty.route || '',
                    point: editingParty.point || '',
                    ...(isAdmin && editingParty.opening_due !== undefined
                      ? { opening_due: Number(editingParty.opening_due || 0) }
                      : {}),
                  }),
                });
                setEditingParty(null);
                setPageMsg('Contact details updated.');
                setTimeout(() => setPageMsg(''), 3000);
                load();
              } catch (err) {
                alert(err instanceof Error ? err.message : 'Failed to update contact');
              } finally {
                setEditSaving(false);
              }
            }}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-md p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900">Edit {tab === 'suppliers' ? 'Supplier / SR' : 'Customer'}</h3>
              <button type="button" disabled={editSaving} onClick={() => setEditingParty(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Name *</label>
              <input type="text" required value={editingParty.name} onChange={(e) => setEditingParty({ ...editingParty, name: e.target.value })} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Shop / Company</label>
                <input type="text" value={editingParty.shop || ''} onChange={(e) => setEditingParty({ ...editingParty, shop: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
                <input type="text" value={editingParty.phone || ''} onChange={(e) => setEditingParty({ ...editingParty, phone: e.target.value })} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Address</label>
              <input type="text" value={editingParty.address || ''} onChange={(e) => setEditingParty({ ...editingParty, address: e.target.value })} className={inputCls} />
            </div>
            {tab === 'customers' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Route</label>
                  <input type="text" value={editingParty.route || ''} onChange={(e) => setEditingParty({ ...editingParty, route: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Point</label>
                  <input type="text" value={editingParty.point || ''} onChange={(e) => setEditingParty({ ...editingParty, point: e.target.value })} className={inputCls} />
                </div>
              </div>
            )}
            {isAdmin && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Opening Balance (৳) <span className="text-slate-400 font-normal">(auto-recalculates Khata)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={editingParty.opening_due ?? 0}
                  onChange={(e) => setEditingParty({ ...editingParty, opening_due: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
              <button type="button" disabled={editSaving} onClick={() => setEditingParty(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={editSaving} className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold shadow-sm shadow-indigo-500/20">
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Executive Customer / Supplier Khata View & Payment Modal */}
      {ledgerParty && (() => {
        const isSup = tab === 'suppliers';
        const openMemos = memos
          .filter((m) => Number(m.bill_due ?? m.due_amount ?? 0) > 0.005)
          .sort((a, b) => {
            const dc = String(a.date || '').localeCompare(String(b.date || ''));
            return dc !== 0 ? dc : a.id - b.id;
          });

        // Summary metrics (authoritative backend summary with instant fallback while loading)
        const openingDue = Number(ledgerSummary?.opening_due ?? ledgerParty.opening_due ?? 0);
        const totalBilled = Number(ledgerSummary?.total_billed ?? ledgerParty.total_billed ?? 0);
        const totalPaid = Number(ledgerSummary?.total_paid ?? Math.max(0, totalBilled + openingDue - Number(ledgerParty.current_due || 0)));
        const currentDue = Number(ledgerSummary?.current_due ?? ledgerParty.current_due ?? 0);
        const advanceAmt = Number(ledgerSummary?.advance_amount ?? (currentDue < -0.005 ? Math.abs(currentDue) : 0));
        const returnsTotal = Number(ledgerSummary?.returns_total ?? 0);
        const totalProfit = ledgerSummary?.total_profit ?? null;
        const profitMarginPct = ledgerSummary?.profit_margin_pct ?? null;
        const showProfitCard = !isSup && totalProfit !== null;
        const paidPct = totalBilled + Math.max(0, openingDue) > 0.005
          ? Math.min(100, Math.round((totalPaid / (totalBilled + Math.max(0, openingDue))) * 100))
          : currentDue <= 0.005
          ? 100
          : 0;

        // Build unified chronological statement with exact running balance
        const rawTx: Omit<UnifiedTxRow, 'runningBalance'>[] = [];
        if (Math.abs(openingDue) > 0.005) {
          rawTx.push({
            key: `open-${ledgerParty.id}`,
            date: '—',
            sortTs: '0000-00-00 00:00:00',
            kind: 'opening',
            ref: 'Opening Balance',
            detail: openingDue > 0 ? 'Previous due brought forward' : 'Previous advance brought forward',
            billed: openingDue > 0 ? openingDue : 0,
            paid: openingDue < 0 ? Math.abs(openingDue) : 0,
          });
        }
        for (const memo of memos) {
          const billed = Number(memo.total_amount || 0);
          const day1Paid = Number(memo.paid_amount || 0);
          rawTx.push({
            key: `memo-${memo.id}`,
            date: memo.date || '',
            sortTs: `${memo.date || ''} 00:00:${String(memo.id).padStart(6, '0')}`,
            kind: 'memo',
            ref: memo.memo_no || `#${memo.id}`,
            detail: day1Paid > 0 ? `Paid ${money(day1Paid)} at memo` : isSup ? 'Credit purchase memo' : 'Credit sales memo',
            billed,
            paid: day1Paid,
            profit: typeof memo.total_profit === 'number' ? memo.total_profit : undefined,
            status: memo.payment_status,
          });
        }
        for (const pay of payments) {
          if (pay.payment_type === 'cash_paid') continue;
          const isRet = pay.memo_type === 'return';
          const isCom = pay.memo_type === 'commission';
          const dStr = String(pay.paid_at || '').slice(0, 10);
          const linkedLabel =
            pay.allocations && pay.allocations.length > 0
              ? pay.allocations.map((a) => `${a.memo_no} (${money(a.amount)})`).join(', ')
              : pay.memo_no && !isRet && !isCom
              ? `For ${pay.memo_no}`
              : '';
          rawTx.push({
            key: `pay-${pay.id}`,
            date: dStr,
            sortTs: `${pay.paid_at || dStr} 99:${String(pay.id).padStart(6, '0')}`,
            kind: isCom ? 'commission' : isRet ? 'return' : 'payment',
            ref: isCom ? `Commission ${pay.memo_no || ''}`.trim() : isRet ? `Return ${pay.memo_no || ''}`.trim() : pay.account_name || 'Cash',
            detail:
              [linkedLabel, pay.note || ''].filter(Boolean).join(' · ') ||
              (isCom
                ? 'Supplier commission due adjustment'
                : isRet
                ? 'Return due adjustment'
                : pay.payment_type === 'advance'
                ? 'Advance deposit'
                : isSup
                ? 'Supplier payment'
                : 'Customer due collection'),
            billed: 0,
            paid: Number(pay.amount || 0),
            rawPay: pay,
          });
        }
        rawTx.sort((a, b) => a.sortTs.localeCompare(b.sortTs));
        let runBal = 0;
        const unifiedAll = rawTx
          .map((r) => {
            runBal = Math.round((runBal + r.billed - r.paid) * 100) / 100;
            return { ...r, runningBalance: runBal };
          })
          .reverse();

        const qTx = ledgerSearch.trim().toLowerCase();
        const filteredUnified = qTx
          ? unifiedAll.filter((r) => `${r.date} ${r.ref} ${r.detail} ${r.kind}`.toLowerCase().includes(qTx))
          : unifiedAll;

        const visibleMemos = memos.filter((m) => {
          const billDue = Number(m.bill_due ?? m.due_amount ?? 0);
          if (memoStatusFilter === 'open' && billDue <= 0.005) return false;
          if (memoStatusFilter === 'paid' && billDue > 0.005) return false;
          if (qTx && !`${m.memo_no} ${m.date} ${m.payment_status || ''}`.toLowerCase().includes(qTx)) return false;
          return true;
        });

        const filteredPayments = qTx
          ? payments.filter((p) =>
              `${p.paid_at} ${p.note || ''} ${p.memo_no || ''} ${p.account_name || ''}`.toLowerCase().includes(qTx)
            )
          : payments;

        const activeListLen =
          ledgerTab === 'all' ? filteredUnified.length : ledgerTab === 'memos' ? visibleMemos.length : filteredPayments.length;
        const ledgerTotalPages = Math.max(1, Math.ceil(activeListLen / ledgerPerPage));
        const safeLedgerPage = Math.min(ledgerPage, ledgerTotalPages);
        const pagedUnified = filteredUnified.slice((safeLedgerPage - 1) * ledgerPerPage, safeLedgerPage * ledgerPerPage);
        const pagedMemos = visibleMemos.slice((safeLedgerPage - 1) * ledgerPerPage, safeLedgerPage * ledgerPerPage);
        const pagedPayments = filteredPayments.slice((safeLedgerPage - 1) * ledgerPerPage, safeLedgerPage * ledgerPerPage);

        const payAmtNum = Math.max(0, Number(payForm.amount || 0));
        const fifoPreview = allocMode === 'fifo' && payAmtNum > 0 ? computeFifoDraft(payAmtNum, memos) : {};
        const activeDraft = allocMode === 'fifo' ? fifoPreview : allocMode === 'against' ? draftAllocs : {};
        const draftAllocList = Object.entries(activeDraft)
          .map(([mid, val]) => {
            const memo = memos.find((m) => m.id === Number(mid));
            return {
              memo_id: Number(mid),
              memo_no: memo?.memo_no || `#${mid}`,
              amount: Math.round(Number(val || 0) * 100) / 100,
            };
          })
          .filter((x) => x.memo_id > 0 && x.amount > 0);
        const draftAllocSum = Math.round(draftAllocList.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        const draftUnalloc = Math.round((payAmtNum - draftAllocSum) * 100) / 100;
        const unlinkedCount = payments.filter(
          (p) => p.payment_type !== 'cash_paid' && p.memo_type !== 'return' && p.memo_type !== 'commission' && (p.allocations?.length ?? 0) === 0
        ).length;

        const initials = (ledgerParty.name || '?')
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase();

        return (
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-3 sm:p-5"
            onClick={() => {
              if (!paySaving && !assignSaving) {
                setLedgerParty(null);
                setAssigningPay(null);
              }
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            >
              {/* Profile Header */}
              <div className="px-6 py-4 border-b border-[#f1f3f9] bg-gradient-to-r from-white via-[#fafbff] to-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                      isSup
                        ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                        : 'bg-indigo-50 text-indigo-600 border border-indigo-200/70'
                    }`}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold text-slate-900 text-base truncate">{ledgerParty.name}</h3>
                      {advanceAmt > 0.005 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold tabular-nums">
                          <Sparkles className="w-3 h-3" /> Advance {money(advanceAmt)}
                        </span>
                      ) : currentDue > 0.005 ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-bold tabular-nums">
                          Due {money(currentDue)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Settled
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      {ledgerParty.shop && <span className="font-medium text-slate-600">{ledgerParty.shop}</span>}
                      {ledgerParty.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" /> {ledgerParty.phone}
                        </span>
                      )}
                      {(ledgerParty.route || ledgerParty.point) && (
                        <span className="inline-flex items-center gap-1 text-indigo-600 font-medium">
                          <MapPin className="w-3 h-3" /> {[ledgerParty.route, ledgerParty.point].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {ledgerParty.address && <span className="text-slate-400 truncate max-w-[240px]">{ledgerParty.address}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (showPayDrawer) {
                        setShowPayDrawer(false);
                        setPayForm((pf) => ({ ...pf, amount: '', note: '' }));
                        setDraftAllocs({});
                        setPayNetErr('');
                      } else {
                        setShowCommDrawer(false);
                        setShowPayDrawer(true);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs ${
                      showPayDrawer
                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200'
                        : 'bg-indigo-500 hover:bg-indigo-600 text-white shadow-indigo-500/20'
                    }`}
                  >
                    {showPayDrawer ? <X className="w-3.5 h-3.5" /> : <Wallet className="w-3.5 h-3.5" />}
                    {showPayDrawer ? 'Cancel' : isSup ? '+ Pay Supplier' : '+ Receive Payment'}
                  </button>
                  {isSup && canSeeSuppliers && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowPayDrawer(false);
                        setShowCommDrawer((v) => !v);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs ${
                        showCommDrawer
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {showCommDrawer ? <X className="w-3.5 h-3.5" /> : <span>🎁</span>}
                      <span>{showCommDrawer ? 'Cancel' : 'Receive Commission'}</span>
                    </button>
                  )}
                  {canShareLinks && (
                    <button
                      type="button"
                      onClick={() =>
                        setShareModalTarget({
                          type: isSup ? 'supplier' : 'customer',
                          key: ledgerParty.id,
                          label: ledgerParty.name,
                          sublabel: ledgerParty.shop || (isSup ? 'Supplier Khata' : 'Customer Khata'),
                          phone: ledgerParty.phone,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                        !isSup && shareStatus?.is_active
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                          : 'bg-[#f4f5fb] hover:bg-emerald-50 text-slate-700 hover:text-emerald-700'
                      }`}
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share</span>
                      {!isSup && shareStatus?.is_active && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={printPartyStatement}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 text-xs font-semibold transition"
                  >
                    <Printer className="w-3.5 h-3.5" /> Statement
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLedgerParty(null); setAssigningPay(null); }}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
                {/* Isolated Cloudflare Customer Share Link Panel */}
                {!isSup && canEditParty && showSharePanel && (() => {
                  const cleanPhone = (ledgerParty.phone || '').replace(/[^\d+]/g, '');
                  const waPhone = cleanPhone.startsWith('+880')
                    ? cleanPhone.slice(1)
                    : cleanPhone.startsWith('880')
                    ? cleanPhone
                    : cleanPhone.startsWith('01')
                    ? `88${cleanPhone}`
                    : cleanPhone.replace(/^\+/, '');
                  const balLine =
                    advanceAmt > 0.005
                      ? `অগ্রিম জমা: ৳${advanceAmt.toFixed(2)}`
                      : currentDue > 0.005
                      ? `বর্তমান বকেয়া: ৳${currentDue.toFixed(2)}`
                      : 'হিসাব পরিশোধিত (৳0.00)';
                  const waText = encodeURIComponent(
                    `আসসালামু আলাইকুম ${ledgerParty.name},\nআপনার ক্রয়কৃত পণ্যের মেমো ও হিসাব দেখতে নিচের লিংকে ক্লিক করুন:\n${shareStatus?.url || ''}\n${balLine}`
                  );
                  const waHref = waPhone ? `https://wa.me/${waPhone}?text=${waText}` : `https://wa.me/?text=${waText}`;

                  const handleCreateOrSync = async () => {
                    if (shareBusy) return;
                    setShareBusy(true);
                    try {
                      const res = await api<CustomerShareStatus>(`/api/parties/customer/${ledgerParty.id}/share`, {
                        method: 'POST',
                      });
                      setShareStatus(res);
                      if (res.sync_ok) {
                        setPayNotice('Customer Khata synced to Cloudflare Share Portal!');
                      }
                    } catch (err) {
                      alert(err instanceof Error ? err.message : 'Failed to sync share link');
                    } finally {
                      setShareBusy(false);
                    }
                  };

                  const handleRegenerate = async () => {
                    if (shareBusy) return;
                    if (!confirm('Generate a brand-new share link?\n\nThe old link will stop working immediately.')) return;
                    setShareBusy(true);
                    try {
                      const res = await api<CustomerShareStatus>(
                        `/api/parties/customer/${ledgerParty.id}/share/regenerate`,
                        { method: 'POST' }
                      );
                      setShareStatus(res);
                      setShareCopied(false);
                      if (res.sync_ok) setPayNotice('New share link generated & synced. Old link disabled.');
                    } catch (err) {
                      alert(err instanceof Error ? err.message : 'Failed to regenerate link');
                    } finally {
                      setShareBusy(false);
                    }
                  };

                  const handleRevoke = async () => {
                    if (shareBusy) return;
                    if (!confirm(`Disable shared Khata link for "${ledgerParty.name}"?\n\nTheir snapshot will be deleted from the Cloudflare portal immediately.`)) return;
                    setShareBusy(true);
                    try {
                      const res = await api<CustomerShareStatus>(`/api/parties/customer/${ledgerParty.id}/share`, {
                        method: 'DELETE',
                      });
                      setShareStatus(res);
                      setPayNotice('Share link disabled and removed from portal.');
                    } catch (err) {
                      alert(err instanceof Error ? err.message : 'Failed to disable share link');
                    } finally {
                      setShareBusy(false);
                    }
                  };

                  const handleCopy = async () => {
                    if (!shareStatus?.url) return;
                    try {
                      await navigator.clipboard.writeText(shareStatus.url);
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2200);
                    } catch {
                      prompt('Copy customer share link:', shareStatus.url);
                    }
                  };

                  return (
                    <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 via-white to-indigo-50/30 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                            <Share2 className="w-3.5 h-3.5" />
                          </span>
                          <div>
                            <div className="text-xs font-extrabold text-slate-900">
                              Isolated Customer Khata Share Link
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Read-only Cloudflare page · Shows only this customer&apos;s memos, products &amp; payments (zero profit or shop data)
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowSharePanel(false)}
                          className="text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                        >
                          Close
                        </button>
                      </div>

                      {!shareStatus?.is_active ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <span className="text-xs text-slate-600">
                            Sharing is currently <b>OFF</b> for {ledgerParty.name}.
                          </span>
                          <button
                            type="button"
                            disabled={shareBusy}
                            onClick={handleCreateOrSync}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            {shareBusy ? 'Syncing to Portal...' : 'Create & Sync Share Link'}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={shareStatus.url}
                              onClick={(e) => (e.target as HTMLInputElement).select()}
                              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-white border border-[#dce2ee] font-mono text-xs text-slate-700 select-all"
                            />
                            <button
                              type="button"
                              onClick={handleCopy}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-bold transition"
                            >
                              {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              {shareCopied ? 'Copied!' : 'Copy Link'}
                            </button>
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                            >
                              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                            </a>
                          </div>

                          {shareStatus.last_sync_status === 'failed' && shareStatus.last_sync_error && (
                            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                              Sync warning: {shareStatus.last_sync_error}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2 text-slate-500">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
                                  shareStatus.last_sync_status === 'synced'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {shareStatus.last_sync_status === 'synced' ? '● Synced · Auto-sync ON' : '● Retry Sync Needed'}
                              </span>
                              {shareStatus.last_synced_at && (
                                <span>Last synced: {new Date(shareStatus.last_synced_at).toLocaleString()}</span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={shareStatus.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#e2e6f0] hover:bg-slate-50 text-slate-700 font-semibold"
                              >
                                <ExternalLink className="w-3 h-3 text-indigo-500" /> Preview
                              </a>
                              <button
                                type="button"
                                disabled={shareBusy}
                                onClick={handleCreateOrSync}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#e2e6f0] hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-50"
                              >
                                <RefreshCw className={`w-3 h-3 text-emerald-600 ${shareBusy ? 'animate-spin' : ''}`} /> Sync Now
                              </button>
                              <button
                                type="button"
                                disabled={shareBusy}
                                onClick={handleRegenerate}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#e2e6f0] hover:bg-amber-50 text-amber-700 font-semibold disabled:opacity-50"
                              >
                                New Link
                              </button>
                              <button
                                type="button"
                                disabled={shareBusy}
                                onClick={handleRevoke}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold disabled:opacity-50"
                              >
                                <ShieldOff className="w-3 h-3" /> Disable
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Top Executive Summary KPI Strip (4 Clean Cards) */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                  {/* Card 1: Total Sales / Total Purchased */}
                  <div className="rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] p-4">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>{isSup ? 'Total Purchased' : 'Total Sales'}</span>
                      <ShoppingBag className="w-3.5 h-3.5 text-indigo-400" />
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 mt-1.5">{money(totalBilled)}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1">
                      <span>{memos.length} memo{memos.length === 1 ? '' : 's'}</span>
                      {returnsTotal > 0.005 && (
                        <span className="text-amber-600 font-medium">· Ret {money(returnsTotal)}</span>
                      )}
                    </div>
                  </div>

                  {/* Card 2: Total Received / Paid */}
                  <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/70 p-4">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                      <span>{isSup ? 'Total Paid' : 'Total Received'}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                    <div className="text-lg font-extrabold text-emerald-700 mt-1.5">{money(totalPaid)}</div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-emerald-100 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${paidPct}%` }} />
                      </div>
                      <span className="text-[10.5px] font-bold text-emerald-700">{paidPct}%</span>
                    </div>
                  </div>

                  {/* Card 3: Total Due OR Advance Balance (Dynamic!) */}
                  {advanceAmt > 0.005 ? (
                    <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700">
                        <span>Advance Balance</span>
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                      </div>
                      <div className="text-lg font-extrabold text-indigo-700 mt-1.5">Adv {money(advanceAmt)}</div>
                      <div className="text-[11px] text-indigo-500 mt-0.5">
                        {isSup ? 'Advance paid to supplier' : 'Customer credit available'}
                      </div>
                    </div>
                  ) : currentDue > 0.005 ? (
                    <div className="rounded-2xl bg-rose-50/60 border border-rose-200 p-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-rose-700">
                        <span>Total Due</span>
                        <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                      </div>
                      <div className="text-lg font-extrabold text-rose-600 mt-1.5">{money(currentDue)}</div>
                      <div className="text-[11px] text-rose-500 mt-0.5">
                        {openMemos.length} unpaid memo{openMemos.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-emerald-50/40 border border-emerald-200/60 p-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                        <span>Balance Status</span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      </div>
                      <div className="text-lg font-extrabold text-emerald-600 mt-1.5">{money(0)}</div>
                      <div className="text-[11px] text-emerald-600/80 mt-0.5">Fully settled · ৳0 due</div>
                    </div>
                  )}

                  {/* Card 4: Net Profit (Customers, Admin/Accounts) OR Memo Summary */}
                  {showProfitCard ? (
                    <div className="rounded-2xl bg-gradient-to-br from-indigo-50/70 to-white border border-indigo-200/70 p-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700">
                        <span>Net Profit</span>
                        <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
                      </div>
                      <div className={`text-lg font-extrabold mt-1.5 ${(totalProfit ?? 0) >= 0 ? 'text-indigo-700' : 'text-rose-600'}`}>
                        {(totalProfit ?? 0) < 0 ? `−${money(Math.abs(totalProfit ?? 0))}` : money(totalProfit ?? 0)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <span className="px-1.5 py-0.2 rounded-md bg-indigo-100/80 text-indigo-700 font-bold text-[10px]">
                          {profitMarginPct ?? 0}% margin
                        </span>
                        <span className="text-slate-400">after returns</span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] p-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                        <span>Unpaid Memos</span>
                        <Receipt className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                      <div className="text-lg font-extrabold text-slate-900 mt-1.5">
                        {openMemos.length} <span className="text-xs font-semibold text-slate-400">/ {memos.length}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {payments.length} payment record{payments.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  )}
                </div>

                {/* Transparent Opening Balance / Supplier Commission Summary Banner */}
                {(Math.abs(openingDue) > 0.005 || (isSup && Number(ledgerSummary?.total_commissions || 0) > 0.005)) && (
                  <div className="px-3.5 py-2 rounded-xl bg-[#f8f9fc] border border-[#eef0f6] text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <div className="flex flex-wrap items-center gap-3">
                      {Math.abs(openingDue) > 0.005 && (
                        <span>
                          Opening Balance (Brought Forward):{' '}
                          <b className={openingDue > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                            {openingDue < 0 ? `Adv ${money(Math.abs(openingDue))}` : money(openingDue)}
                          </b>
                        </span>
                      )}
                      {isSup && Number(ledgerSummary?.total_commissions || 0) > 0.005 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                          🎁 Total Commission: {money(Number(ledgerSummary?.total_commissions || 0))} ({ledgerSummary?.commissions_count || commissions.length})
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      Opening + {isSup ? 'Purchased' : 'Sales'} − {isSup ? 'Paid' : 'Received'} = Current Balance
                    </span>
                  </div>
                )}

                {payNotice && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {payNotice}
                    </span>
                    <button type="button" onClick={() => setPayNotice('')} className="text-emerald-600 hover:text-emerald-900">✕</button>
                  </div>
                )}

                {payNetErr && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                    <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{payNetErr}</span>
                  </div>
                )}

                {/* Collapsible Post-Month Supplier Commission Form */}
                {isSup && showCommDrawer && (() => {
                  const monthMemos = memos.filter((m) => String(m.date || '').startsWith(commForm.target_month));
                  const toggleMemo = (id: number) =>
                    setCommForm((prev) => ({
                      ...prev,
                      memo_ids: prev.memo_ids.includes(id)
                        ? prev.memo_ids.filter((x) => x !== id)
                        : [...prev.memo_ids, id],
                    }));
                  return (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (commSaving || !commForm.amount || Number(commForm.amount) <= 0) return;
                        setCommSaving(true);
                        try {
                          const res = await api<{ title: string; amount: number; target_month: string; deduplicated?: boolean }>(
                            `/api/parties/supplier/${ledgerParty.id}/commissions`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                client_request_id: commReqId,
                                target_month: commForm.target_month,
                                date: commForm.date,
                                memo_ids: commForm.memo_ids,
                                amount: Number(commForm.amount),
                                settlement_mode: commForm.settlement_mode,
                                account_id: commForm.settlement_mode === 'cash_received' ? Number(commForm.account_id || 1) : null,
                                note: commForm.note,
                              }),
                            }
                          );
                          await refreshLedger(ledgerParty.id);
                          setPayNotice(
                            res.deduplicated
                              ? `Commission already recorded — duplicate prevented!`
                              : `Saved ${res.title} (${money(Number(res.amount || commForm.amount))}) — credited to ${res.target_month} Profit report!`
                          );
                          setShowCommDrawer(false);
                          setCommForm((prev) => ({ ...prev, memo_ids: [], amount: '', note: '' }));
                          setCommReqId(`com-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
                        } catch (err) {
                          alert(err instanceof Error ? err.message : 'Failed to save supplier commission');
                        } finally {
                          setCommSaving(false);
                        }
                      }}
                      className="rounded-2xl border border-emerald-300 bg-emerald-50/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-emerald-950">
                            🎁 Receive Supplier Commission / Monthly Rebate — {ledgerParty.name}
                          </div>
                          <div className="text-[11px] text-emerald-800/80">
                            Credited to the <b>Earned Month</b> Profit report with supplier title · Does <b>not</b> alter product purchase rates
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowCommDrawer(false)}
                          className="text-[11px] font-semibold text-rose-500 hover:text-rose-700"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Earned Month (Profit) *</label>
                          <input
                            type="month"
                            required
                            value={commForm.target_month}
                            onChange={(e) => setCommForm({ ...commForm, target_month: e.target.value, memo_ids: [] })}
                            className="w-full px-2.5 py-2 rounded-xl border border-emerald-200 bg-white text-xs font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Commission Amount (৳) *</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            placeholder="0.00"
                            value={commForm.amount}
                            onChange={(e) => {
                              setCommForm({ ...commForm, amount: e.target.value });
                              setCommReqId(`com-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-extrabold text-emerald-900"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Received Date *</label>
                          <input
                            type="date"
                            required
                            value={commForm.date}
                            onChange={(e) => setCommForm({ ...commForm, date: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-xl border border-emerald-200 bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="submit"
                            disabled={commSaving}
                            className="w-full px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                          >
                            {commSaving ? 'Saving...' : 'Save Commission'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <div className="sm:col-span-5 inline-flex rounded-xl bg-white border border-emerald-200 p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setCommForm({ ...commForm, settlement_mode: 'due_adjust' })}
                            className={`flex-1 px-2.5 py-1.5 rounded-lg font-semibold transition ${
                              commForm.settlement_mode === 'due_adjust' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Adjust Supplier Due
                          </button>
                          <button
                            type="button"
                            onClick={() => setCommForm({ ...commForm, settlement_mode: 'cash_received' })}
                            className={`flex-1 px-2.5 py-1.5 rounded-lg font-semibold transition ${
                              commForm.settlement_mode === 'cash_received' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Cash / Bank Received
                          </button>
                        </div>
                        {commForm.settlement_mode === 'cash_received' && (
                          <div className="sm:col-span-3">
                            <select
                              value={commForm.account_id}
                              onChange={(e) => setCommForm({ ...commForm, account_id: e.target.value })}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-white text-xs font-semibold"
                            >
                              {accounts.map((a) => (
                                <option key={a.id} value={a.id}>{a.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className={commForm.settlement_mode === 'cash_received' ? 'sm:col-span-4' : 'sm:col-span-7'}>
                          <input
                            type="text"
                            placeholder="Note (e.g. Monthly target achieved 2% rebate)..."
                            value={commForm.note}
                            onChange={(e) => setCommForm({ ...commForm, note: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl border border-emerald-200 bg-white text-xs"
                          />
                        </div>
                      </div>

                      {monthMemos.length > 0 && (
                        <div className="rounded-xl bg-white border border-emerald-200/80 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span className="font-semibold">
                              Link Purchase Memos from {commForm.target_month} (optional — leave unchecked for all memos of month)
                            </span>
                            {commForm.memo_ids.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setCommForm({ ...commForm, memo_ids: [] })}
                                className="text-emerald-700 font-semibold hover:underline"
                              >
                                Clear ({commForm.memo_ids.length})
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                            {monthMemos.map((mm) => {
                              const checked = commForm.memo_ids.includes(mm.id);
                              return (
                                <label
                                  key={mm.id}
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition ${
                                    checked
                                      ? 'bg-emerald-100 border-emerald-400 text-emerald-900 font-bold'
                                      : 'bg-[#f8f9fc] border-[#eceef5] text-slate-700 hover:border-emerald-300'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleMemo(mm.id)}
                                    className="rounded border-slate-300"
                                  />
                                  <span>{mm.memo_no}</span>
                                  <span className="text-slate-400 font-normal">({money(mm.total_amount)})</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </form>
                  );
                })()}

                {/* Saved Supplier Commissions List */}
                {isSup && commissions.length > 0 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/30 overflow-hidden">
                    <div className="px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-200/70 flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-900">
                        🎁 Supplier Commissions / Target Rebates ({commissions.length})
                      </span>
                      <span className="font-extrabold text-emerald-700 tabular-nums">
                        Total: {money(commissions.reduce((s, c) => s + Number(c.amount || 0), 0))}
                      </span>
                    </div>
                    <div className="divide-y divide-emerald-100 text-xs tabular-nums">
                      {commissions.map((sc) => (
                        <div key={sc.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-white/70">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold uppercase">
                                Commission
                              </span>
                              <span className="font-bold text-slate-900">{sc.title}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Earned Month: <b className="text-emerald-700">{sc.target_month}</b> · Received: {sc.date} ·{' '}
                              {sc.settlement_mode === 'cash_received'
                                ? `Cash into ${sc.account_name || 'Cash'}`
                                : 'Adjusted Supplier Due'}
                              {sc.note ? ` · ${sc.note}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-extrabold text-emerald-700">+{money(Number(sc.amount || 0))}</span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!confirm(`Delete "${sc.title}" (${money(Number(sc.amount || 0))})?\n\nProfit report, Supplier Due / Cash Book will be updated automatically.`)) {
                                    return;
                                  }
                                  try {
                                    await api(`/api/parties/supplier/${ledgerParty.id}/commissions/${sc.id}`, {
                                      method: 'DELETE',
                                    });
                                    await refreshLedger(ledgerParty.id);
                                    setPayNotice(`Deleted commission "${sc.title}".`);
                                  } catch (err) {
                                    alert(err instanceof Error ? err.message : 'Failed to delete commission');
                                  }
                                }}
                                title="Delete Commission"
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Collapsible Record Payment Form */}
                {showPayDrawer && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (paySaving || !payForm.amount || Number(payForm.amount) <= 0) return;
                      if (allocMode === 'against' && draftAllocSum > payAmtNum + 0.01) {
                        alert(`Allocated total (৳${draftAllocSum.toFixed(2)}) exceeds payment amount (৳${payAmtNum.toFixed(2)}).`);
                        return;
                      }
                      setPaySaving(true);
                      setPayNetErr('');
                      const pType = isSup ? 'supplier' : 'customer';
                      try {
                        const payload: Record<string, unknown> = {
                          client_request_id: payReqId,
                          payment_type: allocMode === 'onacct' ? 'advance' : 'due_payment',
                          amount: Number(payForm.amount),
                          account_id: Number(payForm.account_id),
                          paid_at: payForm.paid_at.replace('T', ' '),
                          note: payForm.note,
                        };
                        if (allocMode === 'fifo') {
                          payload.auto_fifo = true;
                        } else if (allocMode === 'against' && draftAllocList.length > 0) {
                          payload.allocations = draftAllocList.map((x) => ({ memo_id: x.memo_id, amount: x.amount }));
                        }
                        const saved = await api<{
                          id: number;
                          deduplicated?: boolean;
                          allocations?: { memo_no: string; amount: number }[];
                        }>(`/api/parties/${pType}/${ledgerParty.id}/payments`, {
                          method: 'POST',
                          body: JSON.stringify(payload),
                        });
                        await refreshLedger(ledgerParty.id);
                        const linkedStr = saved.deduplicated
                          ? 'Already recorded — duplicate prevented!'
                          : saved.allocations?.length
                          ? `Linked to ${saved.allocations.map((a) => `${a.memo_no} (৳${a.amount.toFixed(0)})`).join(', ')}.`
                          : 'Saved as Advance / On Account.';
                        setPayNotice(`Payment ৳${Number(payForm.amount).toFixed(2)} saved. ${linkedStr}`);
                        setPayForm((pf) => ({ ...pf, amount: '', note: '' }));
                        setDraftAllocs({});
                        setPayReqId(makePayReqId());
                      } catch (err) {
                        if (isNetworkError(err)) {
                          setPayNetErr(err instanceof Error ? err.message : 'Network issue — safe to Retry Save (duplicate prevented).');
                        } else {
                          alert(err instanceof Error ? err.message : 'Payment failed');
                        }
                      } finally {
                        setPaySaving(false);
                      }
                    }}
                    className="rounded-2xl border border-indigo-200/80 bg-[#f8f9fe] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        {isSup ? 'Record Payment to Supplier' : 'Receive Payment / Advance from Customer'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPayDrawer(false);
                          setPayForm((pf) => ({ ...pf, amount: '', note: '' }));
                          setDraftAllocs({});
                          setPayNetErr('');
                        }}
                        className="text-[11px] font-semibold text-rose-500 hover:text-rose-700"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-slate-500">Amount (৳) *</label>
                          {currentDue > 0.01 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayForm((pf) => ({ ...pf, amount: Number(currentDue).toFixed(2) }));
                                setPayReqId(makePayReqId());
                              }}
                              className="text-[10px] font-bold text-indigo-600 hover:underline"
                            >
                              Full Due
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          placeholder="0.00"
                          value={payForm.amount}
                          onChange={(e) => {
                            setPayForm({ ...payForm, amount: e.target.value });
                            setPayReqId(makePayReqId());
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-[#eceef5] bg-white text-sm font-bold text-slate-900 focus:border-indigo-400 focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
                        <select
                          value={payForm.account_id}
                          onChange={(e) => setPayForm({ ...payForm, account_id: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-xl border border-[#eceef5] bg-white text-sm"
                        >
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date &amp; Time</label>
                        <input
                          type="datetime-local"
                          value={payForm.paid_at}
                          onChange={(e) => setPayForm({ ...payForm, paid_at: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-xl border border-[#eceef5] bg-white text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          disabled={paySaving}
                          className="w-full px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20"
                        >
                          {paySaving ? '...' : payNetErr ? 'Retry' : 'Save'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="inline-flex rounded-xl bg-white border border-[#eceef5] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setAllocMode('fifo')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition ${
                            allocMode === 'fifo' ? 'bg-indigo-500 text-white' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <Zap className="w-3 h-3" /> Auto (Oldest)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllocMode('against')}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                            allocMode === 'against' ? 'bg-indigo-500 text-white' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          Pick Memo
                        </button>
                        <button
                          type="button"
                          onClick={() => { setAllocMode('onacct'); setDraftAllocs({}); }}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                            allocMode === 'onacct' ? 'bg-indigo-500 text-white' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          Advance
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Note (optional)..."
                        value={payForm.note}
                        onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                        className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-[#eceef5] bg-white text-xs"
                      />
                    </div>

                    {allocMode === 'fifo' && payAmtNum > 0 && (
                      <div className="text-xs text-slate-600 bg-white border border-[#eceef5] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {draftAllocList.length > 0 ? (
                            <>
                              Auto-applies to:{' '}
                              {draftAllocList.map((a, idx) => (
                                <span key={a.memo_id} className="font-bold text-indigo-600">
                                  {idx > 0 ? ', ' : ''}
                                  {a.memo_no} (৳{a.amount.toFixed(0)})
                                </span>
                              ))}
                            </>
                          ) : (
                            <span className="text-slate-400">No unpaid memos — will be saved as Advance.</span>
                          )}
                        </span>
                        {draftUnalloc > 0.005 && (
                          <span className="text-amber-600 font-semibold">+৳{draftUnalloc.toFixed(2)} Advance</span>
                        )}
                      </div>
                    )}

                    {allocMode === 'against' && (
                      <div className="bg-white rounded-xl border border-[#eceef5] overflow-hidden">
                        {openMemos.length > 0 ? (
                          <>
                            <div className="divide-y divide-[#f5f6fa] max-h-44 overflow-y-auto">
                              {openMemos.map((m) => {
                                const rem = Number(m.bill_due ?? m.due_amount ?? 0);
                                return (
                                  <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-[#f8f9fc]">
                                    <div className="min-w-0">
                                      <span className="font-bold text-slate-800">{m.memo_no}</span>
                                      <span className="text-slate-400 ml-2">{m.date}</span>
                                      <span className="text-rose-600 font-semibold ml-2">Due ৳{rem.toFixed(2)}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max={rem}
                                        placeholder="0"
                                        value={draftAllocs[m.id] ?? ''}
                                        onChange={(e) => {
                                          const next = { ...draftAllocs, [m.id]: e.target.value };
                                          setDraftAllocs(next);
                                          const sum = Object.values(next).reduce((s, v) => s + Math.max(0, Number(v || 0)), 0);
                                          if (sum > Number(payForm.amount || 0)) {
                                            setPayForm((pf) => ({ ...pf, amount: sum.toFixed(2) }));
                                          }
                                        }}
                                        className="w-24 px-2 py-1 text-right rounded-lg border border-[#eceef5] text-xs font-semibold tabular-nums"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDraftAllocs({ [m.id]: rem.toFixed(2) });
                                          setPayForm((pf) => ({ ...pf, amount: rem.toFixed(2) }));
                                        }}
                                        className="px-2 py-1 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-600 text-[11px] font-semibold"
                                      >
                                        Full
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="bg-[#f8f9fc] px-3 py-1.5 border-t border-[#f1f3f9] flex justify-between text-[11px] text-slate-500 tabular-nums">
                              <span>Selected: <b className="text-slate-800">৳{draftAllocSum.toFixed(2)}</b></span>
                              <span className={draftUnalloc < -0.01 ? 'text-rose-600 font-semibold' : ''}>
                                {draftUnalloc < -0.01 ? `Exceeds amount by ৳${Math.abs(draftUnalloc).toFixed(2)}` : `Remaining On Account: ৳${Math.max(0, draftUnalloc).toFixed(2)}`}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="px-3 py-3 text-center text-xs text-slate-400">All memos are already paid.</div>
                        )}
                      </div>
                    )}
                  </form>
                )}

                {/* Retroactive Payment Linker */}
                {assigningPay && (() => {
                  const ownByMemo = new Map<number, number>();
                  for (const a of assigningPay.allocations || []) ownByMemo.set(a.memo_id, Number(a.amount || 0));
                  const candidateMemos = memos
                    .filter((m) => Number(m.bill_due ?? m.due_amount ?? 0) + (ownByMemo.get(m.id) || 0) > 0.005)
                    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || a.id - b.id);
                  const assignAmt = Number(assigningPay.amount || 0);
                  const assignList = Object.entries(assignDraft)
                    .map(([mid, val]) => ({ memo_id: Number(mid), amount: Math.round(Number(val || 0) * 100) / 100 }))
                    .filter((x) => x.memo_id > 0 && x.amount > 0);
                  const assignSum = Math.round(assignList.reduce((s, x) => s + x.amount, 0) * 100) / 100;

                  return (
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-800">
                          Link Payment ৳{assignAmt.toFixed(2)} <span className="text-slate-400 font-normal">({assigningPay.paid_at})</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAssignDraft(computeFifoDraft(assignAmt, memos, assigningPay.allocations))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#eceef5] text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                          >
                            <Zap className="w-3 h-3 text-amber-500" /> Auto Oldest
                          </button>
                          <button type="button" onClick={() => setAssigningPay(null)} className="text-xs text-slate-500 hover:text-slate-800">
                            Cancel
                          </button>
                        </div>
                      </div>
                      <div className="bg-white rounded-xl border border-[#eceef5] divide-y divide-[#f5f6fa] max-h-40 overflow-y-auto">
                        {candidateMemos.map((m) => {
                          const avail = Math.round(((m.bill_due ?? m.due_amount ?? 0) + (ownByMemo.get(m.id) || 0)) * 100) / 100;
                          return (
                            <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-bold text-slate-800">{m.memo_no}</span>
                                <span className="text-slate-400 ml-2">{m.date}</span>
                                <span className="text-rose-600 ml-2 font-medium">Due ৳{avail.toFixed(2)}</span>
                              </div>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={avail}
                                placeholder="0"
                                value={assignDraft[m.id] ?? ''}
                                onChange={(e) => setAssignDraft({ ...assignDraft, [m.id]: e.target.value })}
                                className="w-24 px-2 py-1 text-right rounded-lg border border-[#eceef5] font-semibold tabular-nums"
                              />
                            </div>
                          );
                        })}
                        {candidateMemos.length === 0 && (
                          <div className="px-3 py-3 text-center text-xs text-slate-400">No open memos available.</div>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 tabular-nums">
                          Linked: <b className={assignSum > assignAmt + 0.01 ? 'text-rose-600' : 'text-slate-900'}>৳{assignSum.toFixed(2)}</b> / ৳{assignAmt.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          disabled={assignSaving || assignSum > assignAmt + 0.01}
                          onClick={async () => {
                            if (assignSaving) return;
                            setAssignSaving(true);
                            const pType = isSup ? 'supplier' : 'customer';
                            try {
                              await api(`/api/parties/${pType}/${ledgerParty.id}/payments/${assigningPay.id}/allocate`, {
                                method: 'POST',
                                body: JSON.stringify({ allocations: assignList }),
                              });
                              await refreshLedger(ledgerParty.id);
                              setPayNotice(`Linked ৳${assignSum.toFixed(2)} to memo(s).`);
                              setAssigningPay(null);
                            } catch (err) {
                              alert(err instanceof Error ? err.message : 'Failed to link payment');
                            } finally {
                              setAssignSaving(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold disabled:opacity-40"
                        >
                          {assignSaving ? 'Saving...' : 'Save Link'}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Full Transaction Record Section */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1">
                      <button
                        type="button"
                        onClick={() => { setLedgerTab('all'); setLedgerPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          ledgerTab === 'all' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        All Transactions ({unifiedAll.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => { setLedgerTab('memos'); setLedgerPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          ledgerTab === 'memos' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Memos ({memos.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => { setLedgerTab('history'); setLedgerPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                          ledgerTab === 'history' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <span>Payments ({payments.length})</span>
                        {unlinkedCount > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            {unlinkedCount}
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {ledgerTab === 'memos' && memos.length > 0 && (
                        <div className="inline-flex rounded-lg bg-[#f8f9fc] border border-[#eceef5] p-0.5 text-[11px]">
                          {(['all', 'open', 'paid'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => { setMemoStatusFilter(st); setLedgerPage(1); }}
                              className={`px-2.5 py-1 rounded-md font-semibold capitalize transition ${
                                memoStatusFilter === st ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {st === 'open' ? `Unpaid (${openMemos.length})` : st === 'paid' ? 'Paid' : 'All'}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Search memo, note, date..."
                          value={ledgerSearch}
                          onChange={(e) => { setLedgerSearch(e.target.value); setLedgerPage(1); }}
                          className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs w-48 focus:outline-none focus:bg-white focus:border-indigo-400"
                        />
                      </div>
                    </div>
                  </div>

                  {ledgerLoading ? (
                    <div className="border border-[#eef0f6] rounded-2xl py-12 text-center text-xs text-slate-400">
                      Loading Khata ledger...
                    </div>
                  ) : ledgerTab === 'all' ? (
                    <div className="border border-[#eef0f6] rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                            <tr>
                              <th className="px-3.5 py-2.5">Date</th>
                              <th className="px-3 py-2.5">Type</th>
                              <th className="px-3 py-2.5">Memo / Account</th>
                              <th className="px-3 py-2.5">Details</th>
                              <th className="px-3 py-2.5 text-right">{isSup ? 'Purchased (+)' : 'Sales (+)'}</th>
                              <th className="px-3 py-2.5 text-right">{isSup ? 'Paid (−)' : 'Received (−)'}</th>
                              <th className="px-3.5 py-2.5 text-right">Balance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                            {pagedUnified.map((r) => (
                              <tr key={r.key} className="hover:bg-[#f8f9fc]">
                                <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">{r.date}</td>
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                      r.kind === 'memo'
                                        ? 'bg-indigo-50 text-indigo-600'
                                        : r.kind === 'commission'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : r.kind === 'payment'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : r.kind === 'return'
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {r.kind === 'memo'
                                      ? isSup ? 'Purchase' : 'Sale'
                                      : r.kind === 'commission'
                                      ? 'COMMISSION'
                                      : r.kind === 'payment'
                                      ? 'Payment'
                                      : r.kind === 'return'
                                      ? 'Return'
                                      : 'Opening'}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <span className="font-bold text-slate-800">{r.ref}</span>
                                  {r.status && (
                                    <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold capitalize ${statusBadgeCls(r.status)}`}>
                                      {r.status}
                                    </span>
                                  )}
                                  {typeof r.profit === 'number' && !isSup && (
                                    <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${r.profit >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>
                                      P: {r.profit < 0 ? `−${money(Math.abs(r.profit))}` : money(r.profit)}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-slate-500 max-w-[240px]">
                                  <div className="truncate" title={r.detail}>{r.detail}</div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                                  {r.billed > 0 ? money(r.billed) : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-emerald-600 whitespace-nowrap">
                                  {r.paid > 0 ? money(r.paid) : '—'}
                                </td>
                                <td
                                  className={`px-3.5 py-2.5 text-right font-bold whitespace-nowrap ${
                                    r.runningBalance > 0.005
                                      ? 'text-rose-600'
                                      : r.runningBalance < -0.005
                                      ? 'text-indigo-600'
                                      : 'text-emerald-600'
                                  }`}
                                >
                                  {r.runningBalance < -0.005 ? `Adv ${money(Math.abs(r.runningBalance))}` : money(r.runningBalance)}
                                </td>
                              </tr>
                            ))}
                            {pagedUnified.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                                  No transactions found.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : ledgerTab === 'memos' ? (
                    <div className="border border-[#eef0f6] rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                            <tr>
                              <th className="px-3.5 py-2.5">Memo</th>
                              <th className="px-3.5 py-2.5 text-right">Bill</th>
                              <th className="px-3.5 py-2.5 text-right">Paid</th>
                              <th className="px-3.5 py-2.5 text-right">Due</th>
                              {showProfitCard && <th className="px-3.5 py-2.5 text-right">Profit</th>}
                              <th className="px-3.5 py-2.5 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                            {pagedMemos.map((m) => {
                              const later = Number(m.later_paid ?? 0);
                              const totPaid = Number(m.total_paid ?? m.paid_amount ?? 0);
                              const billDue = Number(m.bill_due ?? m.due_amount ?? 0);
                              const st = m.payment_status || (billDue <= 0.005 ? 'paid' : totPaid > 0 ? 'partial' : 'unpaid');
                              return (
                                <tr key={m.id} className="hover:bg-[#f8f9fc]">
                                  <td className="px-3.5 py-2.5">
                                    <div className="font-bold text-indigo-600">{m.memo_no}</div>
                                    <div className="text-[11px] text-slate-400">{m.date}</div>
                                  </td>
                                  <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium">{money(Number(m.total_amount))}</td>
                                  <td className="px-3.5 py-2.5 text-right text-emerald-600">
                                    <div className="font-semibold">{money(totPaid)}</div>
                                    {later > 0 && <div className="text-[10px] text-slate-400">+{money(later)} later</div>}
                                  </td>
                                  <td className={`px-3.5 py-2.5 text-right font-bold ${billDue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                                    {money(billDue)}
                                  </td>
                                  {showProfitCard && (
                                    <td className={`px-3.5 py-2.5 text-right font-semibold ${Number(m.total_profit ?? 0) >= 0 ? 'text-indigo-600' : 'text-rose-600'}`}>
                                      {Number(m.total_profit ?? 0) < 0
                                        ? `−${money(Math.abs(Number(m.total_profit ?? 0)))}`
                                        : money(Number(m.total_profit ?? 0))}
                                    </td>
                                  )}
                                  <td className="px-3.5 py-2.5 text-right">
                                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold capitalize ${statusBadgeCls(st)}`}>
                                      {st}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                            {pagedMemos.length === 0 && (
                              <tr>
                                <td colSpan={showProfitCard ? 6 : 5} className="px-3.5 py-8 text-center text-slate-400">
                                  No memos match this filter.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-[#eef0f6] rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                            <tr>
                              <th className="px-3.5 py-2.5">Date</th>
                              <th className="px-3.5 py-2.5">Memo Link</th>
                              <th className="px-3.5 py-2.5">Account</th>
                              <th className="px-3.5 py-2.5 text-right">Amount</th>
                              <th className="px-3.5 py-2.5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                            {pagedPayments.map((pay) => {
                              const isCommission = pay.memo_type === 'commission';
                              const isStandalone = pay.payment_type !== 'cash_paid' && pay.memo_type !== 'return' && !isCommission;
                              const allocs = pay.allocations || [];
                              return (
                                <tr key={pay.id} className={`hover:bg-[#f8f9fc] ${isCommission ? 'bg-emerald-50/35' : ''}`}>
                                  <td className="px-3.5 py-2.5">
                                    <div className="text-slate-700 font-medium flex items-center gap-1.5">
                                      <span>{pay.paid_at}</span>
                                      {isCommission && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold uppercase">
                                          Commission
                                        </span>
                                      )}
                                    </div>
                                    {pay.note && <div className="text-[11px] text-slate-400 truncate max-w-[180px]" title={pay.note}>{pay.note}</div>}
                                  </td>
                                  <td className="px-3.5 py-2.5">
                                    {isCommission ? (
                                      <span className="text-emerald-700 font-semibold">{pay.memo_no || 'Commission Credit'}</span>
                                    ) : allocs.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {allocs.map((a) => (
                                          <span key={a.id} className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 text-[11px] font-semibold">
                                            {a.memo_no} · {money(Number(a.amount))}
                                          </span>
                                        ))}
                                      </div>
                                    ) : pay.memo_no ? (
                                      <span className="text-slate-600">
                                        {pay.memo_no} <span className="text-slate-400">({pay.memo_type === 'return' ? 'Return' : 'At memo'})</span>
                                      </span>
                                    ) : (
                                      <span className="text-amber-600 font-medium">Unlinked</span>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-slate-500">{isCommission ? 'Due Credit' : pay.account_name || 'Cash'}</td>
                                  <td className="px-3.5 py-2.5 text-right font-bold text-slate-900">
                                    {money(Number(pay.amount))}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap space-x-1">
                                    {isStandalone && canEditParty && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAssigningPay(pay);
                                          const init: Record<number, string> = {};
                                          for (const a of allocs) init[a.memo_id] = Number(a.amount).toFixed(2);
                                          setAssignDraft(init);
                                        }}
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                          allocs.length === 0
                                            ? 'bg-indigo-500 text-white hover:bg-indigo-600'
                                            : 'text-indigo-600 hover:bg-indigo-50'
                                        }`}
                                      >
                                        <Link2 className="w-3 h-3" /> {allocs.length === 0 ? 'Assign' : 'Edit'}
                                      </button>
                                    )}
                                    {isStandalone && isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReversePay(pay);
                                          setReverseReason(CANCEL_PAY_REASONS[0]);
                                          setReverseConfirm('');
                                        }}
                                        title="Cancel & Reverse Payment"
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold transition"
                                      >
                                        <XCircle className="w-3 h-3" /> Cancel
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                            {pagedPayments.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-3.5 py-8 text-center text-slate-400">No payments yet.</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* 10-Row Pagination Footer for Transaction Record */}
                  {!ledgerLoading && activeListLen > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                      <div className="flex items-center gap-2">
                        <span>Rows</span>
                        <select
                          value={ledgerPerPage}
                          onChange={(e) => { setLedgerPerPage(Number(e.target.value)); setLedgerPage(1); }}
                          className="px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs"
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                        </select>
                        <span>
                          Showing {(safeLedgerPage - 1) * ledgerPerPage + 1}–{Math.min(safeLedgerPage * ledgerPerPage, activeListLen)} of {activeListLen}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeLedgerPage <= 1}
                          onClick={() => setLedgerPage(Math.max(1, safeLedgerPage - 1))}
                          className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold hover:bg-[#f8f9fc]"
                        >
                          Prev
                        </button>
                        <span className="px-2 font-semibold text-slate-700 tabular-nums">
                          {safeLedgerPage} / {ledgerTotalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeLedgerPage >= ledgerTotalPages}
                          onClick={() => setLedgerPage(Math.min(ledgerTotalPages, safeLedgerPage + 1))}
                          className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 font-semibold hover:bg-[#f8f9fc]"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Admin-only Safe Reverse Khata Payment Modal */}
      {reversePay && ledgerParty && (() => {
        const payDate = String(reversePay.paid_at || '').slice(0, 10);
        const isPastDate = payDate < new Date().toISOString().slice(0, 10);
        const canConfirm = !isPastDate || reverseConfirm.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/45 z-[60] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Cancel Khata Payment?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ledgerParty.name} · <b>৳{Number(reversePay.amount).toFixed(2)}</b> ({reversePay.paid_at})
                  </p>
                </div>
                <button type="button" disabled={reverseBusy} onClick={() => setReversePay(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-40">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="font-bold">What will be reversed:</div>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  <li>Any memo allocations linked to this payment will be unlinked cleanly.</li>
                  <li>{tab === 'suppliers' ? 'Supplier payable due' : 'Customer receivable due'} and Cash Book balance will be restored automatically.</li>
                </ul>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reason *</label>
                <select value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} className={inputCls}>
                  {CANCEL_PAY_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              {isPastDate && (
                <div>
                  <label className="block text-[11px] font-semibold text-rose-600 mb-1">
                    Past-date payment — type <b>CONFIRM</b> to unlock
                  </label>
                  <input
                    type="text"
                    placeholder="Type CONFIRM"
                    value={reverseConfirm}
                    onChange={(e) => setReverseConfirm(e.target.value)}
                    className={inputCls}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={reverseBusy} onClick={() => setReversePay(null)} className="px-4 py-2 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                  Keep Payment
                </button>
                <button
                  type="button"
                  disabled={!canConfirm || reverseBusy}
                  onClick={handleConfirmReversePayment}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {reverseBusy ? 'Reversing...' : 'Yes, Cancel Payment'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      </>
      )}
      <UniversalShareModal target={shareModalTarget} onClose={() => setShareModalTarget(null)} />
    </div>
  );
}
