import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Search,
  XCircle,
  WifiOff,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  FileText,
} from 'lucide-react';
import { api, isNetworkError } from '../api';
import { useAuth } from '../AuthContext';
import ProductSearchSelect, { type SearchableVariant } from '../components/ProductSearchSelect';
import PartySearchSelect, { type SearchableParty } from '../components/PartySearchSelect';
import { formatStockQty, getUnitFactor, isCoilUnit } from '../lib/units';

interface ReturnRow {
  id: number;
  date: string;
  return_type: 'sale_return' | 'purchase_return';
  party_id: number | null;
  party_name: string;
  memo_id?: number | null;
  memo_no?: string;
  product_name: string;
  qty: number;
  unit_price: number;
  total_amount: number;
  refund_method: 'due_adjust' | 'cash_refund';
  account_name?: string;
  note: string;
  base_unit?: string;
  display_qty?: number;
  display_unit?: string;
  display_price?: number;
}

interface MemoLineRow {
  variant_id: number;
  product_en: string;
  variant_en: string;
  base_unit: string;
  qty: number;
  display_qty: number;
  display_unit: string;
  display_price: number;
  already_returned_display: number;
  max_return_display: number;
  return_qty: number;
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const CANCEL_REASONS = ['Wrong product or qty', 'Duplicate entry', 'Wrong refund method', 'Customer kept item', 'Other'];
const makeReqId = () => `ret-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export default function ReturnsPage() {
  const { user } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const canPurchaseReturn = user?.role !== 'sales';
  const isAdmin = user?.role === 'admin';

  const [returnType, setReturnType] = useState<'sale_return' | 'purchase_return'>('sale_return');
  const [variants, setVariants] = useState<SearchableVariant[]>([]);
  const [customers, setCustomers] = useState<SearchableParty[]>([]);
  const [suppliers, setSuppliers] = useState<SearchableParty[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [items, setItems] = useState<ReturnRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [networkErr, setNetworkErr] = useState('');
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [clientRequestId, setClientRequestId] = useState(makeReqId);

  const [partyMemos, setPartyMemos] = useState<{ id: number; memo_no: string; date: string; total_amount: number }[]>([]);
  const [selectedMemoId, setSelectedMemoId] = useState('');
  const [memoLoading, setMemoLoading] = useState(false);
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [preventNegativeStock, setPreventNegativeStock] = useState(true);
  const [memoItems, setMemoItems] = useState<MemoLineRow[]>([]);

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    party_id: '',
    variant_id: '',
    qty: '1',
    sell_unit: 'Coil' as 'Coil' | 'Goj' | 'Meter',
    unit_price: '',
    refund_method: 'cash_refund' as 'due_adjust' | 'cash_refund',
    account_id: '1',
    note: '',
  });

  // History filters & pagination
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale_return' | 'purchase_return'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'due_adjust' | 'cash_refund'>('all');
  const [page, setPage] = useState(1);
  const perPage = 10;

  // Cancel / Reverse modal state (Admin-only)
  const [cancelTarget, setCancelTarget] = useState<ReturnRow | null>(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelConfirm, setCancelConfirm] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const loadAll = async () => {
    try {
      const [retRes, varRes, custRes, supRes, accRes, setRes] = await Promise.all([
        api<{ items: ReturnRow[] }>('/api/returns').catch(() => ({ items: [] as ReturnRow[] })),
        api<{ items: SearchableVariant[] }>('/api/catalog/variants').catch(() => ({ items: [] as SearchableVariant[] })),
        api<{ items: SearchableParty[] }>('/api/parties/customers').catch(() => ({ items: [] as SearchableParty[] })),
        canPurchaseReturn
          ? api<{ items: SearchableParty[] }>('/api/parties/suppliers').catch(() => ({ items: [] as SearchableParty[] }))
          : Promise.resolve({ items: [] as SearchableParty[] }),
        api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts').catch(() => ({
          accounts: [] as { id: number; name: string }[],
        })),
        api<{ settings: Record<string, string> }>('/api/settings').catch(() => ({ settings: {} as Record<string, string> })),
      ]);
      setItems(retRes.items || []);
      setVariants(varRes.items || []);
      setCustomers(custRes.items || []);
      setSuppliers(supRes.items || []);
      setAccounts(accRes.accounts || []);
      if (setRes.settings?.cable_goj_per_coil) setGojPerCoil(Number(setRes.settings.cable_goj_per_coil));
      setPreventNegativeStock(setRes.settings?.prevent_negative_stock !== '0');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const parties = returnType === 'sale_return' ? customers : suppliers;
  const selectedParty = useMemo(
    () => parties.find((p) => String(p.id) === form.party_id) || null,
    [parties, form.party_id]
  );
  const selectedVariant = useMemo(
    () => variants.find((v) => String(v.id) === form.variant_id) || null,
    [variants, form.variant_id]
  );
  const selectedMemo = useMemo(
    () => partyMemos.find((m) => String(m.id) === selectedMemoId) || null,
    [partyMemos, selectedMemoId]
  );

  // Cleanly switch tab & reset form state
  const switchReturnType = (next: 'sale_return' | 'purchase_return') => {
    if (next === returnType) return;
    setReturnType(next);
    setSelectedMemoId('');
    setPartyMemos([]);
    setMemoItems([]);
    setNetworkErr('');
    setClientRequestId(makeReqId());
    setForm((prev) => ({
      ...prev,
      party_id: '',
      variant_id: '',
      qty: '1',
      sell_unit: 'Coil',
      unit_price: '',
      refund_method: 'cash_refund',
      note: '',
    }));
  };

  // Stock shortage check strictly for Purchase Returns (Shop -> Supplier deducts stock)
  const purchaseReturnShortages = useMemo(() => {
    const list: Array<{ label: string; requested: string; available: string }> = [];
    if (returnType !== 'purchase_return' || !preventNegativeStock) return list;

    if (selectedMemoId && memoItems.length > 0) {
      for (const m of memoItems) {
        if (m.return_qty <= 0) continue;
        const v = variants.find((x) => x.id === m.variant_id);
        if (!v) continue;
        const factor = getUnitFactor(m.display_unit, v.unit, gojPerCoil);
        const reqBase = m.return_qty / (factor || 1);
        const avail = Number(v.stock_qty ?? 0);
        if (reqBase > avail + 1e-4) {
          list.push({
            label: `${m.product_en}${m.variant_en !== 'Standard' ? ` — ${m.variant_en}` : ''}`,
            requested: formatStockQty(reqBase, v.unit, gojPerCoil),
            available: formatStockQty(avail, v.unit, gojPerCoil),
          });
        }
      }
    } else if (selectedVariant && Number(form.qty) > 0) {
      const effUnit = isCoilUnit(selectedVariant.unit) ? form.sell_unit : selectedVariant.unit || 'Pcs';
      const factor = getUnitFactor(effUnit, selectedVariant.unit, gojPerCoil);
      const reqBase = Number(form.qty) / (factor || 1);
      const avail = Number(selectedVariant.stock_qty ?? 0);
      if (reqBase > avail + 1e-4) {
        list.push({
          label: `${selectedVariant.product_en}${selectedVariant.variant_en !== 'Standard' ? ` — ${selectedVariant.variant_en}` : ''}`,
          requested: formatStockQty(reqBase, selectedVariant.unit, gojPerCoil),
          available: formatStockQty(avail, selectedVariant.unit, gojPerCoil),
        });
      }
    }
    return list;
  }, [returnType, preventNegativeStock, selectedMemoId, memoItems, variants, selectedVariant, form.qty, form.sell_unit, gojPerCoil]);

  const returnBlockedByStock = purchaseReturnShortages.length > 0;

  // Live return total & preview
  const liveTotal = useMemo(() => {
    if (selectedMemoId && memoItems.length > 0) {
      return +memoItems.reduce((s, m) => s + Number(m.return_qty || 0) * Number(m.display_price || 0), 0).toFixed(2);
    }
    const q = Number(form.qty || 0);
    const p = Number(form.unit_price || 0);
    return q > 0 && p >= 0 ? +(q * p).toFixed(2) : 0;
  }, [selectedMemoId, memoItems, form.qty, form.unit_price]);

  const hasValidItems = useMemo(() => {
    if (selectedMemoId && memoItems.length > 0) {
      return memoItems.some((m) => m.return_qty > 0);
    }
    return Boolean(form.variant_id && Number(form.qty) > 0);
  }, [selectedMemoId, memoItems, form.variant_id, form.qty]);

  const handleProductChange = (variantId: string) => {
    const v = variants.find((x) => String(x.id) === variantId);
    const price =
      returnType === 'sale_return'
        ? v?.sale_price ?? v?.cost_wac ?? 0
        : v?.last_purchase_cost ?? v?.cost_wac ?? 0;
    setForm((prev) => ({
      ...prev,
      variant_id: variantId,
      sell_unit: 'Coil',
      unit_price: variantId ? String(+(Number(price || 0)).toFixed(2)) : '',
    }));
    setClientRequestId(makeReqId());
    setNetworkErr('');
  };

  const handlePartyChange = async (partyId: string) => {
    // Smart default: Party selected -> Adjust Due (Khata); Walk-in -> Cash Refund!
    setForm((prev) => ({
      ...prev,
      party_id: partyId,
      refund_method: partyId ? 'due_adjust' : 'cash_refund',
    }));
    setSelectedMemoId('');
    setMemoItems([]);
    setClientRequestId(makeReqId());
    setNetworkErr('');
    if (!partyId) {
      setPartyMemos([]);
      return;
    }
    try {
      const pType = returnType === 'sale_return' ? 'customer' : 'supplier';
      const res = await api<{ memos: typeof partyMemos }>(`/api/parties/${pType}/${partyId}/payments`);
      setPartyMemos(res.memos || []);
    } catch {
      setPartyMemos([]);
    }
  };

  const handleMemoChange = async (memoId: string) => {
    setSelectedMemoId(memoId);
    setMemoItems([]);
    setClientRequestId(makeReqId());
    setNetworkErr('');
    if (!memoId) return;
    setMemoLoading(true);
    try {
      const [memoRes, alreadyRes] = await Promise.all([
        returnType === 'sale_return'
          ? api<{
              items: {
                variant_id: number;
                product_en: string;
                variant_en: string;
                qty: number;
                unit_price: number;
                line_total?: number;
                unit?: string;
                display_qty?: number;
                display_unit?: string;
                display_price?: number;
              }[];
            }>(`/api/sales/${memoId}`)
          : api<{
              items: {
                variant_id: number;
                product_en: string;
                variant_en: string;
                qty: number;
                unit_price: number;
                exact_unit_cost?: number;
                net_value?: number;
                unit?: string;
              }[];
            }>(`/api/purchases/${memoId}`),
        api<{ returned_by_variant: Record<number, number> }>(
          `/api/returns/memo-returned?return_type=${returnType}&memo_id=${memoId}`
        ).catch(() => ({ returned_by_variant: {} as Record<number, number> })),
      ]);

      const returnedMap = alreadyRes.returned_by_variant || {};

      if (returnType === 'sale_return') {
        const saleItems = memoRes.items as Array<{
          variant_id: number;
          product_en: string;
          variant_en: string;
          qty: number;
          unit_price: number;
          line_total?: number;
          unit?: string;
          display_qty?: number;
          display_unit?: string;
          display_price?: number;
        }>;
        setMemoItems(
          (saleItems || []).map((it) => {
            const baseUnit = it.unit || 'Pcs';
            const dispUnit = it.display_unit || baseUnit;
            const dispQty = Number(it.display_qty ?? it.qty);
            // Respect line discount: use net paid price (line_total / display_qty) instead of gross unit price!
            const netDispPrice =
              it.line_total !== undefined && dispQty > 0
                ? +(Number(it.line_total) / dispQty).toFixed(2)
                : Number(it.display_price ?? it.unit_price);
            const factor = getUnitFactor(dispUnit, baseUnit, gojPerCoil) || 1;
            const alreadyDisp = +((Number(returnedMap[it.variant_id] || 0)) * factor).toFixed(2);
            const maxDisp = Math.max(0, +(dispQty - alreadyDisp).toFixed(2));
            return {
              variant_id: it.variant_id,
              product_en: it.product_en,
              variant_en: it.variant_en,
              base_unit: baseUnit,
              qty: Number(it.qty),
              display_qty: dispQty,
              display_unit: dispUnit,
              display_price: netDispPrice,
              already_returned_display: alreadyDisp,
              max_return_display: maxDisp,
              return_qty: 0,
            };
          })
        );
      } else {
        const purItems = memoRes.items as Array<{
          variant_id: number;
          product_en: string;
          variant_en: string;
          qty: number;
          unit_price: number;
          exact_unit_cost?: number;
          net_value?: number;
          unit?: string;
        }>;
        setMemoItems(
          (purItems || []).map((it) => {
            const baseUnit = it.unit || 'Pcs';
            const qtyNum = Number(it.qty || 0);
            // Respect Basic/Spec discounts: use exact_unit_cost (or net_value / qty) instead of gross List Price!
            const netCost =
              it.exact_unit_cost !== undefined && it.exact_unit_cost !== null
                ? +Number(it.exact_unit_cost).toFixed(2)
                : it.net_value !== undefined && qtyNum > 0
                ? +(Number(it.net_value) / qtyNum).toFixed(2)
                : Number(it.unit_price);
            const alreadyDisp = +Number(returnedMap[it.variant_id] || 0).toFixed(2);
            const maxDisp = Math.max(0, +(qtyNum - alreadyDisp).toFixed(2));
            return {
              variant_id: it.variant_id,
              product_en: it.product_en,
              variant_en: it.variant_en,
              base_unit: baseUnit,
              qty: qtyNum,
              display_qty: qtyNum,
              display_unit: baseUnit,
              display_price: netCost,
              already_returned_display: alreadyDisp,
              max_return_display: maxDisp,
              return_qty: 0,
            };
          })
        );
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to load memo items');
    } finally {
      setMemoLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || returnBlockedByStock || !hasValidItems) return;

    if (form.refund_method === 'due_adjust' && !form.party_id) {
      alert(`Please select a ${returnType === 'sale_return' ? 'Customer' : 'Supplier'} to Adjust Due, or switch to Cash Refund.`);
      return;
    }

    setSaving(true);
    setNetworkErr('');
    try {
      if (selectedMemoId && memoItems.length > 0) {
        const toReturn = memoItems.filter((m) => m.return_qty > 0);
        if (toReturn.length === 0) return;
        let totalSavedAmt = 0;
        for (let i = 0; i < toReturn.length; i++) {
          const m = toReturn[i];
          const res = await api<{ id: number; total_amount: number }>('/api/returns', {
            method: 'POST',
            body: JSON.stringify({
              client_request_id: `${clientRequestId}-m${i}-${m.variant_id}`,
              date: form.date,
              return_type: returnType,
              party_id: form.party_id ? Number(form.party_id) : null,
              party_name: selectedParty?.name || '',
              memo_id: Number(selectedMemoId),
              memo_no: selectedMemo?.memo_no || '',
              variant_id: Number(m.variant_id),
              qty: Number(m.return_qty),
              unit_price: Number(m.display_price || 0),
              sell_qty: Number(m.return_qty),
              sell_price: Number(m.display_price || 0),
              sell_unit: m.display_unit,
              refund_method: form.refund_method,
              account_id: Number(form.account_id),
              note: form.note,
            }),
          });
          totalSavedAmt += Number(res.total_amount || 0);
        }
        setSavedMsg(
          `Saved ${toReturn.length} return item${toReturn.length > 1 ? 's' : ''} from Memo #${selectedMemo?.memo_no || selectedMemoId} (৳${totalSavedAmt.toFixed(2)}) — Stock & ${form.refund_method === 'cash_refund' ? 'Cash' : 'Khata Due'} updated.`
        );
        setTimeout(() => setSavedMsg(''), 6000);
        setSelectedMemoId('');
        setMemoItems([]);
        setClientRequestId(makeReqId());
        setForm((prev) => ({ ...prev, variant_id: '', qty: '1', unit_price: '', note: '' }));
        await loadAll();
        return;
      }

      const selV = variants.find((x) => String(x.id) === form.variant_id);
      const effUnit = isCoilUnit(selV?.unit) ? form.sell_unit : selV?.unit || 'Pcs';
      const res = await api<{ id: number; total_amount: number; deduplicated?: boolean }>('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          client_request_id: clientRequestId,
          date: form.date,
          return_type: returnType,
          party_id: form.party_id ? Number(form.party_id) : null,
          party_name: selectedParty?.name || '',
          variant_id: Number(form.variant_id),
          qty: Number(form.qty),
          unit_price: Number(form.unit_price || 0),
          sell_qty: Number(form.qty),
          sell_price: Number(form.unit_price || 0),
          sell_unit: effUnit,
          refund_method: form.refund_method,
          account_id: Number(form.account_id),
          note: form.note,
        }),
      });
      setSavedMsg(
        res.deduplicated
          ? `Return RET-${res.id} was already saved — duplicate automatically prevented!`
          : `Saved Return RET-${res.id} (৳${Number(res.total_amount || 0).toFixed(2)}) — Stock & ${form.refund_method === 'cash_refund' ? 'Cash' : 'Khata Due'} updated.`
      );
      setTimeout(() => setSavedMsg(''), 6000);
      setClientRequestId(makeReqId());
      setForm((prev) => ({ ...prev, variant_id: '', qty: '1', unit_price: '', note: '' }));
      await loadAll();
    } catch (err) {
      if (isNetworkError(err)) {
        setNetworkErr(err instanceof Error ? err.message : 'No internet connection. Click Retry Save once online (duplicate prevented).');
      } else {
        alert(err instanceof Error ? err.message : 'Failed to save return');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancelReturn = async () => {
    if (!cancelTarget || cancelBusy) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const isPastDate = cancelTarget.date < todayStr;
    if (isPastDate && cancelConfirm.trim().toUpperCase() !== 'CONFIRM') return;

    setCancelBusy(true);
    try {
      await api(`/api/returns/${cancelTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: cancelReason }),
      });
      setSavedMsg(`Reversed Return RET-${cancelTarget.id} — Stock, Khata & Cash balances restored.`);
      setTimeout(() => setSavedMsg(''), 6000);
      setCancelTarget(null);
      setCancelConfirm('');
      await loadAll();
      if (selectedMemoId) {
        await handleMemoChange(selectedMemoId);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reverse return');
    } finally {
      setCancelBusy(false);
    }
  };

  // KPI metrics + memoized history filtering
  const kpis = useMemo(() => {
    let salesRetTotal = 0;
    let salesRetCount = 0;
    let purRetTotal = 0;
    let purRetCount = 0;
    let dueAdjTotal = 0;
    let cashRefTotal = 0;
    for (const r of items) {
      const amt = Number(r.total_amount || 0);
      if (r.return_type === 'sale_return') {
        salesRetTotal += amt;
        salesRetCount++;
      } else {
        purRetTotal += amt;
        purRetCount++;
      }
      if (r.refund_method === 'cash_refund') cashRefTotal += amt;
      else dueAdjTotal += amt;
    }
    return { salesRetTotal, salesRetCount, purRetTotal, purRetCount, dueAdjTotal, cashRefTotal };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (typeFilter !== 'all' && r.return_type !== typeFilter) return false;
      if (methodFilter !== 'all' && r.refund_method !== methodFilter) return false;
      if (!q) return true;
      const hay = `ret-${r.id} ${r.party_name || ''} ${r.product_name || ''} ${r.memo_no || ''} ${r.note || ''}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [items, search, typeFilter, methodFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filteredItems.slice((safePage - 1) * perPage, safePage * perPage),
    [filteredItems, safePage]
  );

  const money = (v: number) => (privacyMode ? '৳ •••' : `৳ ${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const activeAccountName = accounts.find((a) => String(a.id) === form.account_id)?.name || 'Cash in Hand';

  return (
    <div className="space-y-5">
      {/* Header + Clean Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Product Returns</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Simple return entry with automatic FIFO stock, Khata due &amp; cash book sync
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-[#eceef5] p-1 gap-0.5">
          <button
            type="button"
            onClick={() => switchReturnType('sale_return')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              returnType === 'sale_return'
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>Sales Return (Customer → Shop)</span>
          </button>
          {canPurchaseReturn && (
            <button
              type="button"
              onClick={() => switchReturnType('purchase_return')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                returnType === 'purchase_return'
                  ? 'bg-indigo-500 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Purchase Return (Shop → Supplier)</span>
            </button>
          )}
        </div>
      </div>

      {/* Offline / Success / Error Banners */}
      {!isOnline && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>You are offline. Wait until internet returns before clicking Save Return.</span>
        </div>
      )}

      {savedMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {savedMsg}
          </span>
          <button type="button" onClick={() => setSavedMsg('')} className="text-emerald-600 hover:text-emerald-900">
            ✕
          </button>
        </div>
      )}

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-4 shadow-[0_2px_10px_rgba(15,23,42,0.025)]">
          <div className="text-[11px] font-semibold text-slate-400">Sales Returns (Stock In)</div>
          <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">{money(kpis.salesRetTotal)}</div>
          <div className="text-[11px] text-emerald-600 font-medium mt-0.5">{kpis.salesRetCount} return{kpis.salesRetCount === 1 ? '' : 's'}</div>
        </div>
        {canPurchaseReturn && (
          <div className="bg-white rounded-2xl border border-[#eef0f6] p-4 shadow-[0_2px_10px_rgba(15,23,42,0.025)]">
            <div className="text-[11px] font-semibold text-slate-400">Purchase Returns (Stock Out)</div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">{money(kpis.purRetTotal)}</div>
            <div className="text-[11px] text-amber-600 font-medium mt-0.5">{kpis.purRetCount} return{kpis.purRetCount === 1 ? '' : 's'}</div>
          </div>
        )}
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-4 shadow-[0_2px_10px_rgba(15,23,42,0.025)]">
          <div className="text-[11px] font-semibold text-slate-400">Adjusted in Khata Due</div>
          <div className="text-lg font-extrabold text-indigo-600 mt-1 tabular-nums">{money(kpis.dueAdjTotal)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Non-cash credit notes</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#eef0f6] p-4 shadow-[0_2px_10px_rgba(15,23,42,0.025)]">
          <div className="text-[11px] font-semibold text-slate-400">Cash Refunded</div>
          <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">{money(kpis.cashRefTotal)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Synced with Cash Book</div>
        </div>
      </div>

      {/* Simple, Structured Return Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4"
      >
        {/* Step 1: Date + Party + Optional Memo */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Return Date</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {returnType === 'sale_return' ? 'Customer (Optional for Walk-in)' : 'Supplier (Optional for Cash)'}
            </label>
            <PartySearchSelect
              parties={parties}
              value={form.party_id}
              onChange={handlePartyChange}
              placeholder={returnType === 'sale_return' ? 'Search customer or leave Walk-in...' : 'Search supplier or leave Cash...'}
              emptyLabel="Walk-in / Cash Only"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Link Original Memo <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <select
              value={selectedMemoId}
              onChange={(e) => handleMemoChange(e.target.value)}
              disabled={!form.party_id || partyMemos.length === 0}
              className={`${inputCls} disabled:opacity-60`}
            >
              <option value="">
                {!form.party_id
                  ? 'Select party first to pick a memo...'
                  : partyMemos.length === 0
                  ? 'No memos found — pick product below'
                  : 'Direct Product Return (No Memo)'}
              </option>
              {partyMemos.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.memo_no} · {m.date} · ৳{Number(m.total_amount).toFixed(0)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Step 2: Memo Items Table OR Direct Product Picker */}
        {memoLoading ? (
          <div className="py-6 text-center text-xs text-slate-400 border border-[#eef0f6] rounded-xl bg-[#fafbfe]">
            Loading memo items...
          </div>
        ) : memoItems.length > 0 ? (
          <div className="border border-[#eef0f6] rounded-xl overflow-hidden">
            <div className="px-4 py-2 bg-[#f8f9fc] border-b border-[#f1f3f9] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-indigo-500" />
                Items from Memo #{selectedMemo?.memo_no} (exact net unit prices loaded)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedMemoId('');
                  setMemoItems([]);
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                Clear Memo
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-3 py-2.5 text-right">Memo Qty</th>
                    <th className="px-3 py-2.5 text-right">Remaining</th>
                    <th className="px-3 py-2.5 text-right">Net Price (৳)</th>
                    <th className="px-3 py-2.5 text-right w-32">Return Qty</th>
                    <th className="px-4 py-2.5 text-right">Subtotal (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {memoItems.map((m, idx) => (
                    <tr key={`${m.variant_id}-${idx}`} className={m.max_return_display <= 0 ? 'opacity-50' : ''}>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">
                        {m.product_en}
                        {m.variant_en !== 'Standard' ? ` — ${m.variant_en}` : ''}
                        {m.already_returned_display > 0 && (
                          <span className="ml-2 text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                            {m.already_returned_display} returned
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-500">
                        {m.display_qty} {m.display_unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                        {m.max_return_display} {m.display_unit}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={m.max_return_display <= 0}
                          value={m.display_price}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setMemoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, display_price: val } : row)));
                          }}
                          className="w-24 px-2 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-xs text-right font-semibold"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={m.max_return_display}
                          disabled={m.max_return_display <= 0}
                          value={m.return_qty}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            const val = Math.min(m.max_return_display, Math.max(0, isNaN(raw) ? 0 : raw));
                            setMemoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, return_qty: val } : row)));
                          }}
                          className="w-24 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-sm text-right font-bold text-indigo-700 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                        ৳ {(m.return_qty * m.display_price).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Product *</label>
              <ProductSearchSelect
                variants={variants}
                value={form.variant_id}
                onChange={handleProductChange}
                showStock
                blockOutOfStock={returnType === 'purchase_return' && preventNegativeStock}
                gojPerCoil={gojPerCoil}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Return Qty *</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.qty}
                  onChange={(e) => setForm({ ...form, qty: e.target.value })}
                  className={inputCls}
                />
                {isCoilUnit(selectedVariant?.unit) && (
                  <select
                    value={form.sell_unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as 'Coil' | 'Goj' | 'Meter';
                      const basePrice =
                        returnType === 'sale_return'
                          ? selectedVariant?.sale_price ?? selectedVariant?.cost_wac ?? 0
                          : selectedVariant?.last_purchase_cost ?? selectedVariant?.cost_wac ?? 0;
                      const factor = getUnitFactor(nextUnit, selectedVariant?.unit, gojPerCoil);
                      setForm({ ...form, sell_unit: nextUnit, unit_price: String(+(basePrice / factor).toFixed(2)) });
                    }}
                    className="px-2.5 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-semibold"
                  >
                    <option value="Coil">Coil</option>
                    <option value="Goj">Goj</option>
                    <option value="Meter">Meter</option>
                  </select>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Unit Price (৳) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Return Total</label>
              <div className="px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 text-sm font-extrabold text-indigo-700 text-right tabular-nums">
                ৳ {liveTotal.toFixed(2)}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Refund Method + Account + Note */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end pt-1 border-t border-[#f1f3f9]">
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">How to Settle Amount</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!form.party_id}
                onClick={() => setForm({ ...form, refund_method: 'due_adjust' })}
                title={!form.party_id ? 'Select a Customer/Supplier first to adjust Khata due' : undefined}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  form.refund_method === 'due_adjust'
                    ? 'bg-indigo-500 text-white border-indigo-500 shadow-xs'
                    : 'bg-[#f8f9fc] text-slate-600 border-[#eceef5] hover:border-indigo-300 disabled:opacity-40 disabled:cursor-not-allowed'
                }`}
              >
                Adjust Due (Khata)
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, refund_method: 'cash_refund' })}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  form.refund_method === 'cash_refund'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-[#f8f9fc] text-slate-600 border-[#eceef5] hover:border-emerald-300'
                }`}
              >
                Cash Refund
              </button>
            </div>
          </div>

          {form.refund_method === 'cash_refund' && (
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cash / Bank Account</label>
              <select
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                className={inputCls}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={form.refund_method === 'cash_refund' ? 'sm:col-span-5' : 'sm:col-span-8'}>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reason / Note</label>
            <input
              type="text"
              placeholder="e.g. Damaged piece, wrong size, excess cable..."
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>

        {/* Stock Shortage Alert (Purchase Return) */}
        {returnBlockedByStock && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Insufficient Stock for Purchase Return</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] tabular-nums">
              {purchaseReturnShortages.map((s, idx) => (
                <li key={idx}>
                  <b>{s.label}</b>: trying to return {s.requested}, but only {s.available} left in stock
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Network Error Retry Notice */}
        {networkErr && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{networkErr}</span>
          </div>
        )}

        {/* Live Impact Summary + Primary Save Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-600 bg-[#f8f9fc] border border-[#eceef5] rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-2 tabular-nums">
            <Wallet className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>
              <b>Stock:</b>{' '}
              <span className={returnType === 'sale_return' ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                {returnType === 'sale_return' ? 'Stock IN (+)' : 'Stock OUT (−)'}
              </span>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              <b>Money:</b>{' '}
              {form.refund_method === 'cash_refund' ? (
                <span className={returnType === 'sale_return' ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}>
                  {activeAccountName} {returnType === 'sale_return' ? '−' : '+'}৳{liveTotal.toFixed(2)}
                </span>
              ) : (
                <span className="text-indigo-700 font-bold">
                  {selectedParty ? `${selectedParty.name} Due −৳${liveTotal.toFixed(2)}` : 'Select party for Due Adjust'}
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(form.party_id || selectedMemoId || form.variant_id || form.note || form.qty !== '1' || form.unit_price !== '') && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setSelectedMemoId('');
                  setPartyMemos([]);
                  setMemoItems([]);
                  setNetworkErr('');
                  setClientRequestId(makeReqId());
                  setForm({
                    date: new Date().toISOString().slice(0, 10),
                    party_id: '',
                    variant_id: '',
                    qty: '1',
                    sell_unit: 'Coil',
                    unit_price: '',
                    refund_method: 'cash_refund',
                    account_id: '1',
                    note: '',
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#eceef5] bg-[#f8f9fc] hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-600 text-sm font-semibold transition"
              >
                <XCircle className="w-4 h-4" />
                <span>Cancel</span>
              </button>
            )}
            <button
              type="submit"
              disabled={saving || returnBlockedByStock || !hasValidItems}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-bold shadow-sm shadow-indigo-500/20 transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{saving ? 'Saving...' : networkErr ? 'Retry Save Return' : 'Save Return'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Return History Table with Search, Filters & Pagination */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-slate-900 text-sm">
              Return History <span className="text-xs font-normal text-slate-400">({filteredItems.length})</span>
            </div>
            <p className="text-[11px] text-slate-400">Complete log of sales &amp; purchase returns</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search party, product, memo..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700 w-52 focus:outline-none focus:bg-white focus:border-indigo-400"
              />
            </div>
            {canPurchaseReturn && (
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as 'all' | 'sale_return' | 'purchase_return');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700"
              >
                <option value="all">All Types</option>
                <option value="sale_return">Sales Return</option>
                <option value="purchase_return">Purchase Return</option>
              </select>
            )}
            <select
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value as 'all' | 'due_adjust' | 'cash_refund');
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700"
            >
              <option value="all">All Methods</option>
              <option value="due_adjust">Due Adjust</option>
              <option value="cash_refund">Cash Refund</option>
            </select>
            {(search || typeFilter !== 'all' || methodFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('all');
                  setMethodFilter('all');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-500 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3">Date / Ref</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Party</th>
                <th className="px-3 py-3">Product</th>
                <th className="px-3 py-3 text-right">Qty</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-3 py-3">Settlement</th>
                <th className="px-3 py-3">Note</th>
                {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {pagedItems.map((r) => (
                <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                  <td className="px-5 py-3 whitespace-nowrap">
                    <div className="text-xs font-semibold text-slate-700">{r.date}</div>
                    <div className="text-[10.5px] text-slate-400">
                      RET-{r.id}
                      {r.memo_no ? ` · #${r.memo_no}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${
                        r.return_type === 'sale_return'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {r.return_type === 'sale_return' ? 'Sales Return' : 'Purchase Return'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-700 font-medium">{r.party_name || 'Walk-in'}</td>
                  <td className="px-3 py-3 font-semibold text-slate-800">{r.product_name}</td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">
                    {r.display_qty !== undefined
                      ? `${r.display_qty} ${r.display_unit || ''}`
                      : formatStockQty(r.qty, r.base_unit, gojPerCoil)}
                  </td>
                  <td className="px-3 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                    {money(Number(r.total_amount || 0))}
                  </td>
                  <td className="px-3 py-3 text-xs whitespace-nowrap">
                    {r.refund_method === 'cash_refund' ? (
                      <span className="text-emerald-700 font-medium">Cash · {r.account_name || 'Cash'}</span>
                    ) : (
                      <span className="text-indigo-600 font-medium">Due Adjust</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-500 max-w-[180px] truncate" title={r.note || ''}>
                    {r.note || '—'}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTarget(r);
                          setCancelReason(CANCEL_REASONS[0]);
                          setCancelConfirm('');
                        }}
                        title="Cancel & Reverse this Return"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {pagedItems.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="px-5 py-10 text-center text-xs text-slate-400">
                    {loading ? 'Loading returns...' : 'No returns found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredItems.length > perPage && (
          <div className="px-5 py-3 border-t border-[#f1f3f9] flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {(safePage - 1) * perPage + 1}–{Math.min(safePage * perPage, filteredItems.length)} of {filteredItems.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(Math.max(1, safePage - 1))}
                className="px-2.5 py-1 rounded-lg border border-[#eceef5] disabled:opacity-40 hover:bg-slate-50"
              >
                Prev
              </button>
              <span className="px-2 font-semibold text-slate-700">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                className="px-2.5 py-1 rounded-lg border border-[#eceef5] disabled:opacity-40 hover:bg-slate-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Admin-only Reverse / Cancel Return Modal */}
      {cancelTarget && (() => {
        const isPastDate = cancelTarget.date < new Date().toISOString().slice(0, 10);
        const canConfirm = !isPastDate || cancelConfirm.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl border border-[#eef0f6] shadow-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Reverse Return RET-{cancelTarget.id}?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {cancelTarget.product_name} · ৳{Number(cancelTarget.total_amount).toFixed(2)} ({cancelTarget.date})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={() => setCancelTarget(null)}
                  className="text-slate-400 hover:text-slate-600 disabled:opacity-40 text-base font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="font-bold">What will be reversed:</div>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  <li>
                    Stock will be {cancelTarget.return_type === 'sale_return' ? 'deducted back out' : 'restored back in'} &amp; FIFO replayed.
                  </li>
                  <li>
                    {cancelTarget.refund_method === 'cash_refund'
                      ? 'Cash Book / Account balance will be automatically restored.'
                      : 'Customer/Supplier Khata due will be automatically recalculated.'}
                  </li>
                </ul>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reason *</label>
                <select
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className={inputCls}
                >
                  {CANCEL_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {isPastDate && (
                <div>
                  <label className="block text-[11px] font-semibold text-rose-600 mb-1">
                    Past-date record — type <b>CONFIRM</b> to unlock
                  </label>
                  <input
                    type="text"
                    placeholder="Type CONFIRM"
                    value={cancelConfirm}
                    onChange={(e) => setCancelConfirm(e.target.value)}
                    className={inputCls}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#eceef5] disabled:opacity-40 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Keep Return
                </button>
                <button
                  type="button"
                  disabled={!canConfirm || cancelBusy}
                  onClick={handleCancelReturn}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {cancelBusy ? 'Reversing...' : 'Yes, Reverse Return'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
