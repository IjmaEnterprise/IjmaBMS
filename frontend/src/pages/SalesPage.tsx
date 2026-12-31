import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { RefreshCw, Plus, Trash2, Printer, Save, XCircle, UserPlus, Edit2, Eye, EyeOff, ChevronDown, ChevronRight, FileText, Banknote, CheckCircle2, AlertTriangle, Wallet, WifiOff, Share2, Lock } from 'lucide-react';
import UniversalShareModal, { type ShareTarget } from '../components/UniversalShareModal';
import { api, isNetworkError } from '../api';
import { useAuth } from '../AuthContext';
import ProductSearchSelect from '../components/ProductSearchSelect';
import PartySearchSelect from '../components/PartySearchSelect';
import ReferrerSearchSelect, { type SearchableReferrer } from '../components/ReferrerSearchSelect';
import { formatCoilStock, formatStockQty, isCoilUnit } from '../lib/units';
import NumInput from '../components/NumInput';

interface VariantOption {
  id: number;
  product_en: string;
  variant_en: string;
  unit: string;
  cost_wac?: number;
  sale_price: number;
  stock_qty: number;
  gift_stock_qty?: number;
  discount_pct: number | null;
  batches?: Array<{ unit_cost: number; qty_remaining: number; batch_date: string }>;
}

interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string;
  current_due: number;
}

interface Account {
  id: number;
  name: string;
}

interface SaleRow {
  id: number;
  memo_no: string;
  date: string;
  customer_display_name: string | null;
  customer_name: string;
  net_total: number;
  paid_amount: number;
  paid_at_memo?: number;
  later_paid?: number;
  total_paid?: number;
  bill_due?: number;
  payment_status?: 'paid' | 'partial' | 'unpaid';
  closing_balance: number;
  total_profit?: number;
}

interface LinkedPaymentItem {
  allocation_id: number;
  payment_id: number;
  paid_at: string;
  payment_type: string;
  account_name: string;
  amount: number;
  note: string;
}

interface SaleDraftRow {
  id: number;
  draft_no: string;
  title: string;
  date: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  reference: string;
  referrer_id?: number | null;
  less_commission: number;
  delivery_cost: number;
  paid_amount: number;
  account_id: number | null;
  notes: string;
  subtotal: number;
  net_total: number;
  items_count: number;
  items: Array<{ variant_id: number; qty: number; unit_price: number; discount_pct: number; sell_unit?: string }>;
  updated_at: string;
}

interface CashCounterRow {
  id: number;
  date: string;
  logged_time: string;
  variant_id: number;
  product_label: string;
  sell_unit: string;
  sell_qty: number;
  sell_price: number;
  discount_pct: number;
  line_total: number;
  note: string;
}

interface CashCounterData {
  date: string;
  open_items: CashCounterRow[];
  open_count: number;
  open_total: number;
  unclosed_dates: Array<{ date: string; count: number; total: number }>;
  closed_memos: Array<{ sale_id: number; memo_no: string; net_total: number; date: string; entries_count: number }>;
}

interface Line {
  variant_id: string;
  qty: number;
  unit_price: number;
  discount_pct: number;
  sell_unit?: 'Coil' | 'Goj' | 'Meter';
  selected?: boolean;
}

const emptyLine = (): Line => ({ variant_id: '', qty: 0, unit_price: 0, discount_pct: 0, sell_unit: 'Coil', selected: false });

const UNSAVED_SALE_KEY = 'ijma_sales_unsaved_v1';
const DELETE_SALE_REASONS = ['Wrong entry', 'Duplicate memo', 'Customer cancelled', 'Other'];
const makeClientRequestId = () => `sale-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

interface LocalUnsavedSale {
  savedAt: string;
  clientRequestId: string;
  date: string;
  customerId: string;
  customerName: string;
  phone: string;
  address: string;
  reference: string;
  referrerId: string;
  deliveryCost: string;
  lessCommission: string;
  paidAmount: string;
  accountId: string;
  notes: string;
  lines: Line[];
}

export default function SalesPage() {
  const { user, can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const [searchParams] = useSearchParams();
  const [hideProfitLocal, setHideProfitLocal] = useState(false);
  const canSeeProfit = can('view_profit');
  const canSeeCost = can('view_cost') && !privacyMode;
  const canEditPrice = can('edit_price_margin');
  const canDiscount = can('manage_discount');
  const canEditDelete = can('edit_delete_records');
  const canShareLinks = can('share_links');
  const showProfit = canSeeProfit && !hideProfitLocal && !privacyMode;

  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [referrers, setReferrers] = useState<SearchableReferrer[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [history, setHistory] = useState<SaleRow[]>([]);

  const [memoNo, setMemoNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [referrerId, setReferrerId] = useState('');
  const [showNewRef, setShowNewRef] = useState(false);
  const [newRef, setNewRef] = useState({ name: '', type: 'Electrician', phone: '', address: '', id_number: '' });
  const [previousDue, setPreviousDue] = useState(0);

  const [lines, setLines] = useState<Line[]>(Array.from({ length: 5 }, emptyLine));
  const [deliveryCost, setDeliveryCost] = useState('0');
  const [lessCommission, setLessCommission] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [accountId, setAccountId] = useState('1');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [clientRequestId, setClientRequestId] = useState(makeClientRequestId);
  const [memoNoManual, setMemoNoManual] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [saveNetworkErr, setSaveNetworkErr] = useState('');
  const [pendingLocalRestore, setPendingLocalRestore] = useState<LocalUnsavedSale | null>(null);
  const [showDeleteSale, setShowDeleteSale] = useState(false);
  const [deleteSaleReason, setDeleteSaleReason] = useState(DELETE_SALE_REASONS[0]);
  const [deleteSaleConfirm, setDeleteSaleConfirm] = useState('');
  const [deleteSaleBusy, setDeleteSaleBusy] = useState(false);
  const [marginPct, setMarginPct] = useState(10);
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [preventNegativeStock, setPreventNegativeStock] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editOrigQtyByVariant, setEditOrigQtyByVariant] = useState<Record<number, number>>({});
  const initialSalesTab = searchParams.get('tab');
  const [salesTab, setSalesTab] = useState<'memo' | 'counter' | 'drafts'>(
    initialSalesTab === 'counter' || initialSalesTab === 'drafts' ? initialSalesTab : 'memo'
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'counter' || t === 'drafts' || t === 'memo') setSalesTab(t);
  }, [searchParams]);
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);
  const [editingDraftNo, setEditingDraftNo] = useState('');
  const [drafts, setDrafts] = useState<SaleDraftRow[]>([]);
  const [counterDate, setCounterDate] = useState(new Date().toISOString().slice(0, 10));
  const [counterData, setCounterData] = useState<CashCounterData | null>(null);
  const [counterCloseAcc, setCounterCloseAcc] = useState('1');
  const [counterClosing, setCounterClosing] = useState(false);
  const [counterAdding, setCounterAdding] = useState(false);
  const [qEntry, setQEntry] = useState({
    variant_id: '',
    sell_unit: 'Pcs',
    sell_qty: '1',
    sell_price: '',
    note: '',
  });
  const [editLinkedPayments, setEditLinkedPayments] = useState<LinkedPaymentItem[]>([]);
  const [showPayHist, setShowPayHist] = useState(false);
  const [showQuickPay, setShowQuickPay] = useState(false);
  const [quickPaySaving, setQuickPaySaving] = useState(false);
  const [quickPay, setQuickPay] = useState({
    amount: '',
    account_id: '1',
    paid_at: new Date().toISOString().slice(0, 16),
    note: '',
  });
  const [viewSale, setViewSale] = useState<{
    sale: SaleRow & { subtotal?: number; less_commission?: number; delivery_cost?: number; previous_balance?: number; total_receivable?: number; notes?: string };
    items: {
      product_en: string;
      variant_en: string;
      qty: number;
      sell_unit?: string;
      unit?: string;
      unit_price: number;
      line_total: number;
      display_qty?: number;
      display_unit?: string;
      display_price?: number;
    }[];
    linked_payments?: LinkedPaymentItem[];
    goj_per_coil?: number;
  } | null>(null);
  const [showNewCust, setShowNewCust] = useState(false);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [newCust, setNewCust] = useState({
    type: 'Customer',
    name: '',
    phone: '',
    address: '',
    route: '',
    opening_due: '0',
  });

  const [histSearch, setHistSearch] = useState('');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histCustomer, setHistCustomer] = useState('');
  const [histPage, setHistPage] = useState(1);
  const [histPerPage, setHistPerPage] = useState(10);

  const loadCounter = (targetDate = counterDate) => {
    api<CashCounterData>(`/api/sales/cash-counter?date=${targetDate}`)
      .then(setCounterData)
      .catch(() => {});
  };

  const loadDrafts = () => {
    api<{ items: SaleDraftRow[] }>('/api/sales/drafts')
      .then((r) => setDrafts(r.items || []))
      .catch(() => {});
  };

  const load = (includeCounter = true) => {
    const tasks: Promise<unknown>[] = [
      api<{ memo_no: string }>('/api/sales/next-memo-no').then((r) => setMemoNo(r.memo_no)).catch(() => {}),
      api<{ items: VariantOption[] }>('/api/catalog/variants').then((r) => setVariants(r.items)).catch(() => {}),
      api<{ items: Customer[] }>('/api/parties/customers').then((r) => setCustomers(r.items)).catch(() => {}),
      api<{ items: SearchableReferrer[] }>('/api/referrers').then((r) => setReferrers(r.items || [])).catch(() => {}),
      api<{ accounts: Account[] }>('/api/settings/accounts').then((r) => setAccounts(r.accounts)).catch(() => {}),
      api<{ items: SaleRow[] }>('/api/sales').then((r) => setHistory(r.items)).catch(() => {}),
      api<{ settings: Record<string, string> }>('/api/settings').then((r) => {
        if (r.settings.default_margin_pct) setMarginPct(Number(r.settings.default_margin_pct));
        if (r.settings.cable_goj_per_coil) setGojPerCoil(Number(r.settings.cable_goj_per_coil));
        setPreventNegativeStock(r.settings.prevent_negative_stock !== '0');
      }).catch(() => {}),
      api<{ items: SaleDraftRow[] }>('/api/sales/drafts').then((r) => setDrafts(r.items || [])).catch(() => {}),
    ];
    if (includeCounter) {
      tasks.push(
        api<CashCounterData>(`/api/sales/cash-counter?date=${counterDate}`)
          .then(setCounterData)
          .catch(() => {})
      );
    }
    Promise.all(tasks).finally(() => setLoading(false));
  };

  useEffect(() => {
    load(false);
    // Check if an unsaved memo was locally backed up (e.g. after internet drop or browser refresh)
    try {
      const raw = localStorage.getItem(UNSAVED_SALE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalUnsavedSale;
        if (parsed && Array.isArray(parsed.lines) && parsed.lines.some((l) => l.variant_id && l.qty > 0)) {
          setPendingLocalRestore(parsed);
        }
      }
    } catch {
      // ignore invalid storage
    }
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auto-backup unsaved NEW memo locally on every change so power/internet/refresh never loses work
  useEffect(() => {
    if (editingId) return;
    const hasItems = lines.some((l) => l.variant_id && l.qty > 0);
    if (!hasItems) return;
    try {
      const snapshot: LocalUnsavedSale = {
        savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        clientRequestId,
        date,
        customerId,
        customerName,
        phone,
        address,
        reference,
        referrerId,
        deliveryCost,
        lessCommission,
        paidAmount,
        accountId,
        notes,
        lines,
      };
      localStorage.setItem(UNSAVED_SALE_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore storage quota errors
    }
  }, [editingId, clientRequestId, date, customerId, customerName, phone, address, reference, referrerId, deliveryCost, lessCommission, paidAmount, accountId, notes, lines]);

  useEffect(() => {
    loadCounter(counterDate);
  }, [counterDate]);

  // Dynamically fetch chronological Previous Due whenever Customer, Sale Date, or Edit target changes
  useEffect(() => {
    if (!customerId) {
      setPreviousDue(0);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      type: 'customer',
      party_id: customerId,
      date: date || new Date().toISOString().slice(0, 10),
    });
    if (editingId) qs.set('exclude_id', String(editingId));
    api<{ previous_due: number }>(`/api/parties/previous-due?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setPreviousDue(Number(res.previous_due || 0));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customerId, date, editingId]);

  const getUnitFactor = (u?: string) => (u === 'Goj' ? gojPerCoil : u === 'Meter' ? 100 : 1);

  const handleCustomerChange = (id: string) => {
    setCustomerId(id);
    const c = customers.find((x) => x.id === Number(id));
    if (c) {
      setCustomerName(c.name);
      setPhone(c.phone || '');
      setAddress(c.address || '');
    } else {
      setPreviousDue(0);
    }
  };

  const updateLine = (idx: number, patch: Partial<Line>) => {
    setLines((prev) => {
      const updated = prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.variant_id === '') {
          next.qty = 0;
          next.unit_price = 0;
          next.discount_pct = 0;
          next.sell_unit = undefined;
        } else if (patch.variant_id) {
          const v = variants.find((x) => x.id === Number(patch.variant_id));
          if (v) {
            const cost = v.cost_wac ?? 0;
            next.sell_unit = isCoilUnit(v.unit) ? 'Coil' : undefined;
            next.unit_price = Number((v.sale_price && v.sale_price > 0 ? v.sale_price : cost * (1 + marginPct / 100)).toFixed(2));
            next.discount_pct = 0;
            if (next.qty === 0) next.qty = 1;
          }
        }
        if (patch.sell_unit && next.variant_id) {
          const v = variants.find((x) => x.id === Number(next.variant_id));
          if (v && isCoilUnit(v.unit)) {
            const cost = v.cost_wac ?? 0;
            const coilPrice = v.sale_price && v.sale_price > 0 ? v.sale_price : cost * (1 + marginPct / 100);
            const factor = getUnitFactor(patch.sell_unit);
            next.unit_price = Number((coilPrice / factor).toFixed(2));
          }
        }
        return next;
      });
      // Auto-append a fresh blank row when a product is selected in the last row
      if (patch.variant_id && idx === prev.length - 1) {
        return [...updated, emptyLine()];
      }
      return updated;
    });
  };

  const subtotal = lines.reduce((s, l) => (l.variant_id && l.qty > 0 ? s + l.qty * l.unit_price * (1 - l.discount_pct / 100) : s), 0);
  const delCost = Number(deliveryCost || 0);
  const less = Number(lessCommission || 0);
  const paid = Number(paidAmount || 0);
  const netBill = Math.max(0, subtotal + delCost - less);
  const laterPaidRaw = editingId
    ? Math.round(editLinkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100
    : 0;
  const maxLaterApplicable = Math.max(0, Math.round((netBill - paid) * 100) / 100);
  const effectiveLaterPaid = Math.min(laterPaidRaw, maxLaterApplicable);
  const excessLaterPaid = Math.max(0, Math.round((laterPaidRaw - maxLaterApplicable) * 100) / 100);
  const totalPaidThisBill = Math.round((paid + effectiveLaterPaid) * 100) / 100;
  const billRemainingDue = Math.max(0, Math.round((netBill - totalPaidThisBill) * 100) / 100);
  const billPayStatus: 'paid' | 'partial' | 'unpaid' =
    netBill <= 0.005 || billRemainingDue <= 0.005 ? 'paid' : totalPaidThisBill > 0.005 ? 'partial' : 'unpaid';
  const totalAmount = subtotal + previousDue + delCost - less;
  const dueAmount = Math.round((totalAmount - totalPaidThisBill) * 100) / 100;

  const totalProfit = lines.reduce((s, l) => {
    if (!l.variant_id || l.qty <= 0) return s;
    const v = variants.find((x) => x.id === Number(l.variant_id));
    const factor = isCoilUnit(v?.unit) ? getUnitFactor(l.sell_unit) : 1;
    const cost = (v?.cost_wac ?? 0) / factor;
    const lineTotal = l.qty * l.unit_price * (1 - l.discount_pct / 100);
    return s + (lineTotal - l.qty * cost);
  }, 0) - less;

  // Real-time stock shortage evaluation across all lines (sums duplicate products + credits back qty when editing)
  const requestedBaseByVariant: Record<number, number> = {};
  for (const l of lines) {
    if (!l.variant_id || l.qty <= 0) continue;
    const vid = Number(l.variant_id);
    const v = variants.find((x) => x.id === vid);
    const factor = isCoilUnit(v?.unit) ? getUnitFactor(l.sell_unit) : 1;
    requestedBaseByVariant[vid] = (requestedBaseByVariant[vid] || 0) + l.qty / (factor || 1);
  }
  const stockShortages: Array<{
    variant_id: number;
    label: string;
    unit: string;
    requestedBase: number;
    availBase: number;
  }> = [];
  for (const [vidStr, reqBase] of Object.entries(requestedBaseByVariant)) {
    const vid = Number(vidStr);
    const v = variants.find((x) => x.id === vid);
    if (!v) continue;
    const availBase = Number(v.stock_qty || 0) + (editingId ? (editOrigQtyByVariant[vid] || 0) : 0);
    if (reqBase > availBase + 1e-4) {
      stockShortages.push({
        variant_id: vid,
        label: `${v.product_en}${v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}`,
        unit: v.unit || 'Pcs',
        requestedBase: reqBase,
        availBase,
      });
    }
  }
  const shortVariantSet = new Set(stockShortages.map((s) => s.variant_id));
  const saveBlockedByStock = preventNegativeStock && stockShortages.length > 0;

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCust.name.trim()) return;
    const endpoint = newCust.type === 'Supplier' ? '/api/parties/suppliers' : '/api/parties/customers';
    const due = Number(newCust.opening_due || 0);
    const res = await api<{ id: number }>(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        name: newCust.name,
        phone: newCust.phone,
        address: newCust.address,
        route: newCust.route,
        opening_due: due,
      }),
    });
    if (newCust.type !== 'Supplier') {
      const list = await api<{ items: Customer[] }>('/api/parties/customers');
      setCustomers(list.items);
      setCustomerId(String(res.id));
      setCustomerName(newCust.name);
      setPhone(newCust.phone);
      setAddress(newCust.address);
      setPreviousDue(due);
    }
    setNewCust({ type: 'Customer', name: '', phone: '', address: '', route: '', opening_due: '0' });
    setShowNewCust(false);
  };

  const clearAll = (refreshNextMemo = true) => {
    setEditingId(null);
    setEditOrigQtyByVariant({});
    setEditingDraftId(null);
    setEditingDraftNo('');
    setEditLinkedPayments([]);
    setShowPayHist(false);
    setShowQuickPay(false);
    setCustomerId('');
    setCustomerName('');
    setPhone('');
    setAddress('');
    setReference('');
    setReferrerId('');
    setPreviousDue(0);
    setLines(Array.from({ length: 5 }, emptyLine));
    setDeliveryCost('0');
    setLessCommission('0');
    setPaidAmount('0');
    setNotes('');
    setSaveNetworkErr('');
    setMemoNoManual(false);
    setClientRequestId(makeClientRequestId());
    try {
      localStorage.removeItem(UNSAVED_SALE_KEY);
    } catch {
      // ignore
    }
    setPendingLocalRestore(null);
    if (refreshNextMemo) {
      api<{ memo_no: string }>('/api/sales/next-memo-no')
        .then((r) => setMemoNo(r.memo_no))
        .catch(() => {});
    }
  };

  const restoreLocalBackup = () => {
    if (!pendingLocalRestore) return;
    const b = pendingLocalRestore;
    setEditingId(null);
    setEditOrigQtyByVariant({});
    setClientRequestId(b.clientRequestId || makeClientRequestId());
    setDate(b.date || new Date().toISOString().slice(0, 10));
    setCustomerId(b.customerId || '');
    setCustomerName(b.customerName || '');
    setPhone(b.phone || '');
    setAddress(b.address || '');
    setReference(b.reference || '');
    setReferrerId(b.referrerId || '');
    setDeliveryCost(b.deliveryCost || '0');
    setLessCommission(b.lessCommission || '0');
    setPaidAmount(b.paidAmount || '0');
    setAccountId(b.accountId || '1');
    setNotes(b.notes || '');
    setLines(b.lines.length > 0 ? b.lines : Array.from({ length: 5 }, emptyLine));
    setPendingLocalRestore(null);
    setSalesTab('memo');
  };

  const startEdit = async (id: number) => {
    try {
      const res = await api<{
        sale: {
          id: number;
          memo_no: string;
          customer_id: number | null;
          customer_name: string;
          customer_phone: string;
          customer_address: string;
          reference: string;
          referrer_id?: number | null;
          date: string;
          less_commission: number;
          delivery_cost: number;
          previous_balance: number;
          paid_amount: number;
          account_id: number | null;
          notes: string;
        };
        items: Array<{
          variant_id: number;
          qty: number;
          unit_price: number;
          discount_pct: number;
          unit?: string;
          sell_unit?: string;
          display_qty?: number;
          display_unit?: string;
          display_price?: number;
        }>;
        linked_payments?: LinkedPaymentItem[];
        goj_per_coil?: number;
      }>(`/api/sales/${id}`);
      if (res.goj_per_coil) setGojPerCoil(res.goj_per_coil);
      const activeGoj = res.goj_per_coil || gojPerCoil;
      const s = res.sale;
      const origMap: Record<number, number> = {};
      for (const it of res.items || []) {
        origMap[it.variant_id] = (origMap[it.variant_id] || 0) + Number(it.qty || 0);
      }
      setEditingId(s.id);
      setEditOrigQtyByVariant(origMap);
      setEditingDraftId(null);
      setEditingDraftNo('');
      setSaveNetworkErr('');
      setMemoNoManual(false);
      setSalesTab('memo');
      setEditLinkedPayments(res.linked_payments || []);
      setShowPayHist(false);
      setShowQuickPay(false);
      setMemoNo(s.memo_no);
      setDate(s.date);
      setCustomerId(s.customer_id ? String(s.customer_id) : '');
      setCustomerName(s.customer_name || '');
      setPhone(s.customer_phone || '');
      setAddress(s.customer_address || '');
      setReference(s.reference || '');
      setReferrerId(s.referrer_id ? String(s.referrer_id) : '');
      setPreviousDue(s.previous_balance || 0);
      setDeliveryCost(String(s.delivery_cost || 0));
      setLessCommission(String(s.less_commission || 0));
      setPaidAmount(String(s.paid_amount || 0));
      setAccountId(s.account_id ? String(s.account_id) : '1');
      setNotes(s.notes || '');
      setLines(
        res.items.length > 0
          ? res.items.map((it) => {
              const unitName = it.display_unit || it.sell_unit;
              const factor =
                isCoilUnit(it.unit) && unitName === 'Goj'
                  ? activeGoj
                  : isCoilUnit(it.unit) && unitName === 'Meter'
                  ? 100
                  : 1;
              const dispQty = it.display_qty !== undefined ? it.display_qty : +(it.qty * factor).toFixed(2);
              const dispPrice = it.display_price !== undefined ? it.display_price : +(it.unit_price / factor).toFixed(2);
              return {
                variant_id: String(it.variant_id),
                qty: dispQty,
                unit_price: dispPrice,
                discount_pct: it.discount_pct,
                sell_unit: isCoilUnit(it.unit) ? ((unitName as 'Coil' | 'Goj' | 'Meter') || 'Coil') : undefined,
              };
            })
          : Array.from({ length: 5 }, emptyLine)
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to load sales memo');
    }
  };

  const openDraftInForm = (d: SaleDraftRow) => {
    setEditingId(null);
    setEditOrigQtyByVariant({});
    setEditLinkedPayments([]);
    setEditingDraftId(d.id);
    setEditingDraftNo(d.draft_no);
    setSaveNetworkErr('');
    setMemoNoManual(false);
    setClientRequestId(makeClientRequestId());
    setDate(d.date || new Date().toISOString().slice(0, 10));
    setCustomerId(d.customer_id ? String(d.customer_id) : '');
    setCustomerName(d.customer_name || d.title || '');
    setPhone(d.customer_phone || '');
    setAddress(d.customer_address || '');
    setReference(d.reference || '');
    setReferrerId(d.referrer_id ? String(d.referrer_id) : '');
    setDeliveryCost(String(d.delivery_cost || 0));
    setLessCommission(String(d.less_commission || 0));
    setPaidAmount(String(d.paid_amount || 0));
    setAccountId(d.account_id ? String(d.account_id) : '1');
    setNotes(d.notes || '');
    setLines(
      d.items.length > 0
        ? d.items.map((it) => {
            const v = variants.find((x) => x.id === Number(it.variant_id));
            return {
              variant_id: String(it.variant_id),
              qty: Number(it.qty || 0),
              unit_price: Number(it.unit_price || 0),
              discount_pct: Number(it.discount_pct || 0),
              sell_unit: isCoilUnit(v?.unit) ? ((it.sell_unit as 'Coil' | 'Goj' | 'Meter') || 'Coil') : undefined,
            };
          })
        : Array.from({ length: 5 }, emptyLine)
    );
    setSalesTab('memo');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveDraft = async () => {
    if (savingDraft) return;
    const valid = lines.filter((l) => l.variant_id && l.qty > 0);
    if (valid.length === 0) {
      alert('Add at least one product with qty > 0 to save a draft.');
      return;
    }
    setSavingDraft(true);
    const url = editingDraftId ? `/api/sales/drafts/${editingDraftId}` : '/api/sales/drafts';
    const method = editingDraftId ? 'PUT' : 'POST';
    try {
      const res = await api<{ id: number; draft_no: string; net_total: number }>(url, {
        method,
        body: JSON.stringify({
          title: customerName || reference || 'Price Estimate',
          date,
          customer_id: customerId ? Number(customerId) : null,
          customer_name: customerName,
          customer_phone: phone,
          customer_address: address,
          reference,
          referrer_id: referrerId ? Number(referrerId) : null,
          less_commission: less,
          delivery_cost: delCost,
          paid_amount: paid,
          account_id: accountId ? Number(accountId) : 1,
          notes,
          items: valid.map((l) => {
            const v = variants.find((x) => x.id === Number(l.variant_id));
            const coil = isCoilUnit(v?.unit);
            return {
              variant_id: Number(l.variant_id),
              qty: Number(l.qty),
              unit_price: Number(l.unit_price),
              discount_pct: Number(l.discount_pct),
              sell_unit: coil ? (l.sell_unit || 'Coil') : (v?.unit || 'Pcs'),
            };
          }),
        }),
      });
      setSavedMsg(`${editingDraftId ? 'Updated' : 'Saved'} Draft ${res.draft_no} (৳${res.net_total.toFixed(2)}) — no stock or cash affected.`);
      setTimeout(() => setSavedMsg(''), 5000);
      clearAll();
      loadDrafts();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleAddCounterItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (counterAdding) return;
    const vid = Number(qEntry.variant_id || 0);
    const qty = Number(qEntry.sell_qty || 0);
    const price = Number(qEntry.sell_price || 0);
    if (!vid || qty <= 0 || price < 0) return;
    setCounterAdding(true);
    try {
      const nowTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      await api('/api/sales/cash-counter', {
        method: 'POST',
        body: JSON.stringify({
          date: counterDate,
          logged_time: nowTime,
          variant_id: vid,
          sell_unit: qEntry.sell_unit,
          sell_qty: qty,
          sell_price: price,
          account_id: Number(counterCloseAcc || 1),
          note: qEntry.note,
        }),
      });
      setQEntry({ variant_id: '', sell_unit: 'Pcs', sell_qty: '1', sell_price: '', note: '' });
      loadCounter(counterDate);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add cash sale');
    } finally {
      setCounterAdding(false);
    }
  };

  const handleCloseCounter = async () => {
    if (!counterData || counterData.open_count === 0 || counterClosing) return;
    if (
      !confirm(
        `Close ${counterData.date} Cash Counter (${counterData.open_count} entries · ৳${counterData.open_total.toFixed(2)}) and save as 1 official "নগদ বিক্রি" memo?`
      )
    ) {
      return;
    }
    setCounterClosing(true);
    try {
      const res = await api<{
        sale_id: number;
        memo_no: string;
        date: string;
        original_entries_count: number;
        merged_lines_count: number;
        net_total: number;
      }>('/api/sales/cash-counter/close', {
        method: 'POST',
        body: JSON.stringify({
          date: counterData.date,
          account_id: Number(counterCloseAcc || 1),
          customer_name: 'নগদ বিক্রি',
        }),
      });
      setSavedMsg(
        `Closed ${res.date} Counter! Merged ${res.original_entries_count} walk-in sales into Memo #${res.memo_no} (নগদ বিক্রি · ৳${res.net_total.toFixed(2)}).`
      );
      setTimeout(() => setSavedMsg(''), 6000);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to close cash counter');
    } finally {
      setCounterClosing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const valid = lines.filter((l) => l.variant_id && l.qty > 0);
    if (valid.length === 0) {
      alert('Add at least one product with quantity > 0.');
      return;
    }
    if (saveBlockedByStock) return;

    // Mistake Guards before saving!
    const zeroPriceLines = valid.filter((l) => Number(l.unit_price || 0) <= 0);
    if (zeroPriceLines.length > 0) {
      if (!confirm(`${zeroPriceLines.length} item(s) have Price = ৳0. Are you sure you want to save with ৳0 selling price?`)) {
        return;
      }
    }
    if (!customerId && netBill - paid > 0.01) {
      alert(
        `Unpaid Due of ৳${(netBill - paid).toFixed(2)} cannot be saved on a Walk-in Sale without a Customer.\n\nPlease select a Customer (Khata) or click "Full Bill" to collect cash.`
      );
      return;
    }
    if (editingId) {
      if (!confirm(`Update existing Sale Memo #${memoNo} (${date})?\n\nStock, FIFO profit, and customer balances will be recalculated.`)) {
        return;
      }
    }

    setSaving(true);
    setSaveNetworkErr('');
    const url = editingId ? `/api/sales/${editingId}` : '/api/sales';
    const method = editingId ? 'PUT' : 'POST';
    try {
      const res = await api<{
        memo_no: string;
        deduplicated?: boolean;
        recalc?: { affected_sales_count?: number; profit_delta?: number; estimated_sales_count?: number };
        party_recalc?: { affected_later_memos_count?: number };
      }>(url, {
        method,
        body: JSON.stringify({
          client_request_id: !editingId ? clientRequestId : undefined,
          memo_no: memoNo,
          memo_no_manual: memoNoManual,
          customer_id: customerId ? Number(customerId) : null,
          customer_name: customerName,
          customer_phone: phone,
          customer_address: address,
          reference,
          referrer_id: referrerId ? Number(referrerId) : null,
          date,
          less_commission: less,
          delivery_cost: delCost,
          paid_amount: paid,
          account_id: accountId ? Number(accountId) : 1,
          notes,
          draft_id: !editingId && editingDraftId ? editingDraftId : null,
          items: valid.map((l) => {
            const v = variants.find((x) => x.id === Number(l.variant_id));
            const coil = isCoilUnit(v?.unit);
            const effectiveUnit = coil ? (l.sell_unit || 'Coil') : (v?.unit || 'Pcs');
            const factor = coil ? getUnitFactor(effectiveUnit) : 1;
            return {
              variant_id: Number(l.variant_id),
              qty: Number((l.qty / factor).toFixed(8)),
              unit_price: Number((l.unit_price * factor).toFixed(6)),
              sell_qty: Number(l.qty),
              sell_price: Number(l.unit_price),
              discount_pct: Number(l.discount_pct),
              sell_unit: effectiveUnit,
            };
          }),
        }),
      });

      const estNote =
        res.recalc?.estimated_sales_count
          ? ' (Note: sold before purchase — cost estimated until purchase is entered)'
          : '';
      const laterMemos = res.party_recalc?.affected_later_memos_count || 0;
      const cascadeNote =
        laterMemos > 0 ? ` (${laterMemos} later customer memo${laterMemos > 1 ? 's' : ''} updated)` : '';
      setSavedMsg(
        res.deduplicated
          ? `Memo #${res.memo_no} was already saved on the server — duplicate automatically prevented!`
          : `${editingId ? 'Updated' : 'Saved'} Memo #${res.memo_no} using historical FIFO cost!${cascadeNote}${estNote}`
      );
      setTimeout(() => setSavedMsg(''), 6000);
      clearAll(false);
      load();
    } catch (err) {
      if (isNetworkError(err)) {
        // Keep form + clientRequestId intact so Retry is 100% safe & duplicate-proof!
        setSaveNetworkErr(err instanceof Error ? err.message : 'No internet connection. Your memo is safe — retry when connected.');
      } else {
        alert(err instanceof Error ? err.message : 'Failed to save sales memo');
      }
    } finally {
      setSaving(false);
    }
  };

  const filteredHist = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return history.filter((s) => {
      const custName = (s.customer_display_name || s.customer_name || 'Walk-in').toLowerCase();
      const matchSearch = !q || custName.includes(q) || s.memo_no.toLowerCase().includes(q);
      const matchFrom = !histFrom || s.date >= histFrom;
      const matchTo = !histTo || s.date <= histTo;
      const matchCust = !histCustomer || (s.customer_display_name || s.customer_name) === histCustomer;
      return matchSearch && matchFrom && matchTo && matchCust;
    });
  }, [history, histSearch, histFrom, histTo, histCustomer]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Sales Memo</h1>
          <p className="text-xs text-slate-400 mt-0.5">Invoices, Daily Walk-in Cash Counter &amp; Draft Quotes</p>
        </div>
        <div className="inline-flex flex-wrap rounded-xl border border-[#eceef5] bg-white p-1 text-xs gap-0.5">
          {can('tab_sales_memo') && (
            <button
              type="button"
              onClick={() => setSalesTab('memo')}
              className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                salesTab === 'memo' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Sale Memo
            </button>
          )}
          {can('tab_sales_counter') && (
            <button
              type="button"
              onClick={() => setSalesTab('counter')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                salesTab === 'counter' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Cash Counter (নগদ)</span>
              {(counterData?.open_count ?? 0) > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                    salesTab === 'counter' ? 'bg-emerald-500 text-white' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {counterData!.open_count} · ৳{Math.round(counterData!.open_total)}
                </span>
              )}
            </button>
          )}
          {can('tab_sales_drafts') && (
            <button
              type="button"
              onClick={() => setSalesTab('drafts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                salesTab === 'drafts' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Drafts</span>
              {drafts.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    salesTab === 'drafts' ? 'bg-amber-400 text-slate-950' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {drafts.length}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2 print:hidden">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>You are currently offline. Your memo is being auto-saved locally in this browser — click Save Memo once internet returns (duplicate save is automatically prevented).</span>
        </div>
      )}

      {pendingLocalRestore && !editingId && (
        <div className="px-4 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span>
            <b>Unsaved Memo Backup Found</b> (saved locally at {pendingLocalRestore.savedAt} ·{' '}
            {pendingLocalRestore.lines.filter((l) => l.variant_id && l.qty > 0).length} item(s)
            {pendingLocalRestore.customerName ? ` · ${pendingLocalRestore.customerName}` : ''}).
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={restoreLocalBackup}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              Restore Memo
            </button>
            <button
              type="button"
              onClick={() => {
                try { localStorage.removeItem(UNSAVED_SALE_KEY); } catch { /* ignore */ }
                setPendingLocalRestore(null);
              }}
              className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 font-semibold"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {savedMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-between gap-2 print:hidden">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {savedMsg}</span>
          <button type="button" onClick={() => setSavedMsg('')} className="text-emerald-600 hover:text-emerald-900">✕</button>
        </div>
      )}

      {/* TAB 2: DAILY WALK-IN CASH COUNTER (নগদ বিক্রি) */}
      {salesTab === 'counter' && (
        <div className="space-y-4 print:hidden">
          {(counterData?.unclosed_dates?.length ?? 0) > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
              <span>
                <b>Unclosed previous day{counterData!.unclosed_dates.length > 1 ? 's' : ''}:</b>{' '}
                {counterData!.unclosed_dates.map((u) => `${u.date} (${u.count} items · ৳${u.total.toFixed(2)})`).join(' · ')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {counterData!.unclosed_dates.map((u) => (
                  <button
                    key={u.date}
                    type="button"
                    onClick={() => setCounterDate(u.date)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                  >
                    Open {u.date}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f1f3f9] pb-3">
              <div>
                <div className="text-base font-bold text-slate-900 flex items-center gap-2">
                  Daily Walk-in Cash Counter (নগদ বিক্রি)
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-800">
                    {(counterData?.open_count ?? 0) > 0 ? 'OPEN' : 'READY'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log each small cash sale immediately · Close at end of day to save 1 clean official Memo (identical items auto-merged)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">Counter Date</label>
                <input
                  type="date"
                  value={counterDate}
                  onChange={(e) => setCounterDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium"
                />
              </div>
            </div>

            {/* Ultra-Fast 1-Row Quick Add Form */}
            {(() => {
              const openReservedByVariant: Record<number, number> = {};
              for (const row of counterData?.open_items || []) {
                const v = variants.find((x) => x.id === row.variant_id);
                const f = isCoilUnit(v?.unit) ? getUnitFactor(row.sell_unit) : 1;
                openReservedByVariant[row.variant_id] =
                  (openReservedByVariant[row.variant_id] || 0) + Number(row.sell_qty || 0) / (f || 1);
              }
              const counterVariants = variants.map((v) => ({
                ...v,
                stock_qty: Number(v.stock_qty || 0) - (openReservedByVariant[v.id] || 0),
              }));
              const selV = counterVariants.find((v) => v.id === Number(qEntry.variant_id));
              const selIsCoil = isCoilUnit(selV?.unit);
              const selFactor = selIsCoil ? getUnitFactor(qEntry.sell_unit) : 1;
              const selReqBase = Number(qEntry.sell_qty || 0) / (selFactor || 1);
              const counterOverStock =
                preventNegativeStock &&
                Boolean(selV) &&
                Number(qEntry.sell_qty || 0) > 0 &&
                selReqBase > Number(selV?.stock_qty ?? 0) + 1e-4;
              return (
                <div className="space-y-2">
                <form
                  onSubmit={handleAddCounterItem}
                  className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                >
                  <div className={selIsCoil ? 'sm:col-span-4' : 'sm:col-span-5'}>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Product *</label>
                    <ProductSearchSelect
                      variants={counterVariants}
                      value={qEntry.variant_id}
                      showStock
                      blockOutOfStock={preventNegativeStock}
                      gojPerCoil={gojPerCoil}
                      onChange={(vid) => {
                        const v = variants.find((x) => x.id === Number(vid));
                        if (!v) {
                          setQEntry((p) => ({ ...p, variant_id: '' }));
                          return;
                        }
                        const coil = isCoilUnit(v.unit);
                        const defaultUnit = coil ? 'Goj' : (v.unit || 'Pcs');
                        const factor = coil ? gojPerCoil : 1;
                        const defaultPrice = v.sale_price ? +(v.sale_price / factor).toFixed(2) : '';
                        setQEntry((p) => ({
                          ...p,
                          variant_id: vid,
                          sell_unit: defaultUnit,
                          sell_price: defaultPrice !== '' ? String(defaultPrice) : '',
                        }));
                      }}
                    />
                  </div>
                  {selIsCoil && (
                    <div className="sm:col-span-1">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Unit</label>
                      <select
                        value={qEntry.sell_unit}
                        onChange={(e) => {
                          const newU = e.target.value;
                          const factor = newU === 'Goj' ? gojPerCoil : newU === 'Meter' ? 100 : 1;
                          const newPrice = selV?.sale_price ? +(selV.sale_price / factor).toFixed(2) : Number(qEntry.sell_price || 0);
                          setQEntry((p) => ({ ...p, sell_unit: newU, sell_price: String(newPrice) }));
                        }}
                        className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                      >
                        <option value="Goj">Goj</option>
                        <option value="Coil">Coil</option>
                        <option value="Meter">Meter</option>
                      </select>
                    </div>
                  )}
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Qty *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={qEntry.sell_qty}
                      onChange={(e) => setQEntry((p) => ({ ...p, sell_qty: e.target.value }))}
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white text-xs font-semibold text-right ${
                        counterOverStock ? 'border-rose-400 text-rose-700 bg-rose-50/40' : 'border-slate-300'
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Rate (৳) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="0.00"
                      value={qEntry.sell_price}
                      onChange={(e) => setQEntry((p) => ({ ...p, sell_price: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-right"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Note</label>
                    <input
                      type="text"
                      placeholder="Walk-in..."
                      value={qEntry.note}
                      onChange={(e) => setQEntry((p) => ({ ...p, note: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={counterAdding || !qEntry.variant_id || counterOverStock}
                      className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" /> {counterAdding ? 'Adding...' : 'Add Cash'}
                    </button>
                  </div>
                </form>
                {counterOverStock && selV && (
                  <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Insufficient stock for {selV.product_en}: available after open counter entries is{' '}
                      {formatStockQty(Math.max(0, selV.stock_qty), selV.unit, gojPerCoil)}.
                    </span>
                  </div>
                )}
                </div>
              );
            })()}

            {/* Open Entries List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Time</th>
                    <th className="px-3 py-2.5 font-medium">Product</th>
                    <th className="px-3 py-2.5 font-medium text-right">Qty</th>
                    <th className="px-3 py-2.5 font-medium text-right">Rate</th>
                    <th className="px-3 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-3 py-2.5 font-medium">Note</th>
                    <th className="px-3 py-2.5 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(counterData?.open_items || []).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{item.logged_time}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.product_label}</td>
                      <td className="px-3 py-2 text-right text-slate-700">
                        {item.sell_qty} {item.sell_unit}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600">৳ {Number(item.sell_price).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">৳ {Number(item.line_total).toFixed(2)}</td>
                      <td className="px-3 py-2 text-slate-400">{item.note || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/sales/cash-counter/${item.id}`, { method: 'DELETE' });
                            loadCounter(counterDate);
                          }}
                          className="p-1 rounded text-rose-500 hover:bg-rose-50"
                          title="Remove entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(counterData?.open_items?.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                        No open walk-in cash sales for {counterDate}. Add items above as customers buy!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Closing Time Bar */}
            {(counterData?.open_count ?? 0) > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Closing Time Summary ({counterData!.date})
                  </div>
                  <div className="text-lg font-extrabold text-emerald-950 tabular-nums">
                    {counterData!.open_count} item{counterData!.open_count > 1 ? 's' : ''} · Cash Total: ৳ {counterData!.open_total.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    Consolidates identical items into 1 official <b>নগদ বিক্রি</b> memo · Deducts FIFO stock &amp; posts to Cash Book
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={counterCloseAcc}
                    onChange={(e) => setCounterCloseAcc(e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-emerald-300 bg-white text-xs font-medium"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={counterClosing}
                    onClick={handleCloseCounter}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {counterClosing ? 'Closing...' : 'Close Day & Save Final Memo'}
                  </button>
                </div>
              </div>
            )}

            {/* Already Closed Batches for Selected Date */}
            {(counterData?.closed_memos?.length ?? 0) > 0 && (
              <div className="text-xs text-slate-600 bg-slate-50 rounded-lg border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Closed on {counterDate}:{' '}
                  {counterData!.closed_memos.map((cm, i) => (
                    <span key={cm.sale_id} className="font-semibold text-slate-900">
                      {i > 0 ? ', ' : ''}
                      Memo #{cm.memo_no} (৳{Number(cm.net_total).toFixed(2)} · {cm.entries_count} entries)
                    </span>
                  ))}
                </span>
                <button
                  type="button"
                  onClick={() => setSalesTab('memo')}
                  className="text-blue-600 hover:underline font-medium"
                >
                  View in Sales History →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DRAFT MEMOS / QUOTATIONS */}
      {salesTab === 'drafts' && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f1f3f9] pb-3">
            <div>
              <div className="text-base font-bold text-slate-900">Draft Memos &amp; Quotations (খসড়া মেমো)</div>
              <p className="text-xs text-slate-400 mt-0.5">
                Drafts never affect stock, Cash Book, or Customer Due — open a draft to print a quote or convert into a final Sale Memo
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearAll();
                setSalesTab('memo');
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
            >
              <Plus className="w-3.5 h-3.5" /> New Draft
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Draft #</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Customer / Title</th>
                  <th className="px-3 py-2.5 font-medium text-right">Items</th>
                  <th className="px-3 py-2.5 font-medium text-right">Total (৳)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drafts.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-amber-800">{d.draft_no}</td>
                    <td className="px-3 py-2.5 text-slate-500">{d.date}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{d.customer_name || d.title || 'Untitled Draft'}</div>
                      {d.notes && <div className="text-[11px] text-slate-400 truncate max-w-[260px]">{d.notes}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600">{d.items_count}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-900">৳ {Number(d.net_total).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDraftInForm(d)}
                        className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium"
                      >
                        Open / Convert
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete draft ${d.draft_no}?`)) return;
                          await api(`/api/sales/drafts/${d.id}`, { method: 'DELETE' });
                          if (editingDraftId === d.id) {
                            setEditingDraftId(null);
                            setEditingDraftNo('');
                          }
                          loadDrafts();
                        }}
                        className="px-2 py-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 font-medium"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {drafts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                      No saved drafts yet. Build a memo in <b>Sale Memo</b> and click <b>Save as Draft</b>!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 1: SALE MEMO FORM + HISTORY */}
      {salesTab === 'memo' && (
      <>
      {editingDraftId && (
        <div className="bg-amber-50 border border-amber-300 text-amber-950 px-4 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            <b>QUOTATION / DRAFT ({editingDraftNo})</b> — Not yet deducted from stock or Cash Book. Review and click <b>Save Memo</b> to finalize (draft auto-removes), or click <b>Update Draft</b>.
          </span>
          <button type="button" onClick={() => clearAll()} className="text-amber-800 hover:underline font-semibold print:hidden">
            Exit Draft
          </button>
        </div>
      )}

      {/* Sales Information */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
        <div className="text-sm font-bold text-slate-900">Sales Information</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Memo No *</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={memoNo}
                onChange={(e) => {
                  setMemoNo(e.target.value);
                  setMemoNoManual(true);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm font-bold text-slate-900 focus:bg-white focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  api<{ memo_no: string }>('/api/sales/next-memo-no').then((r) => {
                    setMemoNo(r.memo_no);
                    setMemoNoManual(false);
                  })
                }
                className="p-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 print:hidden"
                title="Refresh Memo No"
              >
                <RefreshCw className="w-4 h-4" />
              </button>    </div>    </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sale Date *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 focus:bg-white focus:border-indigo-400 focus:outline-none"
            />    </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer Name</label>
            <div className="flex gap-1.5">
              <PartySearchSelect
                parties={customers}
                value={customerId}
                onChange={handleCustomerChange}
                placeholder="Search customer or Walk-in..."
                emptyLabel="Walk-in Customer (No Khata)"
              />
              <button
                type="button"
                onClick={() => setShowNewCust(!showNewCust)}
                title="Add New Customer"
                className="px-2.5 py-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 print:hidden shrink-0"
              >
                <UserPlus className="w-4 h-4" />
              </button>    </div>    </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
            <input
              type="text"
              placeholder="Enter phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 focus:bg-white focus:border-indigo-400 focus:outline-none"
            />    </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Billing Address</label>
            <input
              type="text"
              placeholder="Enter address (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 focus:bg-white focus:border-indigo-400 focus:outline-none"
            />    </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reference / Electrician / Technician</label>
            <div className="flex gap-1.5">
              <ReferrerSearchSelect
                referrers={referrers}
                referrerId={referrerId}
                referenceText={reference}
                onSelect={(rid, rText) => {
                  setReferrerId(rid);
                  setReference(rText);
                }}
              />
              <button
                type="button"
                onClick={() => setShowNewRef(true)}
                title="Quick Add Electrician / Technician"
                className="px-2.5 py-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 print:hidden shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>    </div>    </div>

        {showNewRef && (
          <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4 print:hidden">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newRef.name.trim()) return;
                const res = await api<{ id: number }>('/api/referrers', {
                  method: 'POST',
                  body: JSON.stringify(newRef),
                });
                const list = await api<{ items: SearchableReferrer[] }>('/api/referrers');
                setReferrers(list.items || []);
                setReferrerId(String(res.id));
                setReference(newRef.name.trim());
                setNewRef({ name: '', type: 'Electrician', phone: '', address: '', id_number: '' });
                setShowNewRef(false);
              }}
              className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#eef0f6] p-6 space-y-3.5"
            >
              <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-2.5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Quick Add Technician / Referrer</h3>
                  <p className="text-xs text-slate-400">You can add photos &amp; ID card later in Customers → Technicians</p>
                </div>
                <button type="button" onClick={() => setShowNewRef(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. আশরাফুল ইসলাম"
                  value={newRef.name}
                  onChange={(e) => setNewRef({ ...newRef, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Type *</label>
                  <select
                    value={newRef.type}
                    onChange={(e) => setNewRef({ ...newRef, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm"
                  >
                    <option value="Electrician">Electrician</option>
                    <option value="Motorcycle Technician">Motorcycle Technician</option>
                    <option value="Plumber">Plumber</option>
                    <option value="Contractor">Contractor</option>
                    <option value="Mason / Mistri">Mason / Mistri</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="01XXXXXXXXX"
                    value={newRef.phone}
                    onChange={(e) => setNewRef({ ...newRef, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Address</label>
                  <input
                    type="text"
                    placeholder="Village / Bazar"
                    value={newRef.address}
                    onChange={(e) => setNewRef({ ...newRef, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">NID / ID Number</label>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={newRef.id_number}
                    onChange={(e) => setNewRef({ ...newRef, id_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewRef(false)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20">Save &amp; Select</button>
              </div>
            </form>
          </div>
        )}

        {showNewCust && (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 print:hidden">
            <form
              onSubmit={handleAddCustomer}
              className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Add Contact</h3>
                  <p className="text-xs text-slate-500">Add a new customer, vendor/retailer, or supplier</p>    </div>
                <button
                  type="button"
                  onClick={() => setShowNewCust(false)}
                  className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                >
                  ✕
                </button>    </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Type *</label>
                <select
                  value={newCust.type}
                  onChange={(e) => setNewCust({ ...newCust, type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  <option value="Customer">Customer</option>
                  <option value="Vendor / Retailer">Vendor / Retailer</option>
                  <option value="Supplier">Supplier</option>
                </select>    </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Enter contact name"
                  value={newCust.name}
                  onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />    </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  placeholder="Enter phone number"
                  value={newCust.phone}
                  onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />    </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  placeholder="Enter address"
                  value={newCust.address}
                  onChange={(e) => setNewCust({ ...newCust, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />    </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Route</label>
                  <input
                    type="text"
                    placeholder="e.g. Nalitabari"
                    value={newCust.route}
                    onChange={(e) => setNewCust({ ...newCust, route: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />    </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Balance (৳)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newCust.opening_due}
                    onChange={(e) => setNewCust({ ...newCust, opening_due: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />    </div>    </div>
              <p className="text-[11px] text-slate-400">0 = none · + due · − advance (e.g. -500)</p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCust(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  Save Contact
                </button>    </div>
            </form>    </div>
        )}    </div>

      {/* Main 2-column POS Grid */}
      <form
        onSubmit={handleSave}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            handleSave(e as unknown as React.FormEvent);
          }
        }}
        className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start"
      >
        {/* Left 2/3: Products Table */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">
              Products <span className="text-xs font-normal text-slate-400 ml-1">({lines.filter((l) => l.variant_id && l.qty > 0).length} items)</span>
            </div>
            {canSeeProfit && (
              <button
                type="button"
                onClick={() => setHideProfitLocal((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition print:hidden ${
                  !showProfit
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-600'
                    : 'bg-[#f8f9fc] border-[#eceef5] text-slate-500 hover:text-slate-800'
                }`}
                title="Hide profit & margins when customer is nearby"
              >
                {showProfit ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showProfit ? 'Hide Profit' : 'Show Profit'}</span>
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2 text-left w-8">#</th>
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-left w-40">Qty</th>
                  <th className="py-2 text-left w-24">Price (৳)</th>
                  <th className="py-2 text-right w-24">Total (৳)</th>
                  <th className="py-2 text-center w-16">Avail</th>
                  <th className="py-2 w-8 print:hidden"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((l, idx) => {
                  const v = variants.find((x) => x.id === Number(l.variant_id));
                  const lineTotal = l.qty * l.unit_price * (1 - l.discount_pct / 100);
                  const factor = isCoilUnit(v?.unit) ? getUnitFactor(l.sell_unit) : 1;
                  const cost = (v?.cost_wac ?? 0) / factor;
                  const netUnit = l.unit_price * (1 - l.discount_pct / 100);
                  const marginPct = netUnit > 0 ? ((netUnit - cost) / netUnit) * 100 : 0;
                  const isLowMargin = showProfit && v && netUnit > 0 && marginPct < 10;
                  const isRowShort = Boolean(v && l.qty > 0 && shortVariantSet.has(v.id));
                  const rowAvailBase = v ? Number(v.stock_qty || 0) + (editingId ? (editOrigQtyByVariant[v.id] || 0) : 0) : 0;

                  return (
                    <tr key={idx} className={preventNegativeStock && isRowShort ? 'bg-rose-50/50' : isLowMargin ? 'bg-amber-50/70' : ''}>
                      <td className="py-2 text-slate-400">{idx + 1}</td>
                      <td className="py-2 pr-2">
                        <ProductSearchSelect
                          variants={variants}
                          value={l.variant_id}
                          onChange={(variantId) => updateLine(idx, { variant_id: variantId })}
                          placeholder="Search product..."
                          showStock
                          gojPerCoil={gojPerCoil}
                          blockOutOfStock={preventNegativeStock && !editingDraftId}
                          extraCreditByVariant={editingId ? editOrigQtyByVariant : undefined}
                        />
                        {/* Live Cost Price badge for Admin & Managers granted view_cost (hidden on print) */}
                        {canSeeCost && !showProfit && v && (cost > 0 || Number(v.gift_stock_qty || 0) > 0) && (
                          <div className="inline-flex flex-wrap items-center gap-1.5 mt-1 print:hidden tabular-nums">
                            {cost > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[11px] font-semibold">
                                Cost: ৳{cost.toFixed(2)}/{isCoilUnit(v.unit) ? (l.sell_unit || 'Coil') : (v.unit || 'Pcs')}
                              </span>
                            )}
                            {Number(v.gift_stock_qty || 0) > 0.0001 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                +{formatStockQty(Number(v.gift_stock_qty || 0), v.unit, gojPerCoil)} 🎁 Free
                              </span>
                            )}
                          </div>
                        )}
                        {showProfit && v && netUnit > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 print:hidden">
                            <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                              marginPct < 0
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : isLowMargin
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}>
                              {marginPct < 0
                                ? `Loss: -৳${Math.abs(netUnit - cost).toFixed(2)}/unit · Cost: ৳${cost.toFixed(2)}`
                                : isLowMargin
                                ? `Low Margin: ${marginPct.toFixed(1)}% (+৳${(netUnit - cost).toFixed(2)}/unit · Cost: ৳${cost.toFixed(2)})`
                                : `Margin: ${marginPct.toFixed(1)}% (+৳${(netUnit - cost).toFixed(2)}/unit · Cost: ৳${cost.toFixed(2)})`}
                            </div>
                            {Number(v.gift_stock_qty || 0) > 0.0001 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                +{formatStockQty(Number(v.gift_stock_qty || 0), v.unit, gojPerCoil)} 🎁 Free (৳0 Cost)
                              </span>
                            )}
                          </div>
                        )}
                        {showProfit && v?.batches && v.batches.length > 1 && (
                          <div className="text-[11px] text-blue-600 mt-0.5">
                            FIFO:{' '}
                            {v.batches
                              .map((b) =>
                                isCoilUnit(v.unit)
                                  ? factor > 1
                                    ? `${+(b.qty_remaining * factor).toFixed(1)}${l.sell_unit === 'Meter' ? 'M' : 'G'}@৳${(b.unit_cost / factor).toFixed(2)}`
                                    : `${formatCoilStock(b.qty_remaining, gojPerCoil)}@৳${b.unit_cost}`
                                  : `${b.qty_remaining}@৳${b.unit_cost}`
                              )
                              .join(' | ')}    </div>
                        )}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex gap-1.5">
                          <NumInput
                            min={0}
                            value={l.qty}
                            onChange={(val) => updateLine(idx, { qty: val })}
                            className={`w-20 px-2 py-1.5 rounded-lg border text-sm ${
                              preventNegativeStock && isRowShort
                                ? 'border-rose-400 bg-rose-50/60 text-rose-700 font-bold'
                                : 'border-slate-300'
                            }`}
                          />
                          {isCoilUnit(v?.unit) && (
                            <select
                              value={l.sell_unit || 'Coil'}
                              onChange={(e) => updateLine(idx, { sell_unit: e.target.value as 'Coil' | 'Goj' | 'Meter' })}
                              className="w-20 px-1.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium"
                            >
                              <option value="Coil">Coil</option>
                              <option value="Goj">Goj</option>
                              <option value="Meter">Meter</option>
                            </select>
                          )}    </div>
                      </td>
                      <td className="py-2 pr-2">
                        {!canEditPrice && v && Number(v.sale_price || 0) > 0 ? (
                          <div
                            title="Fixed catalog price (only Admin or permitted user can change)"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-600 text-sm font-semibold tabular-nums flex items-center justify-between gap-1 select-none"
                          >
                            <span>{Number(l.unit_price || 0).toFixed(2)}</span>
                            <Lock className="w-3 h-3 text-slate-400 shrink-0 print:hidden" />
                          </div>
                        ) : (
                          <NumInput
                            min={0}
                            value={l.unit_price}
                            onChange={(val) => updateLine(idx, { unit_price: val })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-sm"
                          />
                        )}
                      </td>
                      <td className="py-2 text-right font-semibold">{lineTotal.toFixed(2)}</td>
                      <td className="py-2 text-center text-xs">
                        {v ? (() => {
                          const reqBase = factor > 0 ? l.qty / factor : l.qty;
                          const otherBase = Math.max(0, (requestedBaseByVariant[v.id] || 0) - reqBase);
                          const maxRowBase = Math.max(0, rowAvailBase - otherBase);
                          const maxRowDisplay = Math.floor(maxRowBase * factor * 100) / 100;
                          const overStock = l.qty > 0 && isRowShort;
                          const label = isCoilUnit(v.unit)
                            ? factor > 1
                              ? `${+(rowAvailBase * factor).toFixed(1)} ${l.sell_unit === 'Meter' ? 'M' : 'G'}`
                              : formatCoilStock(rowAvailBase, gojPerCoil)
                            : rowAvailBase;
                          return (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className={overStock ? 'font-bold text-rose-600' : 'text-slate-500'}>{label}</span>
                              {overStock && (
                                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 whitespace-nowrap">
                                  Short!
                                </span>
                              )}
                              {overStock && maxRowDisplay > 0 && (
                                <button
                                  type="button"
                                  onClick={() => updateLine(idx, { qty: maxRowDisplay })}
                                  className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 whitespace-nowrap print:hidden"
                                >
                                  Set Max ({maxRowDisplay})
                                </button>
                              )}
                            </div>
                          );
                        })() : '—'}
                      </td>
                      <td className="py-2 text-center print:hidden">
                        <div className="flex items-center justify-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={!!l.selected}
                            onChange={(e) => updateLine(idx, { selected: e.target.checked })}
                            className="rounded border-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                            className="text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>    </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>    </div>
          <div className="flex gap-2 pt-2 print:hidden">
            <button
              type="button"
              onClick={() => setLines([...lines, emptyLine()])}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" /> Add 1 Row
            </button>
            <button
              type="button"
              onClick={() => setLines([...lines, ...Array.from({ length: 5 }, emptyLine)])}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" /> Add 5 Rows
            </button>
            <button
              type="button"
              onClick={() => setLines((p) => p.filter((l) => !l.selected))}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove Selected
            </button>    </div>    </div>

        {/* Right 1/3: Sticky Mistake-Proof Summary (Bill -> Pay -> Balance) */}
        {(() => {
          const fullBillPay = Math.max(0, +(netBill - effectiveLaterPaid).toFixed(2));
          const fullWithPrevPay = Math.max(0, +(totalAmount - effectiveLaterPaid).toFixed(2));
          const maxExpectedPay = Math.max(netBill, totalAmount);
          const overpaidAmt = paid > 0 && totalPaidThisBill > maxExpectedPay + 0.01
            ? +(totalPaidThisBill - maxExpectedPay).toFixed(2)
            : 0;
          const deliveryHighWarn = delCost > 0 && subtotal > 0 && delCost > subtotal * 0.35;
          const lessHighWarn = less > 0 && subtotal > 0 && less > subtotal * 0.35;

          return (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3.5 lg:sticky lg:top-20">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-900">Bill Summary</div>
                {editingId && (
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                    Editing #{memoNo}
                  </span>
                )}
              </div>

              {/* 1. Clean Neutral Bill Calculation (No rainbow distractions!) */}
              <div className="rounded-xl border border-[#eef0f6] bg-[#fafbfe] divide-y divide-[#f1f3f9] text-[13px] tabular-nums">
                <div className="flex justify-between items-center px-3.5 py-2.5 text-slate-600">
                  <span>Sub Total</span>
                  <span className="font-bold text-slate-900">৳ {subtotal.toFixed(2)}</span>
                </div>

                <div className="px-3.5 py-2 space-y-1">
                  <div className="flex justify-between items-center gap-2 text-slate-600">
                    <span className="text-xs">+ Delivery / Load</span>
                    <NumInput
                      value={deliveryCost}
                      onChange={(val) => setDeliveryCost(String(val))}
                      className="w-24 px-2.5 py-1 rounded-lg border border-[#e6e9f2] bg-white text-right text-xs font-semibold text-slate-800 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  {deliveryHighWarn && (
                    <div className="text-[10.5px] text-amber-700 flex items-center gap-1 font-medium">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> High delivery cost — did you mean Cash Received?
                    </div>
                  )}
                </div>

                {canDiscount && (
                  <div className="px-3.5 py-2 space-y-1">
                    <div className="flex justify-between items-center gap-2 text-slate-600">
                      <span className="text-xs">− Less / Commission</span>
                      <NumInput
                        value={lessCommission}
                        onChange={(val) => setLessCommission(String(val))}
                        className="w-24 px-2.5 py-1 rounded-lg border border-[#e6e9f2] bg-white text-right text-xs font-semibold text-rose-600 focus:border-indigo-400 focus:outline-none"
                      />
                    </div>
                    {lessHighWarn && (
                      <div className="text-[10.5px] text-amber-700 flex items-center gap-1 font-medium">
                        <AlertTriangle className="w-3 h-3 shrink-0" /> High discount — did you mean Cash Received?
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-center px-3.5 py-2.5 bg-white">
                  <span className="font-semibold text-slate-700">This Bill Total</span>
                  <span className="font-extrabold text-slate-900">৳ {netBill.toFixed(2)}</span>
                </div>

                {previousDue !== 0 && (
                  <div className={`flex justify-between items-center px-3.5 py-2 text-xs ${previousDue < 0 ? 'bg-emerald-50/50 text-emerald-700' : 'bg-amber-50/60 text-amber-800'}`}>
                    <span className="font-medium">{previousDue < 0 ? '− Previous Advance' : '+ Previous Due'}</span>
                    <span className="font-bold">
                      {previousDue < 0 ? `−৳ ${Math.abs(previousDue).toFixed(2)}` : `+৳ ${previousDue.toFixed(2)}`}
                    </span>
                  </div>
                )}
              </div>

              {/* 2. Total Payable Bar (Clearly ABOVE Cash Received!) */}
              <div className="flex justify-between items-center px-4 py-3 rounded-xl bg-indigo-50/90 border border-indigo-200/80 text-indigo-950 tabular-nums">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                    {previousDue !== 0 ? 'Total Payable (with Prev)' : 'Total Payable'}
                  </div>
                </div>
                <span className="text-lg font-extrabold text-indigo-700">৳ {totalAmount.toFixed(2)}</span>
              </div>

              {/* 3. HERO CASH RECEIVED SPOTLIGHT BOX (Mistake-proof, impossible to miss!) */}
              <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/75 p-3.5 space-y-2.5 shadow-[0_4px_16px_rgba(16,185,129,0.12)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-emerald-900">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-extrabold uppercase tracking-wide">
                      {editingId ? 'Cash Paid (Day 1)' : 'Cash Received (নগদ জমা)'}
                    </span>
                  </div>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-900 focus:outline-none"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-extrabold text-emerald-600 pointer-events-none">
                    ৳
                  </span>
                  <NumInput
                    value={paidAmount}
                    onChange={(val) => setPaidAmount(String(val))}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border-2 border-emerald-300 bg-white text-right text-2xl font-extrabold text-emerald-950 tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/15"
                  />
                </div>

                {/* 1-Click Quick-Fill Pills */}
                <div className="flex flex-wrap gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => setPaidAmount(String(fullBillPay))}
                    className="flex-1 min-w-[90px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition tabular-nums"
                  >
                    Full Bill (৳{Math.round(fullBillPay)})
                  </button>
                  {previousDue > 0.01 && (
                    <button
                      type="button"
                      onClick={() => setPaidAmount(String(fullWithPrevPay))}
                      className="flex-1 min-w-[100px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold transition tabular-nums"
                    >
                      + Prev (৳{Math.round(fullWithPrevPay)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPaidAmount('0')}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-emerald-200 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-[11px] font-bold transition"
                  >
                    Due (৳0)
                  </button>
                </div>

                {overpaidAmt > 0 && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-100/90 border border-amber-300 text-amber-900 text-[11px] font-semibold tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Overpaid by ৳ {overpaidAmt.toFixed(2)} — check amount or return change</span>
                  </div>
                )}
              </div>

              {/* 4. Paid Later & Total Paid (ONLY shown when editing existing memo!) */}
              {editingId && (
                <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 px-3.5 py-2.5 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between items-center text-teal-900">
                    <div>
                      <span className="font-semibold">Paid Later (Khata)</span>
                      {editLinkedPayments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowPayHist((v) => !v)}
                          className="ml-2 text-[11px] text-teal-700 underline print:hidden"
                        >
                          {editLinkedPayments.length} receipt{editLinkedPayments.length > 1 ? 's' : ''} ({showPayHist ? 'Hide' : 'View'})
                        </button>
                      )}
                    </div>
                    <span className="font-bold">৳ {effectiveLaterPaid.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-teal-200/70 text-emerald-900 font-bold">
                    <span>Total Paid (Day 1 + Later)</span>
                    <span>৳ {totalPaidThisBill.toFixed(2)}</span>
                  </div>
                  {excessLaterPaid > 0.005 && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                      Bill unpaid balance is ৳{maxLaterApplicable.toFixed(2)} — saving moves ৳{excessLaterPaid.toFixed(2)} excess back to On Account.
                    </div>
                  )}
                </div>
              )}

              {/* 5. Clear Final Balance Result */}
              <div
                className={`flex justify-between items-center px-3.5 py-2.5 rounded-xl border text-sm tabular-nums ${
                  dueAmount > 0.005
                    ? 'bg-rose-50/70 border-rose-200/80 text-rose-900'
                    : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                }`}
              >
                <div>
                  <div className="font-bold flex items-center gap-1.5 text-xs">
                    {dueAmount > 0.005
                      ? 'Remaining Due'
                      : dueAmount < -0.005
                      ? 'Advance Balance'
                      : 'Paid in Full ✓'}
                    {editingId && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold capitalize ${
                          billPayStatus === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : billPayStatus === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {billPayStatus}
                      </span>
                    )}
                  </div>
                  {editingId && previousDue !== 0 && (
                    <div className="text-[10.5px] opacity-75">This Bill Due: ৳ {billRemainingDue.toFixed(2)}</div>
                  )}
                </div>
                <span className={`font-extrabold text-base ${dueAmount > 0.005 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {dueAmount < -0.005
                    ? `Adv ৳ ${Math.abs(dueAmount).toFixed(2)}`
                    : `৳ ${Math.max(0, dueAmount).toFixed(2)}`}
                </span>
              </div>

              {showProfit && (
                <div className="flex justify-between items-center px-3.5 py-2 rounded-xl bg-[#f4f5fb] text-xs tabular-nums print:hidden">
                  <span className="font-semibold text-slate-500">Est. Memo Profit</span>
                  <span className={`font-extrabold ${totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {totalProfit >= 0 ? '+' : '−'}৳ {Math.abs(totalProfit).toFixed(2)}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add any note here..."
                  className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs focus:bg-white focus:border-indigo-400 focus:outline-none"
                />
              </div>

              {saveBlockedByStock && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-1.5 text-xs text-rose-800 print:hidden">
                  <div className="font-bold flex items-center gap-1.5 text-rose-700">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Insufficient Stock — Cannot Save Final Memo</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] tabular-nums">
                    {stockShortages.map((s) => (
                      <li key={s.variant_id}>
                        <b>{s.label}</b>: need {formatStockQty(s.requestedBase, s.unit, gojPerCoil)}, available{' '}
                        {formatStockQty(s.availBase, s.unit, gojPerCoil)}
                      </li>
                    ))}
                  </ul>
                  <div className="text-[10.5px] text-rose-600">
                    Use <b>Set Max</b>, add a Purchase first, or click <b>Save as Draft (Quote)</b> below.
                  </div>
                </div>
              )}

              {!customerId && netBill - paid > 0.01 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-800 flex items-center gap-1.5 print:hidden">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Unpaid Due (৳{(netBill - paid).toFixed(2)}) requires selecting a Customer, or click Full Bill.</span>
                </div>
              )}

              {saveNetworkErr && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1.5 text-xs text-amber-900 print:hidden">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800">
                    <WifiOff className="w-4 h-4 shrink-0" />
                    <span>Connection Issue — Memo Kept Safe</span>
                  </div>
                  <p className="text-[11px]">{saveNetworkErr}</p>
                  <div className="text-[10.5px] text-amber-700">
                    Safe to click <b>Retry Save</b> — our idempotency key guarantees no duplicate memo will be created.
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-1 print:hidden">
                <button
                  type="submit"
                  disabled={saveBlockedByStock || saving}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-sm shadow-sm shadow-indigo-500/25 transition"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Saving...'
                      : saveNetworkErr
                      ? 'Retry Save Memo'
                      : editingId
                      ? 'Update Memo'
                      : editingDraftId
                      ? 'Convert & Save Final Memo'
                      : 'Save Memo'}
                  </span>
                  <span className="text-[10px] font-medium opacity-75 hidden sm:inline">(Ctrl+Enter)</span>
                </button>
                {!editingId && (
                  <button
                    type="button"
                    disabled={savingDraft || saving}
                    onClick={handleSaveDraft}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 border border-amber-200 text-amber-800 font-semibold text-xs transition"
                  >
                    <FileText className="w-3.5 h-3.5" /> {savingDraft ? 'Saving Draft...' : editingDraftId ? `Update Draft (${editingDraftNo})` : 'Save as Draft (Quote)'}
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs transition"
                  >
                    <Printer className="w-3.5 h-3.5" /> {editingDraftId ? 'Print Quote' : 'Print Memo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const hasWork = lines.some((l) => l.variant_id && l.qty > 0);
                      if (
                        hasWork &&
                        !confirm(
                          editingId
                            ? 'Cancel editing and discard unsaved changes?'
                            : 'Clear all entered items in this sales memo?'
                        )
                      ) {
                        return;
                      }
                      clearAll();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-xs transition"
                  >
                    <XCircle className="w-3.5 h-3.5" /> {editingId ? 'Cancel Edit' : editingDraftId ? 'Cancel Draft' : 'Clear All'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </form>

      {/* Collapsible Receive / Payment History Section at Bottom of Memo */}
      {editingId && (() => {
        const day1AccName = accounts.find((a) => String(a.id) === String(accountId))?.name || 'Cash in Hand';
        const totalEntries = (paid > 0 ? 1 : 0) + editLinkedPayments.length;
        return (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowPayHist((v) => !v)}
                className="flex items-center gap-2 text-left text-sm font-semibold text-slate-800 hover:text-slate-950"
              >
                {showPayHist ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
                <span>Receive History (Memo #{memoNo})</span>
                <span className="text-xs font-normal text-slate-500 tabular-nums">
                  · {totalEntries} payment{totalEntries !== 1 ? 's' : ''} · Total Paid <b className="text-emerald-700">৳ {totalPaidThisBill.toFixed(2)}</b>
                </span>
              </button>
              <div className="flex items-center gap-2 print:hidden">
                {customerId && billRemainingDue > 0.005 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPayHist(true);
                      setShowQuickPay((v) => !v);
                      setQuickPay((qp) => ({
                        ...qp,
                        amount: qp.amount || billRemainingDue.toFixed(2),
                        paid_at: new Date().toISOString().slice(0, 16),
                      }));
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Record Receive
                  </button>
                )}
              </div>
            </div>

            {showPayHist && (
              <div className="p-4 border-t border-slate-200 space-y-3">
                {showQuickPay && customerId && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end print:hidden">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Receive Amount (৳)</label>
                      <input
                        type="number"
                        step="0.01"
                        max={billRemainingDue}
                        value={quickPay.amount}
                        onChange={(e) => setQuickPay({ ...quickPay, amount: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Account</label>
                      <select
                        value={quickPay.account_id}
                        onChange={(e) => setQuickPay({ ...quickPay, account_id: e.target.value })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Date &amp; Time</label>
                      <input
                        type="datetime-local"
                        value={quickPay.paid_at}
                        onChange={(e) => setQuickPay({ ...quickPay, paid_at: e.target.value })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3 flex gap-1.5">
                      <button
                        type="button"
                        disabled={quickPaySaving || !quickPay.amount || Number(quickPay.amount) <= 0}
                        onClick={async () => {
                          const amt = Math.round(Number(quickPay.amount || 0) * 100) / 100;
                          if (amt <= 0) return;
                          setQuickPaySaving(true);
                          try {
                            await api(`/api/parties/customer/${customerId}/payments`, {
                              method: 'POST',
                              body: JSON.stringify({
                                payment_type: 'due_payment',
                                amount: amt,
                                account_id: Number(quickPay.account_id || 1),
                                paid_at: quickPay.paid_at.replace('T', ' '),
                                note: quickPay.note,
                                allocations: [{ memo_id: editingId, amount: Math.min(amt, billRemainingDue) }],
                              }),
                            });
                            const refreshed = await api<{ linked_payments?: LinkedPaymentItem[] }>(`/api/sales/${editingId}`);
                            setEditLinkedPayments(refreshed.linked_payments || []);
                            setShowQuickPay(false);
                            setQuickPay({ amount: '', account_id: '1', paid_at: new Date().toISOString().slice(0, 16), note: '' });
                            load();
                          } catch (err) {
                            alert(err instanceof Error ? err.message : 'Failed to record payment');
                          } finally {
                            setQuickPaySaving(false);
                          }
                        }}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
                      >
                        {quickPaySaving ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickPay(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 hover:bg-white"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="sm:col-span-12">
                      <input
                        type="text"
                        placeholder="Note (optional)..."
                        value={quickPay.note}
                        onChange={(e) => setQuickPay({ ...quickPay, note: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left tabular-nums">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Date</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                        <th className="px-3 py-2 font-medium">Account</th>
                        <th className="px-3 py-2 font-medium">Note</th>
                        <th className="px-3 py-2 font-medium text-right">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paid > 0 && (
                        <tr>
                          <td className="px-3 py-2 text-slate-700">{date}</td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10.5px] font-medium">
                              At Memo (Day 1)
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{day1AccName}</td>
                          <td className="px-3 py-2 text-slate-400">Cash received at sale</td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700">৳ {paid.toFixed(2)}</td>
                        </tr>
                      )}
                      {editLinkedPayments.map((lp) => (
                        <tr key={lp.allocation_id}>
                          <td className="px-3 py-2 text-slate-700">{lp.paid_at}</td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-medium">
                              Paid Later (Khata)
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{lp.account_name}</td>
                          <td className="px-3 py-2 text-slate-500">{lp.note || '—'}</td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700">৳ {Number(lp.amount).toFixed(2)}</td>
                        </tr>
                      ))}
                      {totalEntries === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                            No payments received on this memo yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {totalEntries > 0 && (
                      <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                        <tr>
                          <td colSpan={4} className="px-3 py-2 text-right">Total Paid (This Bill)</td>
                          <td className="px-3 py-2 text-right text-emerald-700">৳ {totalPaidThisBill.toFixed(2)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Sales History */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4 print:hidden">
        <div>
          <div className="text-sm font-bold text-slate-900">Sales History</div>
          <p className="text-xs text-slate-400">View, edit, print or delete previous sales memos</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Search by customer or memo..."
            value={histSearch}
            onChange={(e) => { setHistSearch(e.target.value); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm flex-1 min-w-[180px]"
          />
          <input
            type="date"
            value={histFrom}
            onChange={(e) => { setHistFrom(e.target.value); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="date"
            value={histTo}
            onChange={(e) => { setHistTo(e.target.value); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
          <select
            value={histCustomer}
            onChange={(e) => { setHistCustomer(e.target.value); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          >
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => { setHistSearch(''); setHistFrom(''); setHistTo(''); setHistCustomer(''); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>

        {(() => {
          const pagedHist = filteredHist.slice((histPage - 1) * histPerPage, histPage * histPerPage);

          return (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Memo No</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5 text-right">Net Total</th>
                      <th className="px-4 py-2.5 text-right">Total Paid</th>
                      <th className="px-4 py-2.5 text-right">Bill Due</th>
                      <th className="px-4 py-2.5 text-right">Account Bal.</th>
                      {showProfit && <th className="px-4 py-2.5 text-right">Profit</th>}
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedHist.map((s) => {
                      const later = Number(s.later_paid ?? 0);
                      const totPaid = Number(s.total_paid ?? s.paid_amount ?? 0);
                      const billDue = Number(s.bill_due ?? Math.max(0, s.net_total - totPaid));
                      const st = s.payment_status || (billDue <= 0.005 ? 'paid' : totPaid > 0 ? 'partial' : 'unpaid');
                      const badgeCls =
                        st === 'paid'
                          ? 'bg-emerald-100 text-emerald-800'
                          : st === 'partial'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800';
                      return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-600">{s.date}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{s.memo_no}</td>
                        <td className="px-4 py-2.5 text-slate-700">{s.customer_display_name || s.customer_name || 'Walk-in'}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">৳ {s.net_total.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-emerald-700 tabular-nums">
                          <div className="font-medium">৳ {totPaid.toFixed(2)}</div>
                          {later > 0 && (
                            <div className="text-[10px] text-slate-400">+৳{later.toFixed(0)} later</div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className={`font-semibold ${billDue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                              ৳ {billDue.toFixed(2)}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium capitalize ${badgeCls}`}>
                              {st}
                            </span>
                          </div>
                        </td>
                        <td className={`px-4 py-2.5 text-right text-xs tabular-nums ${s.closing_balance < 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                          {s.closing_balance < 0 ? `Adv ৳ ${Math.abs(s.closing_balance).toFixed(2)}` : `৳ ${s.closing_balance.toFixed(2)}`}
                        </td>
                        {showProfit && (
                          <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                            ৳ {(s.total_profit ?? 0).toFixed(2)}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await api<typeof viewSale>(`/api/sales/${s.id}`);
                              setViewSale(res);
                              setShowDeleteSale(false);
                              setDeleteSaleReason(DELETE_SALE_REASONS[0]);
                              setDeleteSaleConfirm('');
                            }}
                            title="View Memo"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEditDelete && (
                            <button
                              type="button"
                              onClick={() => startEdit(s.id)}
                              title="Edit Memo"
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canShareLinks && (
                            <button
                              type="button"
                              onClick={() =>
                                setShareTarget({
                                  type: 'sale_memo',
                                  key: s.id,
                                  label: `Sales Memo #${s.memo_no}`,
                                  sublabel: `${s.date} · ${s.customer_display_name || s.customer_name || 'Walk-in'}`,
                                })
                              }
                              title="Share Memo Link (WhatsApp / Messenger / SMS / Email)"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await startEdit(s.id);
                              setTimeout(() => window.print(), 300);
                            }}
                            title="Print Memo"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                    {pagedHist.length === 0 && (
                      <tr>
                        <td colSpan={showProfit ? 9 : 8} className="px-4 py-6 text-center text-slate-400">
                          {loading ? 'Loading sales...' : 'No sales records found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <span>Rows per page</span>
                  <select
                    value={histPerPage}
                    onChange={(e) => { setHistPerPage(Number(e.target.value)); setHistPage(1); }}
                    className="px-2 py-1 rounded border border-slate-300 bg-white"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                  <span>
                    Showing {filteredHist.length === 0 ? 0 : (histPage - 1) * histPerPage + 1} to{' '}
                    {Math.min(histPage * histPerPage, filteredHist.length)} of {filteredHist.length} records
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={histPage <= 1}
                    onClick={() => setHistPage((p) => p - 1)}
                    className="px-2 py-1 rounded border border-slate-200 disabled:opacity-40"
                  >
                    &lt;
                  </button>
                  <span>Page {histPage} of {Math.max(1, Math.ceil(filteredHist.length / histPerPage))}</span>
                  <button
                    type="button"
                    disabled={histPage >= Math.ceil(filteredHist.length / histPerPage)}
                    onClick={() => setHistPage((p) => p + 1)}
                    className="px-2 py-1 rounded border border-slate-200 disabled:opacity-40"
                  >
                    &gt;
                  </button>
                </div>
              </div>
            </>
          );
        })()}
      </div>
      </>
      )}

      {viewSale && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-semibold text-slate-800">Sales Memo #{viewSale.sale.memo_no}</h3>
                <div className="text-xs text-slate-500">{viewSale.sale.date} · {viewSale.sale.customer_name || 'Walk-in'}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      type: 'sale_memo',
                      key: viewSale.sale.id,
                      label: `Sales Memo #${viewSale.sale.memo_no}`,
                      sublabel: `${viewSale.sale.date} · ${viewSale.sale.customer_name || 'Walk-in'}`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button type="button" onClick={() => setViewSale(null)} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
              </div>
            </div>
            <table className="w-full text-sm text-left border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Price (৳)</th>
                  <th className="px-3 py-2 text-right">Total (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {viewSale.items.map((it, i) => {
                  const activeGoj = viewSale.goj_per_coil || gojPerCoil;
                  const unitLabel = it.display_unit || it.sell_unit || it.unit || '';
                  const factor =
                    isCoilUnit(it.unit) && unitLabel === 'Goj'
                      ? activeGoj
                      : isCoilUnit(it.unit) && unitLabel === 'Meter'
                      ? 100
                      : 1;
                  const dispQty = it.display_qty !== undefined ? it.display_qty : +(it.qty * factor).toFixed(2);
                  const dispPrice = it.display_price !== undefined ? it.display_price : +(it.unit_price / factor).toFixed(2);
                  return (
                    <tr key={i}>
                      <td className="px-3 py-2 font-medium">{it.product_en}{it.variant_en !== 'Standard' ? ` — ${it.variant_en}` : ''}</td>
                      <td className="px-3 py-2 text-right">{dispQty} {unitLabel}</td>
                      <td className="px-3 py-2 text-right">৳ {dispPrice.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold">৳ {Number(it.line_total).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-100 tabular-nums">
              <div>
                <div className="text-slate-400">Net Total</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">৳ {Number(viewSale.sale.net_total).toFixed(2)}</div>
              </div>
              <div>
                <div className="text-slate-400">Total Paid</div>
                <div className="text-sm font-bold text-emerald-700 mt-0.5">
                  ৳ {Number(viewSale.sale.total_paid ?? viewSale.sale.paid_amount).toFixed(2)}
                </div>
                {Number(viewSale.sale.later_paid ?? 0) > 0 && (
                  <div className="text-[10.5px] text-slate-400">
                    Day 1: ৳{Number(viewSale.sale.paid_amount).toFixed(0)} + Later: ৳{Number(viewSale.sale.later_paid).toFixed(0)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-slate-400">Bill Due</div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-sm font-bold ${Number(viewSale.sale.bill_due ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    ৳ {Number(viewSale.sale.bill_due ?? Math.max(0, Number(viewSale.sale.net_total) - Number(viewSale.sale.paid_amount))).toFixed(2)}
                  </span>
                  {viewSale.sale.payment_status && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium capitalize ${
                      viewSale.sale.payment_status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : viewSale.sale.payment_status === 'partial'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {viewSale.sale.payment_status}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-slate-400">{Number(viewSale.sale.closing_balance) < 0 ? 'Account Advance' : 'Account Balance'}</div>
                <div className={`text-sm font-bold mt-0.5 ${Number(viewSale.sale.closing_balance) < 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                  ৳ {Math.abs(Number(viewSale.sale.closing_balance)).toFixed(2)}
                </div>
              </div>
            </div>
            {(viewSale.linked_payments?.length ?? 0) > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 border-b border-slate-200">
                  Later Payments Applied ({viewSale.linked_payments!.length})
                </div>
                <div className="divide-y divide-slate-100 text-xs tabular-nums">
                  {viewSale.linked_payments!.map((lp) => (
                    <div key={lp.allocation_id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-800">{lp.paid_at}</span>
                        <span className="text-slate-400 ml-2">{lp.account_name}</span>
                        {lp.note && <span className="text-slate-400 ml-2">· {lp.note}</span>}
                      </div>
                      <span className="font-semibold text-emerald-700">+৳ {Number(lp.amount).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Admin-Only Protected Cancel / Delete Sale Memo */}
            {user?.role === 'admin' && (() => {
              const todayStr = new Date().toISOString().slice(0, 10);
              const isPastDate = String(viewSale.sale.date || '') < todayStr;
              const hasLinked = (viewSale.linked_payments?.length ?? 0) > 0;
              const unlocked = !isPastDate || deleteSaleConfirm.trim().toUpperCase() === 'CONFIRM';
              return (
                <div className="pt-3 border-t border-slate-100 print:hidden">
                  {!showDeleteSale ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        {hasLinked
                          ? 'Has linked Khata receipts — unlink them in Customers before deleting.'
                          : 'Entered by mistake? Edit it or cancel/delete cleanly (stock & Khata auto-restore).'}
                      </span>
                      <button
                        type="button"
                        disabled={hasLinked}
                        onClick={() => setShowDeleteSale(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-600 text-xs font-semibold shrink-0 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Cancel / Delete Memo
                      </button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-800">Cancel &amp; Delete Memo #{viewSale.sale.memo_no}</span>
                        <button type="button" onClick={() => setShowDeleteSale(false)} className="text-xs text-rose-600 hover:underline">Close</button>
                      </div>
                      {isPastDate && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <b>Past-date memo ({viewSale.sale.date}):</b> Deleting will restore stock, recalculate FIFO profit, and update Customer Khata &amp; Cash Book from {viewSale.sale.date} onward.
                          </span>
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-semibold text-rose-900 mb-1">Reason *</label>
                        <select
                          value={deleteSaleReason}
                          onChange={(e) => setDeleteSaleReason(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-medium text-slate-800"
                        >
                          {DELETE_SALE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </div>
                      {isPastDate && (
                        <div>
                          <label className="block text-[11px] font-semibold text-rose-900 mb-1">
                            Type <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-200">CONFIRM</span> to unlock *
                          </label>
                          <input
                            type="text"
                            placeholder="Type CONFIRM"
                            value={deleteSaleConfirm}
                            onChange={(e) => setDeleteSaleConfirm(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-xs font-mono font-bold text-rose-700"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!unlocked || deleteSaleBusy}
                        onClick={async () => {
                          setDeleteSaleBusy(true);
                          try {
                            await api(`/api/sales/${viewSale.sale.id}`, {
                              method: 'DELETE',
                              body: JSON.stringify({ reason: deleteSaleReason }),
                            });
                            const deletedNo = viewSale.sale.memo_no;
                            if (editingId === viewSale.sale.id) clearAll();
                            setViewSale(null);
                            setShowDeleteSale(false);
                            setSavedMsg(`Deleted Memo #${deletedNo} — stock, Customer Khata & Cash Book synced.`);
                            setTimeout(() => setSavedMsg(''), 6000);
                            load();
                          } catch (err) {
                            alert(err instanceof Error ? err.message : 'Delete failed');
                          } finally {
                            setDeleteSaleBusy(false);
                          }
                        }}
                        className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-bold transition"
                      >
                        {deleteSaleBusy ? 'Deleting...' : 'Confirm Delete Memo'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
      <UniversalShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
