import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Printer, Save, XCircle, RefreshCw, Eye, Edit2, UserPlus, ChevronDown, ChevronRight, Wallet, AlertTriangle, WifiOff, Share2 } from 'lucide-react';
import UniversalShareModal, { type ShareTarget } from '../components/UniversalShareModal';
import { api, isNetworkError } from '../api';
import { useAuth } from '../AuthContext';
import ProductSearchSelect from '../components/ProductSearchSelect';
import PartySearchSelect from '../components/PartySearchSelect';
import NumInput from '../components/NumInput';

interface VariantOption {
  id: number;
  product_en: string;
  variant_en: string;
  unit: string;
  cost_wac?: number;
  last_purchase_cost?: number;
  last_list_price?: number | null;
  last_discount_pct?: number | null;
  last_basic_pct?: number | null;
  last_spec1_pct?: number | null;
  last_spec2_pct?: number | null;
  last_exact_cost?: number | null;
  sale_price: number;
  discount_pct: number | null;
  discount_spec1_pct?: number | null;
  discount_spec2_pct?: number | null;
  discount_group_id: number | null;
}

interface DiscountGroup {
  id: number;
  name: string;
  percent: number;
}

interface Supplier {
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

interface PurchaseRow {
  id: number;
  memo_no: string;
  date: string;
  supplier_display_name: string | null;
  supplier_name: string;
  final_payable: number;
  paid_amount: number;
  paid_at_memo?: number;
  later_paid?: number;
  total_paid?: number;
  bill_due?: number;
  payment_status?: 'paid' | 'partial' | 'unpaid';
  due_amount: number;
  closing_balance?: number;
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

interface Line {
  variant_id: string;
  unit: string;
  qty: number;
  unit_price: number;
  basic_pct: number;
  spec_pct: number;
  spec2_pct: number;
  selling_price?: number;
  sell_price_touched?: boolean;
  is_free_gift?: boolean;
}

const emptyLine = (): Line => ({
  variant_id: '',
  unit: 'Pcs',
  qty: 0,
  unit_price: 0,
  basic_pct: 0,
  spec_pct: 0,
  spec2_pct: 0,
  selling_price: undefined,
  sell_price_touched: false,
  is_free_gift: false,
});

const UNSAVED_PUR_KEY = 'ijma_purchases_unsaved_v1';
const DELETE_PUR_REASONS = ['Wrong entry', 'Duplicate bill', 'Order cancelled', 'Other'];
const makePurRequestId = () => `pur-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

interface LocalUnsavedPurchase {
  savedAt: string;
  clientRequestId: string;
  date: string;
  supplierId: string;
  phone: string;
  address: string;
  reference: string;
  extraDiscount: string;
  memoDiscPct: string;
  transportCost: string;
  paidAmount: string;
  accountId: string;
  notes: string;
  lines: Line[];
}

export default function PurchasesPage() {
  const { user } = useAuth();
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [groups, setGroups] = useState<DiscountGroup[]>([]);
  const [specGroupId, setSpecGroupId] = useState('');
  const [specGroupPct, setSpecGroupPct] = useState('0');

  const [memoNo, setMemoNo] = useState(`PUR-${Date.now().toString().slice(-4)}`);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierId, setSupplierId] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [previousDue, setPreviousDue] = useState(0);

  const [lines, setLines] = useState<Line[]>(Array.from({ length: 5 }, emptyLine));
  const [extraDiscount, setExtraDiscount] = useState('0');
  const [memoDiscPct, setMemoDiscPct] = useState('0');
  const [transportCost, setTransportCost] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [marginPct, setMarginPct] = useState(10);
  const [editingId, setEditingId] = useState<number | null>(null);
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
  const [accountId, setAccountId] = useState('1');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [clientRequestId, setClientRequestId] = useState(makePurRequestId);
  const [memoNoManual, setMemoNoManual] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [saveNetworkErr, setSaveNetworkErr] = useState('');
  const [pendingLocalRestore, setPendingLocalRestore] = useState<LocalUnsavedPurchase | null>(null);
  const [showDeleteMemo, setShowDeleteMemo] = useState(false);
  const [deleteMemoReason, setDeleteMemoReason] = useState(DELETE_PUR_REASONS[0]);
  const [deleteMemoConfirm, setDeleteMemoConfirm] = useState('');
  const [deleteMemoBusy, setDeleteMemoBusy] = useState(false);
  const [showNewSup, setShowNewSup] = useState(false);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [newSup, setNewSup] = useState({ name: '', phone: '', address: '', opening_due: '0' });
  const [histSearch, setHistSearch] = useState('');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histSupplier, setHistSupplier] = useState('');
  const [histPage, setHistPage] = useState(1);
  const [histPerPage, setHistPerPage] = useState(10);
  const [viewMemo, setViewMemo] = useState<{
    purchase: PurchaseRow & { subtotal: number; group_discount_total: number; net_amount: number; extra_deduction_1_label: string; extra_deduction_1_amount: number; extra_deduction_2_label: string; extra_deduction_2_amount: number; previous_balance?: number; total_payable?: number; closing_balance?: number; notes: string };
    items: Array<{ id: number; product_en: string; variant_en: string; unit: string; qty: number; unit_price: number; discount_pct: number; net_value: number; exact_unit_cost: number; is_free_gift?: number }>;
    linked_payments?: LinkedPaymentItem[];
  } | null>(null);

  const load = () => {
    Promise.all([
      api<{ items: PurchaseRow[] }>('/api/purchases').then((r) => setPurchases(r.items)),
      api<{ items: VariantOption[] }>('/api/catalog/variants').then((r) => setVariants(r.items)),
      api<{ items: Supplier[] }>('/api/parties/suppliers').then((r) => setSuppliers(r.items)),
      api<{ accounts: Account[] }>('/api/settings/accounts').then((r) => setAccounts(r.accounts)),
      api<{ items: DiscountGroup[] }>('/api/catalog/discount-groups').then((r) => setGroups(r.items)),
      api<{ settings: Record<string, string> }>('/api/settings').then((r) => {
        if (r.settings.default_margin_pct) setMarginPct(Number(r.settings.default_margin_pct));
      }),
    ])
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    try {
      const raw = localStorage.getItem(UNSAVED_PUR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalUnsavedPurchase;
        if (parsed && Array.isArray(parsed.lines) && parsed.lines.some((l) => l.variant_id && l.qty > 0)) {
          setPendingLocalRestore(parsed);
        }
      }
    } catch {
      // ignore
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

  // Auto-backup unsaved NEW purchase memo locally so internet drop / browser refresh never loses entered rows
  useEffect(() => {
    if (editingId) return;
    if (!lines.some((l) => l.variant_id && l.qty > 0)) return;
    try {
      const snap: LocalUnsavedPurchase = {
        savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        clientRequestId,
        date,
        supplierId,
        phone,
        address,
        reference,
        extraDiscount,
        memoDiscPct,
        transportCost,
        paidAmount,
        accountId,
        notes,
        lines,
      };
      localStorage.setItem(UNSAVED_PUR_KEY, JSON.stringify(snap));
    } catch {
      // ignore
    }
  }, [editingId, clientRequestId, date, supplierId, phone, address, reference, extraDiscount, memoDiscPct, transportCost, paidAmount, accountId, notes, lines]);

  // Dynamically fetch chronological Previous Due whenever Supplier, Purchase Date, or Edit target changes
  useEffect(() => {
    if (!supplierId) {
      setPreviousDue(0);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      type: 'supplier',
      party_id: supplierId,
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
  }, [supplierId, date, editingId]);

  const handleSupplierChange = (id: string) => {
    setSupplierId(id);
    const s = suppliers.find((x) => x.id === Number(id));
    if (s) {
      setPhone(s.phone || '');
      setAddress(s.address || '');
    } else {
      setPreviousDue(0);
    }
  };

  const updateLine = (idx: number, patch: Partial<Line>) => {
    setLines((prev) => {
      const updated = prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.basic_pct !== undefined) next.basic_pct = Math.min(100, Math.max(0, Number(patch.basic_pct) || 0));
        if (patch.spec_pct !== undefined) next.spec_pct = Math.min(100, Math.max(0, Number(patch.spec_pct) || 0));
        if (patch.spec2_pct !== undefined) next.spec2_pct = Math.min(100, Math.max(0, Number(patch.spec2_pct) || 0));
        if (patch.selling_price !== undefined) {
          next.sell_price_touched = true;
        }
        if (patch.is_free_gift === true) {
          next.unit_price = 0;
          next.basic_pct = 0;
          next.spec_pct = 0;
          next.spec2_pct = 0;
        } else if (patch.is_free_gift === false && next.variant_id) {
          const v = variants.find((x) => x.id === Number(next.variant_id));
          if (v) {
            const hasLastInvoice = v.last_list_price !== null && v.last_list_price !== undefined && v.last_list_price > 0;
            if (hasLastInvoice) {
              next.unit_price = Number(v.last_list_price);
              next.basic_pct =
                v.last_basic_pct !== null && v.last_basic_pct !== undefined
                  ? Number(v.last_basic_pct)
                  : Number(v.last_discount_pct ?? v.discount_pct ?? 0);
              next.spec_pct = v.last_spec1_pct !== null && v.last_spec1_pct !== undefined ? Number(v.last_spec1_pct) : 0;
              next.spec2_pct = v.last_spec2_pct !== null && v.last_spec2_pct !== undefined ? Number(v.last_spec2_pct) : 0;
            } else {
              next.unit_price = v.cost_wac ?? 0;
              next.basic_pct = v.discount_pct ?? 0;
              next.spec_pct = v.discount_spec1_pct ?? 0;
              next.spec2_pct = v.discount_spec2_pct ?? 0;
            }
          }
        }
        if (patch.variant_id === '') {
          next.qty = 0;
          next.unit_price = 0;
          next.basic_pct = 0;
          next.spec_pct = 0;
          next.spec2_pct = 0;
          next.selling_price = undefined;
          next.sell_price_touched = false;
          next.is_free_gift = false;
        } else if (patch.variant_id) {
          const v = variants.find((x) => x.id === Number(patch.variant_id));
          if (v) {
            next.unit = v.unit || 'Pcs';
            const hasLastInvoice = v.last_list_price !== null && v.last_list_price !== undefined && v.last_list_price > 0;
            if (hasLastInvoice) {
              // Auto-fill exact original invoice rate + its actual Basic/Spec % (never double-discount!)
              next.unit_price = Number(v.last_list_price);
              next.basic_pct =
                v.last_basic_pct !== null && v.last_basic_pct !== undefined
                  ? Number(v.last_basic_pct)
                  : Number(v.last_discount_pct ?? v.discount_pct ?? 0);
              next.spec_pct =
                v.last_spec1_pct !== null && v.last_spec1_pct !== undefined
                  ? Number(v.last_spec1_pct)
                  : 0;
              next.spec2_pct =
                v.last_spec2_pct !== null && v.last_spec2_pct !== undefined
                  ? Number(v.last_spec2_pct)
                  : 0;
            } else {
              // Brand-new product with no past purchase history
              next.unit_price = v.cost_wac ?? 0;
              next.basic_pct = v.discount_pct ?? 0;
              next.spec_pct = v.discount_spec1_pct ?? 0;
              next.spec2_pct = v.discount_spec2_pct ?? 0;
            }
            // Keep existing master selling price untouched unless product has no price yet (<= 0)
            next.selling_price = v.sale_price > 0 ? Number(v.sale_price) : undefined;
            next.sell_price_touched = false;
            if (next.qty === 0) next.qty = 1;
          }
        }
        return next;
      });
      if (patch.variant_id && idx === prev.length - 1) {
        return [...updated, emptyLine()];
      }
      return updated;
    });
  };

  const lineNet = (l: Line) =>
    l.is_free_gift
      ? 0
      : l.qty *
        l.unit_price *
        (1 - l.basic_pct / 100) *
        (1 - l.spec_pct / 100) *
        (1 - l.spec2_pct / 100);

  const subtotal = lines.reduce((s, l) => s + lineNet(l), 0);
  const disc = Number(extraDiscount || 0);
  const memoPctAmt = Number(((subtotal * Number(memoDiscPct || 0)) / 100).toFixed(2));
  const transport = Number(transportCost || 0);
  const paid = Number(paidAmount || 0);
  const finalPayable = Math.max(0, subtotal - disc - memoPctAmt + transport);
  const allocationFactor = subtotal > 0 ? finalPayable / subtotal : 1;
  const laterPaidRaw = editingId
    ? Math.round(editLinkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100
    : 0;
  const maxLaterApplicable = Math.max(0, Math.round((finalPayable - paid) * 100) / 100);
  const effectiveLaterPaid = Math.min(laterPaidRaw, maxLaterApplicable);
  const excessLaterPaid = Math.max(0, Math.round((laterPaidRaw - maxLaterApplicable) * 100) / 100);
  const totalPaidThisBill = Math.round((paid + effectiveLaterPaid) * 100) / 100;
  const billRemainingDue = Math.max(0, Math.round((finalPayable - totalPaidThisBill) * 100) / 100);
  const billPayStatus: 'paid' | 'partial' | 'unpaid' =
    finalPayable <= 0.005 || billRemainingDue <= 0.005 ? 'paid' : totalPaidThisBill > 0.005 ? 'partial' : 'unpaid';
  const dueAmount = Math.round((finalPayable + previousDue - totalPaidThisBill) * 100) / 100;

  const clearAll = () => {
    setEditingId(null);
    setEditLinkedPayments([]);
    setShowPayHist(false);
    setShowQuickPay(false);
    setMemoNo(`PUR-${Date.now().toString().slice(-4)}`);
    setMemoNoManual(false);
    setClientRequestId(makePurRequestId());
    setSaveNetworkErr('');
    setSupplierId('');
    setPhone('');
    setAddress('');
    setReference('');
    setPreviousDue(0);
    setLines(Array.from({ length: 5 }, emptyLine));
    setExtraDiscount('0');
    setMemoDiscPct('0');
    setTransportCost('0');
    setPaidAmount('0');
    setNotes('');
    try {
      localStorage.removeItem(UNSAVED_PUR_KEY);
    } catch {
      // ignore
    }
    setPendingLocalRestore(null);
  };

  const restoreLocalBackup = () => {
    if (!pendingLocalRestore) return;
    const b = pendingLocalRestore;
    setEditingId(null);
    setClientRequestId(b.clientRequestId || makePurRequestId());
    setDate(b.date || new Date().toISOString().slice(0, 10));
    setSupplierId(b.supplierId || '');
    setPhone(b.phone || '');
    setAddress(b.address || '');
    setReference(b.reference || '');
    setExtraDiscount(b.extraDiscount || '0');
    setMemoDiscPct(b.memoDiscPct || '0');
    setTransportCost(b.transportCost || '0');
    setPaidAmount(b.paidAmount || '0');
    setAccountId(b.accountId || '1');
    setNotes(b.notes || '');
    setLines(b.lines.length > 0 ? b.lines : Array.from({ length: 5 }, emptyLine));
    setPendingLocalRestore(null);
  };

  const filteredHist = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return purchases.filter((p) => {
      const supName = (p.supplier_display_name || p.supplier_name || '').toLowerCase();
      const matchSearch = !q || supName.includes(q) || p.memo_no.toLowerCase().includes(q);
      const matchFrom = !histFrom || p.date >= histFrom;
      const matchTo = !histTo || p.date <= histTo;
      const matchSup = !histSupplier || (p.supplier_display_name || p.supplier_name) === histSupplier;
      return matchSearch && matchFrom && matchTo && matchSup;
    });
  }, [purchases, histSearch, histFrom, histTo, histSupplier]);

  const startEdit = async (id: number) => {
    const res = await api<{
      purchase: {
        id: number;
        memo_no: string;
        supplier_id: number | null;
        date: string;
        extra_deduction_1_amount: number;
        extra_deduction_2_label?: string;
        extra_deduction_2_amount: number;
        transport_cost: number;
        paid_amount: number;
        due_amount?: number;
        previous_balance?: number;
        account_id: number | null;
        notes: string;
      };
      items: Array<{
        variant_id: number;
        unit: string;
        qty: number;
        unit_price: number;
        discount_pct: number;
        selling_price: number;
        is_free_gift?: number;
      }>;
      linked_payments?: LinkedPaymentItem[];
    }>(`/api/purchases/${id}`);
    const p = res.purchase;
    setEditingId(p.id);
    setEditLinkedPayments(res.linked_payments || []);
    setShowPayHist(false);
    setShowQuickPay(false);
    setMemoNo(p.memo_no);
    setDate(p.date);
    setSupplierId(p.supplier_id ? String(p.supplier_id) : '');
    const sup = suppliers.find((s) => s.id === Number(p.supplier_id));
    setPhone(sup?.phone || '');
    setAddress(sup?.address || '');
    setPreviousDue(Number(p.previous_balance ?? 0));
    setExtraDiscount(String(p.extra_deduction_1_amount || 0));
    setMemoDiscPct(p.extra_deduction_2_label ? String(p.extra_deduction_2_label).replace('%', '') : '0');
    setTransportCost(String(p.transport_cost || 0));
    setPaidAmount(String(p.paid_amount || 0));
    setAccountId(p.account_id ? String(p.account_id) : '1');
    const noteStr = p.notes || '';
    if (noteStr.includes(' | ')) {
      const [refPart, ...rest] = noteStr.split(' | ');
      setReference(refPart);
      setNotes(rest.join(' | '));
    } else {
      setReference('');
      setNotes(noteStr);
    }
    setLines(
      res.items.length > 0
        ? res.items.map((it) => {
            const raw = it as typeof it & { basic_pct?: number | null; spec1_pct?: number | null; spec2_pct?: number | null; is_free_gift?: number };
            const isGift = Boolean(raw.is_free_gift);
            return {
              variant_id: String(it.variant_id),
              unit: it.unit || 'Pcs',
              qty: it.qty,
              unit_price: isGift ? 0 : it.unit_price,
              basic_pct: isGift ? 0 : raw.basic_pct !== null && raw.basic_pct !== undefined ? Number(raw.basic_pct) : it.discount_pct,
              spec_pct: isGift ? 0 : raw.spec1_pct !== null && raw.spec1_pct !== undefined ? Number(raw.spec1_pct) : 0,
              spec2_pct: isGift ? 0 : raw.spec2_pct !== null && raw.spec2_pct !== undefined ? Number(raw.spec2_pct) : 0,
              selling_price: it.selling_price || undefined,
              sell_price_touched: false,
              is_free_gift: isGift,
            };
          })
        : Array.from({ length: 5 }, emptyLine)
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const valid = lines.filter((l) => l.variant_id && l.qty > 0);
    if (valid.length === 0) {
      alert('Please select at least one product with quantity > 0.');
      return;
    }

    // Mistake Guards before saving! (Skip ৳0 price prompt for explicit Free Gift items)
    const zeroPriceLines = valid.filter((l) => !l.is_free_gift && Number(l.unit_price || 0) <= 0);
    if (zeroPriceLines.length > 0) {
      if (!confirm(`${zeroPriceLines.length} item(s) have Price = ৳0. Are you sure you want to save with ৳0 purchase price?`)) {
        return;
      }
    }
    if (!supplierId && finalPayable - paid > 0.01) {
      alert(
        `Unpaid Due of ৳${(finalPayable - paid).toFixed(2)} cannot be saved without a Supplier.\n\nPlease select a Supplier / SR, or click "Full Bill" to pay in cash.`
      );
      return;
    }
    if (editingId) {
      if (!confirm(`Update existing Purchase Memo #${memoNo} (${date})?\n\nStock, FIFO costs, and supplier ledger will be recalculated.`)) {
        return;
      }
    }

    setSaving(true);
    setSaveNetworkErr('');
    const url = editingId ? `/api/purchases/${editingId}` : '/api/purchases';
    const method = editingId ? 'PUT' : 'POST';
    const selSup = suppliers.find((s) => String(s.id) === String(supplierId));
    try {
      const res = await api<{
        memo_no: string;
        deduplicated?: boolean;
        recalc?: { affected_sales_count?: number; profit_delta?: number };
        party_recalc?: { affected_later_memos_count?: number };
      }>(url, {
      method,
      body: JSON.stringify({
        client_request_id: !editingId ? clientRequestId : undefined,
        memo_no: memoNo,
        memo_no_manual: memoNoManual,
        supplier_id: supplierId ? Number(supplierId) : null,
        supplier_name: selSup?.name || '',
        date,
        extra_deduction_1_label: 'Extra Discount',
        extra_deduction_1_amount: disc,
        extra_deduction_2_label: memoDiscPct ? `${memoDiscPct}%` : '',
        extra_deduction_2_amount: memoPctAmt,
        transport_cost: transport,
        paid_amount: paid,
        account_id: accountId ? Number(accountId) : 1,
        notes: reference ? `${reference}${notes ? ' | ' + notes : ''}` : notes,
        items: valid.map((l) => {
          const isGift = Boolean(l.is_free_gift);
          const combinedPct = isGift
            ? 0
            : (1 -
                (1 - l.basic_pct / 100) *
                  (1 - l.spec_pct / 100) *
                  (1 - l.spec2_pct / 100)) *
              100;
          const exactCost = !isGift && l.qty > 0 ? (lineNet(l) * allocationFactor) / l.qty : 0;
          const autoSell = Number((exactCost * (1 + marginPct / 100)).toFixed(2));
          return {
            variant_id: Number(l.variant_id),
            qty: Number(l.qty),
            unit_price: isGift ? 0 : Number(l.unit_price),
            discount_pct: Number(combinedPct.toFixed(2)),
            basic_pct: isGift ? 0 : Number(l.basic_pct || 0),
            spec1_pct: isGift ? 0 : Number(l.spec_pct || 0),
            spec2_pct: isGift ? 0 : Number(l.spec2_pct || 0),
            selling_price: l.selling_price ?? autoSell,
            update_sale_price: Boolean(l.sell_price_touched),
            is_free_gift: isGift,
          };
        }),
      }),
    });

      const affected = res.recalc?.affected_sales_count || 0;
      const delta = res.recalc?.profit_delta || 0;
      const recalcNote =
        affected > 0
          ? ` (${affected} related sale${affected > 1 ? 's' : ''} recalculated, Profit Δ: ${delta >= 0 ? '+' : ''}৳${delta.toFixed(2)})`
          : '';
      const laterMemos = res.party_recalc?.affected_later_memos_count || 0;
      const supCascade =
        laterMemos > 0 ? ` · ${laterMemos} later supplier memo${laterMemos > 1 ? 's' : ''} synced` : '';
      setSavedMsg(
        res.deduplicated
          ? `Purchase #${res.memo_no} was already saved on the server — duplicate prevented!`
          : `${editingId ? 'Updated' : 'Saved'} Purchase #${res.memo_no} & synced FIFO cost${recalcNote}${supCascade}`
      );
      setTimeout(() => setSavedMsg(''), 6000);
      clearAll();
      load();
    } catch (err) {
      if (isNetworkError(err)) {
        setSaveNetworkErr(err instanceof Error ? err.message : 'No internet connection. Your purchase memo is safe — click Retry when connected.');
      } else {
        alert(err instanceof Error ? err.message : 'Failed to save purchase memo');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Purchase Memo</h1>
          <p className="text-xs text-slate-400 mt-0.5">Create or edit supplier purchase invoices &amp; auto-sync FIFO stock cost</p>
        </div>
        {savedMsg && (
          <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
            {savedMsg}
          </div>
        )}
      </div>

      {!isOnline && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2 print:hidden">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>You are currently offline. Your purchase memo is auto-saved locally in this browser — click Save Memo once internet returns (duplicate save is automatically prevented).</span>
        </div>
      )}

      {pendingLocalRestore && !editingId && (
        <div className="px-4 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span>
            <b>Unsaved Purchase Backup Found</b> (saved locally at {pendingLocalRestore.savedAt} ·{' '}
            {pendingLocalRestore.lines.filter((l) => l.variant_id && l.qty > 0).length} item(s)).
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={restoreLocalBackup} className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              Restore Purchase
            </button>
            <button
              type="button"
              onClick={() => {
                try { localStorage.removeItem(UNSAVED_PUR_KEY); } catch { /* ignore */ }
                setPendingLocalRestore(null);
              }}
              className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 font-semibold"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Purchase Information */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
        <div className="text-sm font-bold text-slate-900">Purchase Information</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Memo No *</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={memoNo}
                onChange={(e) => {
                  setMemoNo(e.target.value);
                  setMemoNoManual(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
              />
              <button
                type="button"
                onClick={() => {
                  setMemoNo(`PUR-${Date.now().toString().slice(-4)}`);
                  setMemoNoManual(false);
                }}
                className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 print:hidden"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Supplier / SR Name</label>
            <div className="flex gap-1.5">
              <PartySearchSelect
                parties={suppliers}
                value={supplierId}
                onChange={handleSupplierChange}
                placeholder="Search supplier / SR..."
                emptyLabel="Cash Purchase / No Supplier"
              />
              <button
                type="button"
                onClick={() => setShowNewSup(true)}
                title="Add New Supplier"
                className="px-2.5 py-2 rounded-xl border border-[#eceef5] bg-[#f8f9fc] hover:bg-indigo-50 text-indigo-600 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              placeholder="Enter phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Billing Address</label>
            <input
              type="text"
              placeholder="Enter supplier address (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Reference (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Bill No, Challan No, Note..."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      </div>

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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">Products</div>
            <div className="flex items-center gap-2 print:hidden">
              <select
                value={specGroupId}
                onChange={(e) => setSpecGroupId(e.target.value)}
                className="px-2 py-1 rounded-lg border border-slate-300 text-xs"
              >
                <option value="">Group Special Disc...</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <input
                type="number"
                step="0.1"
                placeholder="Spec %"
                value={specGroupPct}
                onChange={(e) => setSpecGroupPct(e.target.value)}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!specGroupId) return;
                  const gid = Number(specGroupId);
                  const pct = Number(specGroupPct || 0);
                  setLines((prev) =>
                    prev.map((l) => {
                      const v = variants.find((x) => x.id === Number(l.variant_id));
                      return v && v.discount_group_id === gid ? { ...l, spec_pct: pct } : l;
                    })
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Apply
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2 text-left w-8">#</th>
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-left w-16">Unit</th>
                  <th className="py-2 text-left w-20">Qty</th>
                  <th className="py-2 text-left w-24">Price (৳)</th>
                  <th className="py-2 text-left w-16">Basic%</th>
                  <th className="py-2 text-left w-16">Spec 1%</th>
                  <th className="py-2 text-left w-16">Spec 2%</th>
                  <th className="py-2 text-right w-24">Total (৳)</th>
                  <th className="py-2 text-left w-24">Sell Price</th>
                  <th className="py-2 w-8 print:hidden"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((l, idx) => {
                  const selV = l.variant_id ? variants.find((x) => x.id === Number(l.variant_id)) : undefined;
                  return (
                  <tr key={idx} className={l.is_free_gift ? 'bg-emerald-50/45' : undefined}>
                    <td className="py-2 text-slate-400">{idx + 1}</td>
                    <td className="py-2 pr-2">
                      <ProductSearchSelect
                        variants={variants}
                        value={l.variant_id}
                        onChange={(variantId) => updateLine(idx, { variant_id: variantId })}
                        placeholder="Search product..."
                      />
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {l.variant_id && (
                          <button
                            type="button"
                            onClick={() => updateLine(idx, { is_free_gift: !l.is_free_gift })}
                            title={
                              l.is_free_gift
                                ? 'Marked as Company Free Gift (৳0 cost — does NOT change purchase rate!)'
                                : 'Click to mark as Company Free Gift / Bonus (৳0 cost)'
                            }
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition print:hidden ${
                              l.is_free_gift
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                            }`}
                          >
                            <span>🎁 {l.is_free_gift ? 'FREE GIFT · ৳0' : 'Gift'}</span>
                          </button>
                        )}
                        {selV && !l.is_free_gift && selV.last_list_price != null && selV.last_list_price > 0 && (
                          <div className="text-[10.5px] text-slate-400 tabular-nums">
                            Last bill: <span className="font-semibold text-slate-600">৳{Number(selV.last_list_price).toFixed(2)}</span>
                            {Number(selV.last_discount_pct || 0) > 0 && (
                              <> − <span className="font-semibold text-indigo-600">{Number(selV.last_discount_pct)}%</span></>
                            )}
                            {selV.last_exact_cost != null && (
                              <> (Net ৳{Number(selV.last_exact_cost).toFixed(2)})</>
                            )}
                          </div>
                        )}
                        {l.is_free_gift && (
                          <span className="text-[10px] font-medium text-emerald-700">
                            100% profit on sale · Rate stays unchanged
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-2 text-xs text-slate-500">{l.unit}</td>
                    <td className="py-2 pr-2">
                      <NumInput
                        min={0}
                        value={l.qty}
                        onChange={(val) => updateLine(idx, { qty: val })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      {l.is_free_gift ? (
                        <div className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-100/70 text-emerald-800 text-xs font-bold text-center">
                          FREE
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
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        step="0.1"
                        disabled={Boolean(l.is_free_gift)}
                        value={l.is_free_gift ? 0 : l.basic_pct}
                        onChange={(e) => updateLine(idx, { basic_pct: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 text-sm"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        step="0.1"
                        disabled={Boolean(l.is_free_gift)}
                        value={l.is_free_gift ? 0 : l.spec_pct}
                        onChange={(e) => updateLine(idx, { spec_pct: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 text-sm"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        step="0.1"
                        disabled={Boolean(l.is_free_gift)}
                        value={l.is_free_gift ? 0 : l.spec2_pct}
                        onChange={(e) => updateLine(idx, { spec2_pct: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 text-sm"
                      />
                    </td>
                    <td className={`py-2 text-right font-semibold ${l.is_free_gift ? 'text-emerald-700' : ''}`}>
                      {l.is_free_gift ? '0.00' : lineNet(l).toFixed(2)}
                    </td>
                    <td className="py-2 pl-2">
                      <input
                        type="number"
                        step="0.01"
                        title={
                          l.sell_price_touched
                            ? 'Edited — will update product master selling price'
                            : 'Existing selling price (edit to update master price)'
                        }
                        value={
                          l.selling_price !== undefined
                            ? l.selling_price
                            : l.qty > 0
                            ? Number((((lineNet(l) * allocationFactor) / l.qty) * (1 + marginPct / 100)).toFixed(2))
                            : 0
                        }
                        onChange={(e) => updateLine(idx, { selling_price: Number(e.target.value) })}
                        className={`w-full px-2 py-1.5 rounded-lg border text-sm font-medium ${
                          l.sell_price_touched
                            ? 'border-indigo-400 bg-indigo-50/40 text-indigo-900'
                            : 'border-emerald-300 bg-emerald-50/40'
                        }`}
                      />
                    </td>
                    <td className="py-2 text-center print:hidden">
                      <button
                        type="button"
                        onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
          </div>
        </div>

        {/* Right 1/3: Sticky Mistake-Proof Summary (Bill -> Pay -> Balance) */}
        {(() => {
          const totalWithPrev = finalPayable + previousDue;
          const fullBillPay = Math.max(0, +(finalPayable - effectiveLaterPaid).toFixed(2));
          const fullWithPrevPay = Math.max(0, +(totalWithPrev - effectiveLaterPaid).toFixed(2));
          const maxExpectedPay = Math.max(finalPayable, totalWithPrev);
          const overpaidAmt = paid > 0 && totalPaidThisBill > maxExpectedPay + 0.01
            ? +(totalPaidThisBill - maxExpectedPay).toFixed(2)
            : 0;
          const discHighWarn = disc > 0 && subtotal > 0 && disc > subtotal * 0.35;
          const transportHighWarn = transport > 0 && subtotal > 0 && transport > subtotal * 0.35;

          return (
            <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-3.5 lg:sticky lg:top-20">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-900">Purchase Summary</div>
                {editingId && (
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                    Editing #{memoNo}
                  </span>
                )}
              </div>

              {/* 1. Clean Neutral Bill Calculation */}
              <div className="rounded-xl border border-[#eef0f6] bg-[#fafbfe] divide-y divide-[#f1f3f9] text-[13px] tabular-nums">
                <div className="flex justify-between items-center px-3.5 py-2.5 text-slate-600">
                  <span>Sub Total</span>
                  <span className="font-bold text-slate-900">৳ {subtotal.toFixed(2)}</span>
                </div>

                <div className="px-3.5 py-2 space-y-1">
                  <div className="flex justify-between items-center gap-2 text-slate-600">
                    <span className="text-xs">− Extra Discount (৳)</span>
                    <NumInput
                      value={extraDiscount}
                      onChange={(val) => setExtraDiscount(String(val))}
                      className="w-24 px-2.5 py-1 rounded-lg border border-[#e6e9f2] bg-white text-right text-xs font-semibold text-rose-600 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  {discHighWarn && (
                    <div className="text-[10.5px] text-amber-700 flex items-center gap-1 font-medium">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> High discount — did you mean Cash Paid?
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-center gap-2 px-3.5 py-2 text-slate-600">
                  <span className="text-xs">− Memo Disc % ({memoPctAmt.toFixed(2)})</span>
                  <input
                    type="number"
                    step="0.1"
                    value={memoDiscPct}
                    onChange={(e) => setMemoDiscPct(e.target.value)}
                    className="w-24 px-2.5 py-1 rounded-lg border border-[#e6e9f2] bg-white text-right text-xs font-semibold text-rose-600 focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <div className="px-3.5 py-2 space-y-1">
                  <div className="flex justify-between items-center gap-2 text-slate-600">
                    <span className="text-xs">+ Transport / Other</span>
                    <NumInput
                      value={transportCost}
                      onChange={(val) => setTransportCost(String(val))}
                      className="w-24 px-2.5 py-1 rounded-lg border border-[#e6e9f2] bg-white text-right text-xs font-semibold text-slate-800 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  {transportHighWarn && (
                    <div className="text-[10.5px] text-amber-700 flex items-center gap-1 font-medium">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> High transport cost — did you mean Cash Paid?
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-center px-3.5 py-2.5 bg-white">
                  <span className="font-semibold text-slate-700">This Bill Payable</span>
                  <span className="font-extrabold text-slate-900">৳ {finalPayable.toFixed(2)}</span>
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

              {/* 2. Total Payable Bar */}
              <div className="flex justify-between items-center px-4 py-3 rounded-xl bg-indigo-50/90 border border-indigo-200/80 text-indigo-950 tabular-nums">
                <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                  {previousDue !== 0 ? 'Total Payable (with Prev)' : 'Total Payable'}
                </div>
                <span className="text-lg font-extrabold text-indigo-700">৳ {totalWithPrev.toFixed(2)}</span>
              </div>

              {/* 3. HERO CASH PAID SPOTLIGHT BOX */}
              <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/75 p-3.5 space-y-2.5 shadow-[0_4px_16px_rgba(16,185,129,0.12)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-emerald-900">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-extrabold uppercase tracking-wide">
                      {editingId ? 'Cash Paid (Day 1)' : 'Cash Paid (নগদ প্রদান)'}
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
                    <span>Overpaid by ৳ {overpaidAmt.toFixed(2)} — check amount or advance</span>
                  </div>
                )}
              </div>

              {/* 4. Paid Later & Total Paid (ONLY shown when editing) */}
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
                          {editLinkedPayments.length} payment{editLinkedPayments.length > 1 ? 's' : ''} ({showPayHist ? 'Hide' : 'View'})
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

              {/* 5. Final Balance Result */}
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

              {!supplierId && finalPayable - paid > 0.01 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-800 flex items-center gap-1.5 print:hidden">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Unpaid Due (৳{(finalPayable - paid).toFixed(2)}) requires selecting a Supplier, or click Full Bill.</span>
                </div>
              )}

              {saveNetworkErr && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1 text-xs text-amber-900 print:hidden">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800">
                    <WifiOff className="w-4 h-4 shrink-0" />
                    <span>Connection Issue — Purchase Kept Safe</span>
                  </div>
                  <p className="text-[11px]">{saveNetworkErr}</p>
                </div>
              )}

              <div className="space-y-2 pt-1 print:hidden">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-bold text-sm shadow-sm shadow-indigo-500/25 transition"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : saveNetworkErr ? 'Retry Save Memo' : editingId ? 'Update Memo' : 'Save Memo'}</span>
                  <span className="text-[10px] font-medium opacity-75 hidden sm:inline">(Ctrl+Enter)</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs transition"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Memo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const hasWork = lines.some((l) => l.variant_id && l.qty > 0);
                      if (hasWork && !confirm(editingId ? 'Discard unsaved edits to this memo?' : 'Clear all entered items in this purchase form?')) {
                        return;
                      }
                      clearAll();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-xs transition"
                  >
                    <XCircle className="w-3.5 h-3.5" /> {editingId ? 'Cancel Edit' : 'Clear All'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </form>

      {/* Collapsible Payment History Section at Bottom of Memo */}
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
                <span>Payment History (Memo #{memoNo})</span>
                <span className="text-xs font-normal text-slate-500 tabular-nums">
                  · {totalEntries} payment{totalEntries !== 1 ? 's' : ''} · Total Paid <b className="text-emerald-700">৳ {totalPaidThisBill.toFixed(2)}</b>
                </span>
              </button>
              <div className="flex items-center gap-2 print:hidden">
                {supplierId && billRemainingDue > 0.005 && (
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
                    <Plus className="w-3.5 h-3.5" /> Record Payment
                  </button>
                )}
              </div>
            </div>

            {showPayHist && (
              <div className="p-4 border-t border-slate-200 space-y-3">
                {showQuickPay && supplierId && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end print:hidden">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Pay Amount (৳)</label>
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
                            await api(`/api/parties/supplier/${supplierId}/payments`, {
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
                            const refreshed = await api<{ linked_payments?: LinkedPaymentItem[] }>(`/api/purchases/${editingId}`);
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
                          <td className="px-3 py-2 text-slate-400">Cash paid at purchase</td>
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
                            No payments recorded on this memo yet.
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

      {/* Purchase History */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4 print:hidden">
        <div>
          <div className="text-sm font-bold text-slate-900">Purchase History</div>
          <p className="text-xs text-slate-400">View, edit, or delete previous purchase memos</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Search by supplier or memo..."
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
            value={histSupplier}
            onChange={(e) => { setHistSupplier(e.target.value); setHistPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          >
            <option value="">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.name}>{s.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => { setHistSearch(''); setHistFrom(''); setHistTo(''); setHistSupplier(''); setHistPage(1); }}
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
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Memo No</th>
                      <th className="px-4 py-2.5">Supplier</th>
                      <th className="px-4 py-2.5 text-right">Total (৳)</th>
                      <th className="px-4 py-2.5 text-right">Total Paid (৳)</th>
                      <th className="px-4 py-2.5 text-right">Bill Due (৳)</th>
                      <th className="px-4 py-2.5 text-right">Account Bal.</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedHist.map((p, idx) => {
                      const later = Number(p.later_paid ?? 0);
                      const totPaid = Number(p.total_paid ?? p.paid_amount ?? 0);
                      const billDue = Number(p.bill_due ?? Math.max(0, p.final_payable - totPaid));
                      const acctBal = Number(p.closing_balance ?? p.due_amount ?? 0);
                      const st = p.payment_status || (billDue <= 0.005 ? 'paid' : totPaid > 0 ? 'partial' : 'unpaid');
                      const badgeCls =
                        st === 'paid'
                          ? 'bg-emerald-100 text-emerald-800'
                          : st === 'partial'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800';
                      return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-400">{(histPage - 1) * histPerPage + idx + 1}</td>
                        <td className="px-4 py-2.5 text-slate-600">{p.date}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{p.memo_no}</td>
                        <td className="px-4 py-2.5 text-slate-700">{p.supplier_display_name || p.supplier_name || '—'}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">৳ {p.final_payable.toFixed(2)}</td>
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
                        <td className={`px-4 py-2.5 text-right text-xs tabular-nums ${acctBal < 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                          {acctBal < 0 ? `Adv ৳ ${Math.abs(acctBal).toFixed(2)}` : `৳ ${acctBal.toFixed(2)}`}
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              api<typeof viewMemo>(`/api/purchases/${p.id}`).then((res) => {
                                setViewMemo(res);
                                setShowDeleteMemo(false);
                                setDeleteMemoReason(DELETE_PUR_REASONS[0]);
                                setDeleteMemoConfirm('');
                              })
                            }
                            title="View Memo"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(p.id)}
                            title="Edit Memo"
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setShareTarget({
                                type: 'purchase_memo',
                                key: p.id,
                                label: `Purchase Memo #${p.memo_no}`,
                                sublabel: `${p.date} · ${p.supplier_display_name || p.supplier_name || 'Supplier'}`,
                              })
                            }
                            title="Share Purchase Memo (WhatsApp / Messenger / SMS / Email)"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await startEdit(p.id);
                              setTimeout(() => window.print(), 300);
                            }}
                            title="Print"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                    {pagedHist.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-4 py-6 text-center text-slate-400">
                          {loading ? 'Loading purchases...' : 'No purchases recorded yet.'}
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
      {/* View Purchase Memo Modal */}
      {viewMemo && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Purchase Memo #{viewMemo.purchase.memo_no}
                </h3>
                <p className="text-xs text-slate-500">
                  {viewMemo.purchase.date} · {viewMemo.purchase.supplier_display_name || viewMemo.purchase.supplier_name || '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      type: 'purchase_memo',
                      key: viewMemo.purchase.id,
                      label: `Purchase Memo #${viewMemo.purchase.memo_no}`,
                      sublabel: `${viewMemo.purchase.date} · ${viewMemo.purchase.supplier_display_name || viewMemo.purchase.supplier_name || 'Supplier'}`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
                <button onClick={() => setViewMemo(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                  ✕
                </button>
              </div>
            </div>
            <div className="overflow-y-auto flex-1 border border-slate-200 rounded-lg">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Disc%</th>
                    <th className="px-3 py-2 text-right">Net</th>
                    <th className="px-3 py-2 text-right">Exact Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewMemo.items.map((it) => (
                    <tr key={it.id} className={it.is_free_gift ? 'bg-emerald-50/40' : undefined}>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        <span>{it.product_en}</span>
                        {it.is_free_gift === 1 && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            🎁 FREE GIFT
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">{it.qty} {it.unit}</td>
                      <td className="px-3 py-2 text-right">{it.is_free_gift === 1 ? 'FREE' : `৳ ${it.unit_price.toFixed(2)}`}</td>
                      <td className="px-3 py-2 text-right">{it.is_free_gift === 1 ? '—' : `${it.discount_pct}%`}</td>
                      <td className="px-3 py-2 text-right">৳ {it.net_value.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">৳ {it.exact_unit_cost.toFixed(2)}</td>
                    </tr>
                  ))}
                  {viewMemo.items.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                        Summary-only memo (no line items).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-100 tabular-nums">
              <div>
                <div className="text-slate-400">Final Payable</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">৳ {viewMemo.purchase.final_payable.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-slate-400">Total Paid</div>
                <div className="text-sm font-bold text-emerald-700 mt-0.5">
                  ৳ {Number(viewMemo.purchase.total_paid ?? viewMemo.purchase.paid_amount).toFixed(2)}
                </div>
                {Number(viewMemo.purchase.later_paid ?? 0) > 0 && (
                  <div className="text-[10.5px] text-slate-400">
                    Day 1: ৳{viewMemo.purchase.paid_amount.toFixed(0)} + Later: ৳{Number(viewMemo.purchase.later_paid).toFixed(0)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-slate-400">Bill Due</div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-sm font-bold ${Number(viewMemo.purchase.bill_due ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    ৳ {Number(viewMemo.purchase.bill_due ?? Math.max(0, viewMemo.purchase.final_payable - viewMemo.purchase.paid_amount)).toFixed(2)}
                  </span>
                  {viewMemo.purchase.payment_status && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium capitalize ${
                      viewMemo.purchase.payment_status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : viewMemo.purchase.payment_status === 'partial'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {viewMemo.purchase.payment_status}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-slate-400">{Number(viewMemo.purchase.closing_balance ?? viewMemo.purchase.due_amount) < 0 ? 'Account Advance' : 'Account Balance'}</div>
                <div className={`text-sm font-bold mt-0.5 ${Number(viewMemo.purchase.closing_balance ?? viewMemo.purchase.due_amount) < 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                  ৳ {Math.abs(Number(viewMemo.purchase.closing_balance ?? viewMemo.purchase.due_amount)).toFixed(2)}
                </div>
              </div>
            </div>
            {(viewMemo.linked_payments?.length ?? 0) > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 border-b border-slate-200">
                  Later Payments Applied ({viewMemo.linked_payments!.length})
                </div>
                <div className="divide-y divide-slate-100 text-xs tabular-nums">
                  {viewMemo.linked_payments!.map((lp) => (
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

            {/* Admin-Only Protected Cancel / Delete Purchase Memo */}
            {user?.role === 'admin' && (() => {
              const todayStr = new Date().toISOString().slice(0, 10);
              const isPastDate = String(viewMemo.purchase.date || '') < todayStr;
              const hasLinked = (viewMemo.linked_payments?.length ?? 0) > 0;
              const unlocked = !isPastDate || deleteMemoConfirm.trim().toUpperCase() === 'CONFIRM';
              return (
                <div className="pt-3 border-t border-slate-100 print:hidden">
                  {!showDeleteMemo ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        {hasLinked
                          ? 'Has linked Khata payments — unlink them in Suppliers before deleting.'
                          : 'Entered by mistake? Only allowed if purchased items have not been sold yet.'}
                      </span>
                      <button
                        type="button"
                        disabled={hasLinked}
                        onClick={() => setShowDeleteMemo(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-600 text-xs font-semibold shrink-0 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Cancel / Delete Memo
                      </button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-800">Cancel &amp; Delete Purchase #{viewMemo.purchase.memo_no}</span>
                        <button type="button" onClick={() => setShowDeleteMemo(false)} className="text-xs text-rose-600 hover:underline">Close</button>
                      </div>
                      {isPastDate && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <b>Past-date purchase ({viewMemo.purchase.date}):</b> Deleting removes its stock batches and recalculates Supplier Khata &amp; Cash Book from {viewMemo.purchase.date} onward.
                          </span>
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-semibold text-rose-900 mb-1">Reason *</label>
                        <select
                          value={deleteMemoReason}
                          onChange={(e) => setDeleteMemoReason(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-medium text-slate-800"
                        >
                          {DELETE_PUR_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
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
                            value={deleteMemoConfirm}
                            onChange={(e) => setDeleteMemoConfirm(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-xs font-mono font-bold text-rose-700"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!unlocked || deleteMemoBusy}
                        onClick={async () => {
                          setDeleteMemoBusy(true);
                          try {
                            await api(`/api/purchases/${viewMemo.purchase.id}`, {
                              method: 'DELETE',
                              body: JSON.stringify({ reason: deleteMemoReason }),
                            });
                            const deletedNo = viewMemo.purchase.memo_no;
                            if (editingId === viewMemo.purchase.id) clearAll();
                            setViewMemo(null);
                            setShowDeleteMemo(false);
                            setSavedMsg(`Deleted Purchase #${deletedNo} — stock, Supplier Khata & Cash Book synced.`);
                            setTimeout(() => setSavedMsg(''), 6000);
                            load();
                          } catch (err) {
                            alert(err instanceof Error ? err.message : 'Delete failed');
                          } finally {
                            setDeleteMemoBusy(false);
                          }
                        }}
                        className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-bold transition"
                      >
                        {deleteMemoBusy ? 'Deleting...' : 'Confirm Delete Purchase'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
      {showNewSup && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newSup.name.trim()) return;
              const res = await api<{ id: number }>('/api/parties/suppliers', {
                method: 'POST',
                body: JSON.stringify({
                  name: newSup.name.trim(),
                  phone: newSup.phone.trim(),
                  address: newSup.address.trim(),
                  opening_due: Number(newSup.opening_due || 0),
                }),
              });
              load();
              setSupplierId(String(res.id));
              setPhone(newSup.phone.trim());
              setAddress(newSup.address.trim());
              setShowNewSup(false);
              setNewSup({ name: '', phone: '', address: '', opening_due: '0' });
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Add New Supplier</h3>
              <button type="button" onClick={() => setShowNewSup(false)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Supplier / SR Name *</label>
              <input
                type="text"
                required
                value={newSup.name}
                onChange={(e) => setNewSup({ ...newSup, name: e.target.value })}
                placeholder="e.g. Bright / SSG"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input
                type="text"
                value={newSup.phone}
                onChange={(e) => setNewSup({ ...newSup, phone: e.target.value })}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
              <input
                type="text"
                value={newSup.address}
                onChange={(e) => setNewSup({ ...newSup, address: e.target.value })}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Opening Due (৳)</label>
              <input
                type="number"
                step="0.01"
                value={newSup.opening_due}
                onChange={(e) => setNewSup({ ...newSup, opening_due: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewSup(false)} className="px-4 py-2 text-sm text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">
                Save Supplier
              </button>
            </div>
          </form>
        </div>
      )}
      <UniversalShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
