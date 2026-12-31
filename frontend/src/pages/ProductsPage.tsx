import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit2,
  Search,
  Upload,
  Download,
  History,
  Package,
  AlertTriangle,
  XCircle,
  Wallet,
  ChevronDown,
  FolderCog,
  X,
  Lock,
  SlidersHorizontal,
  Trash2,
  Archive,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { formatStockQty, isCoilUnit } from '../lib/units';

interface VariantRow {
  id: number;
  product_id: number;
  product_en: string;
  variant_en: string;
  sku: string;
  unit: string;
  cost_wac?: number;
  last_purchase_cost?: number;
  sale_price: number;
  stock_qty: number;
  gift_stock_qty?: number;
  reorder_qty: number;
  main_category_en: string;
  sub_category_id: number;
  sub_category_en: string;
  brand_id: number | null;
  brand_en: string | null;
  discount_group_id: number | null;
  discount_group_name: string | null;
  discount_pct: number | null;
  is_active?: number;
  has_history?: boolean;
  history_count?: number;
}

interface Option {
  id: number;
  name_en?: string;
  name?: string;
  percent?: number;
}

interface StockMove {
  id: number;
  date: string;
  type: string;
  qty_delta: number;
  unit_cost: number;
  note: string;
  ref_type?: string;
  ref_id?: number;
  memo_no?: string;
  party_name?: string;
  running_balance?: number;
  display_qty_delta?: number;
  display_unit?: string;
  display_unit_cost?: number;
  is_free_gift?: number;
}

interface PurchaseHistoryRow {
  id: number;
  purchase_id: number;
  date: string;
  memo_no: string;
  supplier_name: string;
  qty: number;
  unit_price: number;
  discount_pct: number;
  exact_unit_cost: number;
  net_value: number;
  qty_remaining: number;
  is_free_gift?: number;
}

interface SaleHistoryRow {
  id: number;
  sale_id: number;
  date: string;
  memo_no: string;
  customer_name: string;
  display_qty: number;
  display_unit: string;
  display_price: number;
  line_total: number;
  line_profit?: number;
}

interface PriceChangeRow {
  id: number;
  created_at: string;
  user_name: string;
  old_sale_price: number;
  new_sale_price: number;
  source: string;
}

interface ShopAdjustmentRow {
  id: number;
  variant_id: number;
  date: string;
  qty_delta: number;
  unit_cost: number;
  value_impact: number;
  note: string;
  product_en: string;
  variant_en: string;
  unit: string;
  brand_en: string;
}

const GIFT_ADJUST_REASON = '🎁 Company Free Gift / Bonus (৳0 Cost)';
const ADJUST_REASONS = [
  GIFT_ADJUST_REASON,
  'Opening Stock Correction',
  'Physical Count Audit',
  'Damaged / Defective',
  'Lost / Missing',
  'Wrong Entry Fix',
  'Other',
];

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

export default function ProductsPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);
  const canEditPrice = can('edit_price_margin');
  const canEditRecords = can('edit_delete_records');
  const canViewCost = can('view_cost');
  const isAdmin = canViewCost;
  const hideCost = !canViewCost;
  const showFinancials = canViewCost && !privacyMode;
  const fileRef = useRef<HTMLInputElement>(null);

  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in' | 'low' | 'out' | 'negative' | 'price_alert' | 'archived'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'stock_desc' | 'value_desc' | 'margin_asc'>('name');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const [mainCats, setMainCats] = useState<Option[]>([]);
  const [subCats, setSubCats] = useState<Option[]>([]);
  const [brands, setBrands] = useState<Option[]>([]);
  const [showManageModal, setShowManageModal] = useState(false);
  const [showCsvMenu, setShowCsvMenu] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const renameFileRef = useRef<HTMLInputElement | null>(null);
  const [groups, setGroups] = useState<Option[]>([]);

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<VariantRow | null>(null);
  const [adjusting, setAdjusting] = useState<VariantRow | null>(null);
  const [adjForm, setAdjForm] = useState({
    new_stock_qty: '0',
    coils: '0',
    goj: '0',
    unit_cost: '0',
    reason: ADJUST_REASONS[0],
    note: '',
    date: new Date().toISOString().slice(0, 10),
  });
  const [adjSaving, setAdjSaving] = useState(false);

  // Quick 1-click Sale Price edit state
  const [quickPriceTarget, setQuickPriceTarget] = useState<VariantRow | null>(null);
  const [quickPriceVal, setQuickPriceVal] = useState('');
  const [quickPriceSaving, setQuickPriceSaving] = useState(false);

  // Shop-wide Adjustment History modal state
  const [showShopAdj, setShowShopAdj] = useState(false);
  const [shopAdjItems, setShopAdjItems] = useState<ShopAdjustmentRow[]>([]);
  const [shopAdjLoading, setShopAdjLoading] = useState(false);
  const [shopAdjSearch, setShopAdjSearch] = useState('');
  const [shopAdjReason, setShopAdjReason] = useState('');
  const [shopAdjPage, setShopAdjPage] = useState(1);

  // Safe Reverse Adjustment modal state (with past-date CONFIRM guard)
  const [reverseTarget, setReverseTarget] = useState<{
    id: number;
    date: string;
    productLabel: string;
    qtyLabel: string;
    note: string;
    fromShopModal?: boolean;
  } | null>(null);
  const [reverseConfirm, setReverseConfirm] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);

  const [historyFor, setHistoryFor] = useState<VariantRow | null>(null);
  const [historyTab, setHistoryTab] = useState<'moves' | 'adjusts' | 'purchases' | 'sales' | 'prices'>('moves');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [historyPurchases, setHistoryPurchases] = useState<PurchaseHistoryRow[]>([]);
  const [historySales, setHistorySales] = useState<SaleHistoryRow[]>([]);
  const [historyPrices, setHistoryPrices] = useState<PriceChangeRow[]>([]);
  const [importMsg, setImportMsg] = useState('');
  const [lastAdjustedVariant, setLastAdjustedVariant] = useState<VariantRow | null>(null);
  const [gojPerCoil, setGojPerCoil] = useState(108);

  const [form, setForm] = useState({
    sub_category_id: '',
    brand_id: '',
    discount_group_id: '',
    name_en: '',
    variant_en: 'Standard',
    sku: '',
    unit: 'Pcs',
    cost_wac: '0',
    sale_price: '0',
    stock_qty: '0',
    reorder_qty: '5',
  });

  const loadShopAdjustments = async () => {
    if (!isAdmin) return;
    setShopAdjLoading(true);
    try {
      const res = await api<{ items: ShopAdjustmentRow[]; goj_per_coil?: number }>('/api/catalog/adjustments');
      setShopAdjItems(res.items || []);
      if (res.goj_per_coil) setGojPerCoil(Number(res.goj_per_coil));
    } catch {
      setShopAdjItems([]);
    } finally {
      setShopAdjLoading(false);
    }
  };

  const load = () => {
    Promise.all([
      api<{ items: VariantRow[] }>('/api/catalog/variants?include_archived=1').then((r) => setVariants(r.items)),
      api<{ items: Option[] }>('/api/catalog/main-categories').then((r) => setMainCats(r.items)),
      api<{ items: Option[] }>('/api/catalog/sub-categories').then((r) => setSubCats(r.items)),
      api<{ items: Option[] }>('/api/catalog/brands').then((r) => setBrands(r.items)),
      api<{ items: Option[] }>('/api/catalog/discount-groups').then((r) => setGroups(r.items)),
      isAdmin
        ? api<{ items: ShopAdjustmentRow[] }>('/api/catalog/adjustments')
            .then((r) => setShopAdjItems(r.items || []))
            .catch(() => {})
        : Promise.resolve(),
      api<{ settings: Record<string, string> }>('/api/settings')
        .then((r) => {
          if (r.settings?.cable_goj_per_coil) setGojPerCoil(Number(r.settings.cable_goj_per_coil));
        })
        .catch(() => {}),
    ])
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openHistory = async (v: VariantRow, keepTab = false, initialTab?: 'moves' | 'adjusts' | 'purchases' | 'sales' | 'prices') => {
    setHistoryFor(v);
    if (initialTab) setHistoryTab(initialTab);
    else if (!keepTab) setHistoryTab('moves');
    setHistoryLoading(true);
    try {
      const res = await api<{
        items: StockMove[];
        purchases?: PurchaseHistoryRow[];
        sales?: SaleHistoryRow[];
        price_changes?: PriceChangeRow[];
        current_stock?: number;
      }>(`/api/catalog/variants/${v.id}/history`);
      setMoves(res.items || []);
      setHistoryPurchases(res.purchases || []);
      setHistorySales(res.sales || []);
      setHistoryPrices(res.price_changes || []);
      if (res.current_stock !== undefined) {
        setHistoryFor((prev) => (prev && prev.id === v.id ? { ...prev, stock_qty: res.current_stock! } : prev));
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const openAdjust = (v: VariantRow) => {
    setAdjusting(v);
    const cur = Number(v.stock_qty ?? 0);
    const sign = cur < 0 ? -1 : 1;
    const absCur = Math.abs(cur);
    const wholeCoils = Math.floor(absCur + 1e-9);
    const remGoj = Math.round((absCur - wholeCoils) * gojPerCoil * 100) / 100;
    setAdjForm({
      new_stock_qty: String(cur),
      coils: String(sign < 0 ? -wholeCoils : wholeCoils),
      goj: String(remGoj),
      unit_cost: String(Number(v.cost_wac || v.last_purchase_cost || 0)),
      reason: ADJUST_REASONS[0],
      note: '',
      date: new Date().toISOString().slice(0, 10),
    });
  };

  const handleAdjustSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjusting || adjSaving) return;
    const isCable = isCoilUnit(adjusting.unit);
    const targetQty = isCable
      ? Math.round((Number(adjForm.coils || 0) + Number(adjForm.goj || 0) / (gojPerCoil || 108)) * 1e6) / 1e6
      : Number(adjForm.new_stock_qty);
    if (!Number.isFinite(targetQty)) {
      alert('Please enter a valid number for New Stock Qty.');
      return;
    }
    const delta = Math.round((targetQty - Number(adjusting.stock_qty || 0)) * 1e6) / 1e6;
    if (Math.abs(delta) < 1e-6) {
      alert('New stock is identical to current stock.');
      return;
    }
    if (!adjForm.reason.trim()) {
      alert('Please select a reason for this stock adjustment.');
      return;
    }
    if (targetQty < 0) {
      if (!confirm(`Warning: This will leave "${adjusting.product_en}" at NEGATIVE stock (${targetQty}). Continue?`)) {
        return;
      }
    } else if (delta < 0) {
      if (!confirm(`Confirm reducing stock of "${adjusting.product_en}" by ${formatStockQty(Math.abs(delta), adjusting.unit, gojPerCoil)}?\nReason: ${adjForm.reason}`)) {
        return;
      }
    }
    const isGiftReason = adjForm.reason === GIFT_ADJUST_REASON;
    if (isGiftReason && delta < 0) {
      alert('Free Gift / Bonus adjustment can only ADD stock (New Stock must be greater than Current Stock).');
      return;
    }
    setAdjSaving(true);
    try {
      const res = await api<{ stock_qty?: number }>(`/api/catalog/variants/${adjusting.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          new_stock_qty: targetQty,
          unit_cost: delta > 0 ? (isGiftReason ? 0 : Number(adjForm.unit_cost || 0)) : undefined,
          is_free_gift: isGiftReason && delta > 0,
          reason: adjForm.reason,
          note: adjForm.note,
          date: adjForm.date,
        }),
      });
      const updatedTarget = { ...adjusting, stock_qty: res.stock_qty ?? targetQty };
      setLastAdjustedVariant(updatedTarget);
      setImportMsg(`Stock adjusted for ${adjusting.product_en} (${delta > 0 ? '+' : ''}${formatStockQty(delta, adjusting.unit, gojPerCoil)}).`);
      setTimeout(() => {
        setImportMsg('');
        setLastAdjustedVariant(null);
      }, 7000);
      setAdjusting(null);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Stock adjustment failed');
    } finally {
      setAdjSaving(false);
    }
  };

  const handleConfirmReverseAdjust = async () => {
    if (!reverseTarget || reverseBusy) return;
    const isPastDate = String(reverseTarget.date || '').slice(0, 10) < new Date().toISOString().slice(0, 10);
    if (isPastDate && reverseConfirm.trim().toUpperCase() !== 'CONFIRM') return;
    setReverseBusy(true);
    try {
      await api(`/api/catalog/stock-moves/${reverseTarget.id}`, { method: 'DELETE' });
      setImportMsg(`Reversed manual adjustment for ${reverseTarget.productLabel}. Stock & FIFO recalculated.`);
      setLastAdjustedVariant(null);
      setTimeout(() => setImportMsg(''), 5000);
      const fromShop = reverseTarget.fromShopModal;
      setReverseTarget(null);
      setReverseConfirm('');
      if (historyFor) await openHistory(historyFor, true);
      if (fromShop) await loadShopAdjustments();
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to reverse adjustment');
    } finally {
      setReverseBusy(false);
    }
  };

  const handleQuickPriceSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPriceTarget || quickPriceSaving) return;
    const nextPrice = Number(quickPriceVal);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      alert('Enter a valid non-negative sale price.');
      return;
    }
    setQuickPriceSaving(true);
    try {
      await api(`/api/catalog/variants/${quickPriceTarget.id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({ sale_price: nextPrice }),
      });
      setImportMsg(`Updated Sale Price for ${quickPriceTarget.product_en} → ৳${nextPrice.toFixed(2)}`);
      setLastAdjustedVariant(null);
      setTimeout(() => setImportMsg(''), 4000);
      setQuickPriceTarget(null);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update sale price');
    } finally {
      setQuickPriceSaving(false);
    }
  };

  const handleDeleteVariant = async (v: VariantRow) => {
    const label = `${v.product_en}${v.variant_en && v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}`;
    if (!confirm(`Permanently delete "${label}"?\n\nThis product has 0 transaction history and 0 stock, so deleting it is completely safe.`)) {
      return;
    }
    try {
      await api(`/api/catalog/variants/${v.id}`, { method: 'DELETE' });
      setImportMsg(`Deleted "${label}".`);
      setTimeout(() => setImportMsg(''), 4000);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleToggleArchive = async (v: VariantRow, nextActive: 0 | 1) => {
    const label = `${v.product_en}${v.variant_en && v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}`;
    const msg =
      nextActive === 0
        ? `Archive "${label}"?\n\nIt will be hidden from Sales & Purchases dropdowns, while all past memos and reports remain 100% intact. You can restore it anytime from the Archived filter.`
        : `Restore "${label}" back to your active product catalog?`;
    if (!confirm(msg)) return;
    try {
      await api(`/api/catalog/variants/${v.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      setImportMsg(nextActive === 0 ? `Archived "${label}".` : `Restored "${label}".`);
      setTimeout(() => setImportMsg(''), 4000);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Archive action failed');
    }
  };

  const quickSetupDefaults = async () => {
    const mc = await api<{ id: number }>('/api/catalog/main-categories', {
      method: 'POST',
      body: JSON.stringify({ name_en: 'Electronics', name_bn: 'ইলেকট্রনিক্স' }),
    });
    await api('/api/catalog/sub-categories', {
      method: 'POST',
      body: JSON.stringify({ main_category_id: mc.id, name_en: 'LED Bulb', name_bn: 'এলইডি বাল্ব' }),
    });
    await api('/api/catalog/brands', {
      method: 'POST',
      body: JSON.stringify({ name_en: 'Superstar', name_bn: 'সুপারস্টার' }),
    });
    await api('/api/catalog/discount-groups', {
      method: 'POST',
      body: JSON.stringify({ name: 'LED 20%', percent: 20 }),
    });
    load();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await api('/api/catalog/products', {
        method: 'POST',
        body: JSON.stringify({
          sub_category_id: Number(form.sub_category_id),
          brand_id: form.brand_id ? Number(form.brand_id) : null,
          discount_group_id: form.discount_group_id ? Number(form.discount_group_id) : null,
          name_en: form.name_en,
          base_unit: form.unit || 'Pcs',
          variants: [
            {
              name_en: form.variant_en,
              sku: form.sku,
              unit: form.unit || 'Pcs',
              cost_wac: Number(form.cost_wac || 0),
              sale_price: Number(form.sale_price || 0),
              stock_qty: Number(form.stock_qty || 0),
              reorder_qty: Number(form.reorder_qty || 0),
            },
          ],
        }),
      });
      setForm({
        sub_category_id: form.sub_category_id,
        brand_id: form.brand_id,
        discount_group_id: '',
        name_en: '',
        variant_en: 'Standard',
        sku: '',
        unit: 'Pcs',
        cost_wac: '0',
        sale_price: '0',
        stock_qty: '0',
        reorder_qty: '5',
      });
      setShowAdd(false);
      setImportMsg('Product created successfully!');
      setTimeout(() => setImportMsg(''), 3500);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to create product');
    } finally {
      setCreating(false);
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || editSaving) return;
    setEditSaving(true);
    try {
      await api(`/api/catalog/variants/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          product_name_en: editing.product_en,
          brand_id: editing.brand_id ?? null,
          sub_category_id: editing.sub_category_id,
          discount_group_id: editing.discount_group_id ?? null,
          name_en: editing.variant_en,
          unit: editing.unit,
          sku: editing.sku,
          cost_wac: Number(editing.cost_wac ?? 0),
          sale_price: Number(editing.sale_price),
          reorder_qty: Number(editing.reorder_qty),
        }),
      });
      setEditing(null);
      setImportMsg('Product updated!');
      setTimeout(() => setImportMsg(''), 3000);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setEditSaving(false);
    }
  };

  const downloadSampleCsv = () => {
    const csv =
      'main_category,sub_category,brand,product_name,variant_name,sku,unit,cost_wac,sale_price,stock_qty,reorder_qty\n' +
      'Electronics,LED Bulb,Superstar,LED Bulb,7W,LED-7W,Pcs,85,120,50,10\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = (rowsToExport: VariantRow[] = variants, filename = 'products_export.csv') => {
    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = 'product,variant,sku,category,brand,unit,cost_wac,sale_price,stock_qty,stock_value,reorder_qty\n';
    const body = rowsToExport
      .map((v) =>
        [
          esc(v.product_en),
          esc(v.variant_en),
          esc(v.sku),
          esc(v.sub_category_en),
          esc(v.brand_en || ''),
          esc(v.unit),
          v.cost_wac ?? 0,
          v.sale_price,
          v.stock_qty,
          +(Math.max(0, v.stock_qty) * (v.cost_wac ?? 0)).toFixed(2),
          v.reorder_qty,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportOrderListCsv = (rowsToExport: VariantRow[]) => {
    const orderRows = rowsToExport.filter((v) => v.is_active !== 0 && v.stock_qty <= v.reorder_qty);
    if (orderRows.length === 0) {
      alert('No low or out-of-stock products in the current selection.');
      return;
    }
    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = 'product,variant,brand,category,unit,current_stock,reorder_level,suggested_order_qty,last_purchase_cost,est_order_value\n';
    const body = orderRows
      .map((v) => {
        const suggested = Math.max(1, Math.ceil(Math.max(v.reorder_qty * 2, 5) - Math.max(0, v.stock_qty)));
        const cost = Number(v.last_purchase_cost || v.cost_wac || 0);
        return [
          esc(v.product_en),
          esc(v.variant_en),
          esc(v.brand_en || ''),
          esc(v.sub_category_en),
          esc(v.unit),
          v.stock_qty,
          v.reorder_qty,
          suggested,
          cost.toFixed(2),
          (suggested * cost).toFixed(2),
        ].join(',');
      })
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `low_stock_order_list_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => (obj[h] = cols[i] ?? ''));
      return {
        main_category: obj.main_category,
        sub_category: obj.sub_category,
        brand: obj.brand,
        product_name: obj.product_name,
        variant_name: obj.variant_name,
        sku: obj.sku,
        unit: obj.unit,
        cost_wac: Number(obj.cost_wac || 0),
        sale_price: Number(obj.sale_price || 0),
        stock_qty: Number(obj.stock_qty || 0),
        reorder_qty: Number(obj.reorder_qty || 5),
      };
    });
    const res = await api<{ imported: number }>('/api/catalog/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    setImportMsg(`Imported ${res.imported} products!`);
    setTimeout(() => setImportMsg(''), 3000);
    if (fileRef.current) fileRef.current.value = '';
    load();
  };

  const downloadRenameCsv = async () => {
    const res = await api<{ rows: Record<string, unknown>[] }>('/api/catalog/export-rename-csv');
    const cols = ['variant_id', 'product_id', 'brand_id', 'sub_category_id', 'company_name', 'category_name', 'product_name', 'product_name_bn', 'variant_name', 'variant_name_bn', 'unit', 'sku'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [cols.join(','), ...res.rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `catalog-rename-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const handleRenameCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const parseLine = (line: string) => {
      const out: string[] = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === ',' && !inQ) { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    };
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return alert('CSV is empty');
    const headers = parseLine(lines[0]).map((h) => h.trim());
    const rows = lines.slice(1).map((l) => {
      const vals = parseLine(l);
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
      return {
        variant_id: Number(obj.variant_id),
        product_id: Number(obj.product_id),
        brand_id: obj.brand_id ? Number(obj.brand_id) : null,
        sub_category_id: obj.sub_category_id ? Number(obj.sub_category_id) : null,
        company_name: String(obj.company_name || ''),
        category_name: String(obj.category_name || ''),
        product_name: String(obj.product_name || ''),
        product_name_bn: String(obj.product_name_bn || ''),
        variant_name: String(obj.variant_name || ''),
        variant_name_bn: String(obj.variant_name_bn || ''),
        unit: String(obj.unit || 'Pcs'),
        sku: String(obj.sku || ''),
      };
    });
    const res = await api<{ needs_confirm?: boolean; duplicate_companies?: string[]; duplicate_categories?: string[]; updated_variants?: number }>('/api/catalog/import-rename-csv', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    if (res.needs_confirm) {
      const msg = [
        res.duplicate_companies?.length ? `Duplicate Companies: ${res.duplicate_companies.join(', ')}` : '',
        res.duplicate_categories?.length ? `Duplicate Categories: ${res.duplicate_categories.join(', ')}` : '',
        '\nClick OK to MERGE duplicates into one, or Cancel to update by ID only.',
      ].filter(Boolean).join('\n');
      const merge = confirm(msg);
      const res2 = await api<{ updated_variants?: number }>('/api/catalog/import-rename-csv', {
        method: 'POST',
        body: JSON.stringify({ rows, merge_duplicates: merge }),
      });
      setImportMsg(`Updated ${res2.updated_variants ?? 0} variants!`);
    } else {
      setImportMsg(`Updated ${res.updated_variants ?? 0} variants!`);
    }
    load();
  };

  const getMarginPct = (v: VariantRow): number | null => {
    if (v.sale_price <= 0) return -999;
    const cost = Number(v.cost_wac ?? 0);
    if (cost <= 0) return null;
    return ((v.sale_price - cost) / v.sale_price) * 100;
  };
  const hasPriceAlert = (v: VariantRow): boolean =>
    v.sale_price <= 0 || (v.cost_wac !== undefined && v.cost_wac > 0 && v.sale_price <= v.cost_wac);

  const activeVariants = useMemo(() => variants.filter((v) => v.is_active !== 0), [variants]);
  const archivedCount = variants.length - activeVariants.length;
  const { lowCount, outCount, negativeCount, priceAlertCount, totalValue } = useMemo(() => {
    let low = 0, out = 0, neg = 0, alert = 0, val = 0;
    for (const v of activeVariants) {
      if (v.stock_qty < -0.0001) neg++;
      if (v.stock_qty <= 0) out++;
      else if (v.stock_qty <= v.reorder_qty) low++;
      if (hasPriceAlert(v)) alert++;
      val += Math.max(0, v.stock_qty) * (v.cost_wac || 0);
    }
    return { lowCount: low, outCount: out, negativeCount: neg, priceAlertCount: alert, totalValue: val };
  }, [activeVariants]);

  // Auto-narrow categories when a Brand is selected
  const availableSubCatNames = useMemo(
    () =>
      brandFilter
        ? Array.from(
            new Set(
              activeVariants
                .filter((v) => (v.brand_en || '__none__') === brandFilter)
                .map((v) => v.sub_category_en)
                .filter(Boolean)
            )
          ).sort((a, b) => a.localeCompare(b))
        : Array.from(new Set(subCats.map((s) => s.name_en || '').filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [brandFilter, activeVariants, subCats]
  );

  const availableUnits = useMemo(
    () => Array.from(new Set(activeVariants.map((v) => v.unit || 'Pcs'))).sort(),
    [activeVariants]
  );
  const hasActiveFilter = Boolean(search || brandFilter || catFilter || unitFilter || statusFilter !== 'all');

  const filtered = useMemo(() => {
    const searchTokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return variants
      .filter((v) => {
        const isArchived = v.is_active === 0;
        if (statusFilter === 'archived') {
          if (!isArchived) return false;
        } else if (isArchived) {
          return false;
        }
        const matchSearch =
          searchTokens.length === 0 ||
          (() => {
            const hay = `${v.product_en} ${v.variant_en !== 'Standard' ? v.variant_en : ''} ${v.brand_en || ''} ${v.sub_category_en || ''} ${v.sku || ''} ${v.unit || ''}`.toLowerCase();
            return searchTokens.every((tk) => hay.includes(tk));
          })();
        const matchBrand =
          !brandFilter || (brandFilter === '__none__' ? !v.brand_en : v.brand_en === brandFilter);
        const matchCat = !catFilter || v.sub_category_en === catFilter;
        const matchUnit = !unitFilter || (v.unit || 'Pcs') === unitFilter;
        const matchStatus =
          statusFilter === 'all' || statusFilter === 'archived'
            ? true
            : statusFilter === 'price_alert'
            ? hasPriceAlert(v)
            : statusFilter === 'negative'
            ? v.stock_qty < -0.0001
            : statusFilter === 'out'
            ? v.stock_qty <= 0
            : statusFilter === 'low'
            ? v.stock_qty > 0 && v.stock_qty <= v.reorder_qty
            : v.stock_qty > v.reorder_qty;
        return matchSearch && matchBrand && matchCat && matchUnit && matchStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'stock_asc') return a.stock_qty - b.stock_qty;
        if (sortBy === 'stock_desc') return b.stock_qty - a.stock_qty;
        if (sortBy === 'value_desc') {
          const va = Math.max(0, a.stock_qty) * (a.cost_wac || 0);
          const vb = Math.max(0, b.stock_qty) * (b.cost_wac || 0);
          return vb - va;
        }
        if (sortBy === 'margin_asc') {
          const ma = getMarginPct(a) ?? 9999;
          const mb = getMarginPct(b) ?? 9999;
          return ma - mb;
        }
        return a.product_en.localeCompare(b.product_en);
      });
  }, [variants, search, brandFilter, catFilter, unitFilter, statusFilter, sortBy]);

  const filteredStockValue = useMemo(
    () => filtered.reduce((s, v) => s + Math.max(0, v.stock_qty) * (v.cost_wac || 0), 0),
    [filtered]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);

  const filteredShopAdj = useMemo(() => {
    const q = shopAdjSearch.trim().toLowerCase();
    return shopAdjItems.filter((a) => {
      if (shopAdjReason && !(a.note || '').toLowerCase().includes(shopAdjReason.toLowerCase())) return false;
      if (!q) return true;
      const hay = `${a.product_en} ${a.variant_en} ${a.brand_en} ${a.note} ${a.date}`.toLowerCase();
      return q.split(/\s+/).every((tk) => hay.includes(tk));
    });
  }, [shopAdjItems, shopAdjSearch, shopAdjReason]);
  const shopAdjTotalPages = Math.max(1, Math.ceil(filteredShopAdj.length / 10));
  const safeShopAdjPage = Math.min(shopAdjPage, shopAdjTotalPages);

  return (
    <div className="space-y-5">
      {/* Header + Clean Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{t('products')}</h1>
          <p className="text-xs text-slate-400 mt-0.5">Manage catalog, stock levels, pricing &amp; categories</p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add Product
            </button>
            <button
              type="button"
              onClick={() => {
                setShowShopAdj(true);
                setShopAdjPage(1);
                loadShopAdjustments();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-amber-50 border border-[#eceef5] hover:border-amber-200 text-xs font-semibold text-slate-600 hover:text-amber-700 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
              <span>Adjustment History</span>
              {shopAdjItems.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-amber-50 text-amber-700 text-[10px] font-bold tabular-nums">
                  {shopAdjItems.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowManageModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
            >
              <FolderCog className="w-3.5 h-3.5 text-slate-400" /> Companies &amp; Categories
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCsvMenu((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
              >
                <Download className="w-3.5 h-3.5 text-slate-400" />
                <span>CSV Tools</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {showCsvMenu && (
                <div
                  className="absolute right-0 mt-1.5 w-52 bg-white rounded-2xl border border-[#eef0f6] shadow-xl py-1.5 z-30 text-xs"
                  onMouseLeave={() => setShowCsvMenu(false)}
                >
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); fileRef.current?.click(); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-slate-700 font-medium"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-500" /> Import Products CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); exportCsv(variants, 'products_export.csv'); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-slate-700 font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-500" /> Export All CSV
                  </button>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCsvMenu(false);
                        exportCsv(filtered, `products_filtered_${new Date().toISOString().slice(0, 10)}.csv`);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-indigo-600 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-500" /> Export Filtered ({filtered.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); exportOrderListCsv(filtered); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-amber-700 font-semibold"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-500" /> Low Stock Order List
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); downloadSampleCsv(); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-slate-700 font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400" /> Download Template
                  </button>
                  <div className="my-1 border-t border-[#f1f3f9]" />
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); downloadRenameCsv(); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-indigo-600 font-medium"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Rename CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCsvMenu(false); renameFileRef.current?.click(); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-emerald-600 font-medium"
                  >
                    <Upload className="w-3.5 h-3.5" /> Upload Rename CSV
                  </button>
                </div>
              )}
            </div>

            {mainCats.length === 0 && (
              <button
                type="button"
                onClick={quickSetupDefaults}
                className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
              >
                + Seed Sample Category
              </button>
            )}
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleCsvUpload} />
            <input ref={renameFileRef} type="file" accept=".csv" className="hidden" onChange={handleRenameCsvUpload} />
          </div>
        )}
      </div>

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => { setStatusFilter('all'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'all' ? 'border-indigo-300 ring-2 ring-indigo-500/10' : 'border-[#eef0f6] hover:border-indigo-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Total Products</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">{activeVariants.length}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter('low'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'low' ? 'border-amber-300 ring-2 ring-amber-500/10' : 'border-[#eef0f6] hover:border-amber-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Low Stock</div>
            <div className="text-2xl font-extrabold text-amber-600 tabular-nums mt-0.5">{lowCount}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter('out'); setPage(1); }}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            statusFilter === 'out' ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-[#eef0f6] hover:border-rose-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <XCircle className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Out of Stock</div>
            <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-0.5">{outCount}</div>
          </div>
        </button>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Stock Value</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {showFinancials ? `৳ ${Math.round(totalValue).toLocaleString()}` : '•••••'}
            </div>
          </div>
        </div>
      </div>

      {negativeCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-800">
            <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold">
                {negativeCount} product{negativeCount > 1 ? 's' : ''} currently {negativeCount > 1 ? 'have' : 'has'} Negative Stock.
              </span>{' '}
              <span className="text-rose-700">
                Inspect History (to undo mistaken adjustments) or add missing Purchases / Adjust Stock.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'negative' ? 'all' : 'negative');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              statusFilter === 'negative'
                ? 'bg-rose-600 text-white'
                : 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-100'
            }`}
          >
            {statusFilter === 'negative' ? 'Showing Negative Stock (Clear)' : `Filter ${negativeCount} Negative Stock`}
          </button>
        </div>
      )}

      {importMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>{importMsg}</span>
          {lastAdjustedVariant && (
            <button
              type="button"
              onClick={() => {
                const v = lastAdjustedVariant;
                setLastAdjustedVariant(null);
                openHistory(v, false, 'adjusts');
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition"
            >
              View in History →
            </button>
          )}
        </div>
      )}

      {/* Clean 1-Row Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search name, brand, category, SKU (e.g. sq 12/76)..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400"
            />
          </div>
          <select
            value={brandFilter}
            onChange={(e) => {
              const nextBrand = e.target.value;
              setBrandFilter(nextBrand);
              if (nextBrand && catFilter) {
                const validCats = new Set(
                  activeVariants
                    .filter((v) => (v.brand_en || '__none__') === nextBrand)
                    .map((v) => v.sub_category_en)
                );
                if (!validCats.has(catFilter)) setCatFilter('');
              }
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
          >
            <option value="">All Brands ({brands.length})</option>
            {brands.map((b) => (
              <option key={b.id} value={b.name_en}>{b.name_en}</option>
            ))}
            <option value="__none__">No Brand</option>
          </select>
          <select
            value={catFilter}
            onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 max-w-[190px]"
          >
            <option value="">
              {brandFilter ? `All in Brand (${availableSubCatNames.length})` : `All Categories (${availableSubCatNames.length})`}
            </option>
            {availableSubCatNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          {availableUnits.length > 1 && (
            <select
              value={unitFilter}
              onChange={(e) => { setUnitFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
            >
              <option value="">All Units</option>
              {availableUnits.map((u) => (
                <option key={u} value={u}>{isCoilUnit(u) ? `${u} (Cable)` : u}</option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value as 'all' | 'in' | 'low' | 'out' | 'negative' | 'price_alert' | 'archived'); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
          >
            <option value="all">All Active</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock ({lowCount})</option>
            <option value="out">Out of Stock ({outCount})</option>
            {negativeCount > 0 && <option value="negative">Negative Stock ({negativeCount})</option>}
            {isAdmin && priceAlertCount > 0 && (
              <option value="price_alert">Price Alert — Loss / ৳0 ({priceAlertCount})</option>
            )}
            {archivedCount > 0 && <option value="archived">Archived ({archivedCount})</option>}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'stock_asc' | 'stock_desc' | 'value_desc' | 'margin_asc')}
            className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
          >
            <option value="name">Name (A – Z)</option>
            <option value="stock_asc">Stock (Low → High)</option>
            <option value="stock_desc">Stock (High → Low)</option>
            {showFinancials && <option value="value_desc">Stock Value (High → Low)</option>}
            {showFinancials && <option value="margin_asc">Margin % (Low → High)</option>}
          </select>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setBrandFilter('');
                setCatFilter('');
                setUnitFilter('');
                setStatusFilter('all');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 transition"
            >
              Reset
            </button>
          )}
        </div>

        {/* Filtered Summary Strip (only shown when a filter is active) */}
        {hasActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1f3f9] text-xs">
            <div className="text-slate-600 tabular-nums">
              Showing <b className="text-slate-900">{filtered.length}</b> matching product{filtered.length === 1 ? '' : 's'}
              {isAdmin && (
                <>
                  {' '}· Filtered Stock Value:{' '}
                  <b className="text-indigo-600">
                    {showFinancials ? `৳ ${Math.round(filteredStockValue).toLocaleString()}` : '•••••'}
                  </b>
                </>
              )}
            </div>
            {isAdmin && filtered.length > 0 && (
              <div className="flex items-center gap-2">
                {(statusFilter === 'low' || statusFilter === 'out') && (
                  <button
                    type="button"
                    onClick={() => exportOrderListCsv(filtered)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-semibold transition"
                  >
                    <Download className="w-3 h-3" /> Export Order List
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(filtered, `products_filtered_${new Date().toISOString().slice(0, 10)}.csv`)
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold transition"
                >
                  <Download className="w-3 h-3" /> Export Filtered CSV
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Product Form */}
      {showAdd && isAdmin && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-2xl border border-indigo-200 shadow-[0_4px_20px_rgba(99,102,241,0.06)] p-5 grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <div className="sm:col-span-3 flex items-center justify-between border-b border-[#f1f3f9] pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">New Product</h3>
            <button type="button" onClick={() => setShowAdd(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Product Name *</label>
            <input type="text" required placeholder="e.g. LED Bulb" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Company / Brand</label>
            <select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })} className={inputCls}>
              <option value="">Select Company / Brand</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name_en}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Type / Category *</label>
            <select required value={form.sub_category_id} onChange={(e) => setForm({ ...form, sub_category_id: e.target.value })} className={inputCls}>
              <option value="">Select Type (e.g. Lighting, Accessories)</option>
              {subCats.map((s) => <option key={s.id} value={s.id}>{s.name_en}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Variant *</label>
            <input type="text" required placeholder="e.g. 7W, 12W" value={form.variant_en} onChange={(e) => setForm({ ...form, variant_en: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Discount Group</label>
            <select value={form.discount_group_id} onChange={(e) => setForm({ ...form, discount_group_id: e.target.value })} className={inputCls}>
              <option value="">None</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.percent}%)</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Unit *</label>
              <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls}>
                <option value="Pcs">Pcs</option>
                <option value="Coil">Coil (Cable)</option>
                <option value="Box">Box</option>
                <option value="Set">Set</option>
                <option value="Roll">Roll</option>
                <option value="Packet">Packet</option>
                <option value="Meter">Meter</option>
                <option value="Kg">Kg</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">SKU / Code</label>
              <input type="text" placeholder="e.g. LED-7W" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Opening Cost (৳)</label>
            <input type="number" step="0.01" value={form.cost_wac} onChange={(e) => setForm({ ...form, cost_wac: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sale Price (৳)</label>
            <input type="number" step="0.01" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Opening Stock</label>
              <input type="number" step="0.01" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Alert Qty</label>
              <input type="number" step="0.01" value={form.reorder_qty} onChange={(e) => setForm({ ...form, reorder_qty: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20">
              {creating ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form onSubmit={handleEditSave} className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-3 flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <h3 className="font-bold text-slate-900 text-base">Edit Product — {editing.product_en}</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Product Name *</label>
              <input type="text" required value={editing.product_en} onChange={(e) => setEditing({ ...editing, product_en: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Company / Brand</label>
              <select value={editing.brand_id ?? ''} onChange={(e) => setEditing({ ...editing, brand_id: e.target.value ? Number(e.target.value) : null })} className={inputCls}>
                <option value="">None</option>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name_en}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Type / Category *</label>
              <select required value={editing.sub_category_id} onChange={(e) => setEditing({ ...editing, sub_category_id: Number(e.target.value) })} className={inputCls}>
                {subCats.map((s) => <option key={s.id} value={s.id}>{s.name_en}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Variant *</label>
              <input type="text" required value={editing.variant_en} onChange={(e) => setEditing({ ...editing, variant_en: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Discount Group</label>
              <select value={editing.discount_group_id ?? ''} onChange={(e) => setEditing({ ...editing, discount_group_id: e.target.value ? Number(e.target.value) : null })} className={inputCls}>
                <option value="">None</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.percent}%)</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Unit</label>
              <input type="text" value={editing.unit || 'Pcs'} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                <span className="inline-flex items-center gap-1">
                  {editing.has_history && <Lock className="w-3 h-3 text-slate-400" />}
                  Cost / WAC (৳) {editing.has_history ? '(Auto)' : ''}
                </span>
                {editing.last_purchase_cost !== undefined && editing.last_purchase_cost > 0 && (
                  <span className="text-[10px] font-medium text-slate-400">
                    Last Pur: ৳{Number(editing.last_purchase_cost).toFixed(2)}
                  </span>
                )}
              </label>
              <input
                type="number"
                step="0.01"
                disabled={Boolean(editing.has_history)}
                value={editing.cost_wac ?? 0}
                onChange={(e) => setEditing({ ...editing, cost_wac: Number(e.target.value) })}
                className={
                  editing.has_history
                    ? 'w-full px-3 py-2 rounded-xl bg-slate-100 border border-[#eceef5] text-sm text-slate-500 font-semibold cursor-not-allowed'
                    : inputCls
                }
              />
              {editing.has_history && (
                <p className="text-[10px] text-slate-400 mt-1">
                  Auto-calculated from Purchase Memos (FIFO). Edit the Purchase Memo to change cost.
                </p>
              )}
            </div>
            <div>
              {(() => {
                const c = Number(editing.cost_wac ?? 0);
                const sp = Number(editing.sale_price ?? 0);
                const profit = sp - c;
                const mPct = sp > 0 && c > 0 ? (profit / sp) * 100 : null;
                return (
                  <>
                    <label className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                      <span>Sale Price (৳)</span>
                      {c > 0 && sp > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            profit <= 0
                              ? 'bg-rose-50 text-rose-600'
                              : (mPct ?? 0) < 10
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {profit <= 0 ? 'Below Cost!' : `+৳${profit.toFixed(0)} (${mPct?.toFixed(1)}%)`}
                        </span>
                      )}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editing.sale_price}
                      onChange={(e) => setEditing({ ...editing, sale_price: Number(e.target.value) })}
                      className={inputCls}
                    />
                    {c > 0 && (
                      <div className="flex items-center gap-1 mt-1">
                        {[10, 15, 20].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setEditing({ ...editing, sale_price: Math.round(c * (1 + pct / 100) * 100) / 100 })}
                            className="px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-[10px] font-semibold"
                          >
                            +{pct}%
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">SKU / Code</label>
              <input type="text" value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400" /> Stock Qty (Locked)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const target = editing;
                    setEditing(null);
                    openAdjust(target);
                  }}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  Adjust Stock →
                </button>
              </label>
              <input
                type="text"
                disabled
                value={formatStockQty(editing.stock_qty, editing.unit, gojPerCoil)}
                className="w-full px-3 py-2 rounded-xl bg-slate-100 border border-[#eceef5] text-sm text-slate-500 font-semibold cursor-not-allowed"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Protected from accidental edits. Use Adjust Stock with a reason.
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Low Stock Alert Qty</label>
              <input type="number" step="0.01" value={editing.reorder_qty} onChange={(e) => setEditing({ ...editing, reorder_qty: Number(e.target.value) })} className={inputCls} />
            </div>
            <div className="sm:col-span-3 flex justify-end items-center gap-2 pt-3 border-t border-[#f1f3f9]">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">
                Cancel
              </button>
              <button type="submit" disabled={editSaving} className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Table */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3">#</th>
                <th className="px-3 py-3">Product</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Unit</th>
                {isAdmin && <th className="px-3 py-3 text-right">Purchase Price</th>}
                <th className="px-3 py-3 text-right">Selling Price</th>
                <th className="px-3 py-3 text-right">Stock</th>
                {isAdmin && <th className="px-3 py-3 text-right">Stock Value</th>}
                <th className="px-3 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {filtered.slice((safePage - 1) * perPage, safePage * perPage).map((v, idx) => {
                const isArchived = v.is_active === 0;
                const canHardDelete = !v.has_history && Math.abs(v.stock_qty) < 1e-4;
                const canArchive = !isArchived && Boolean(v.has_history) && Math.abs(v.stock_qty) < 1e-4;
                const marginPct = getMarginPct(v);
                const lineVal = Math.max(0, v.stock_qty) * (v.cost_wac || 0);
                const status = isArchived
                  ? { label: 'Archived', cls: 'bg-slate-100 text-slate-500' }
                  : v.stock_qty < -0.0001
                  ? { label: 'Negative Stock', cls: 'bg-rose-100 text-rose-700 ring-1 ring-rose-200' }
                  : v.stock_qty <= 0
                  ? { label: 'Out of Stock', cls: 'bg-rose-50 text-rose-600' }
                  : v.stock_qty <= v.reorder_qty
                  ? { label: 'Low Stock', cls: 'bg-amber-50 text-amber-600' }
                  : { label: 'In Stock', cls: 'bg-emerald-50 text-emerald-600' };
                return (
                  <tr key={v.id} className={`hover:bg-[#f8f9fc] transition-colors ${isArchived ? 'opacity-75' : ''}`}>
                    <td className="px-5 py-3 text-slate-400 text-xs">{(safePage - 1) * perPage + idx + 1}</td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-800">
                        {v.product_en}{v.variant_en && v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {[v.brand_en, v.sku].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 text-[11px] font-semibold">
                        {v.sub_category_en}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-500 text-xs">{v.unit}</td>
                    {isAdmin && (
                      <td className="px-3 py-3 text-right text-slate-600">
                        {showFinancials ? `৳ ${(v.cost_wac ?? 0).toFixed(2)}` : '••••'}
                      </td>
                    )}
                    <td className="px-3 py-3 text-right">
                      {canEditPrice && !isArchived ? (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickPriceTarget(v);
                            setQuickPriceVal(String(v.sale_price));
                          }}
                          title="Click to quick-edit Sale Price"
                          className={`group inline-flex items-center gap-1 font-semibold hover:text-indigo-600 transition ${
                            v.sale_price <= 0 ? 'text-rose-600' : 'text-slate-800'
                          }`}
                        >
                          <span>৳ {v.sale_price.toFixed(2)}</span>
                          <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-70 text-indigo-500 transition" />
                        </button>
                      ) : (
                        <div className={`font-semibold ${v.sale_price <= 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                          ৳ {v.sale_price.toFixed(2)}
                        </div>
                      )}
                      {showFinancials && (
                        <div className="mt-0.5">
                          {v.sale_price <= 0 ? (
                            <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-600 text-[10px] font-bold">
                              Set Price!
                            </span>
                          ) : marginPct !== null ? (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                marginPct <= 0
                                  ? 'bg-rose-50 text-rose-600'
                                  : marginPct < 10
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {marginPct <= 0 ? `${marginPct.toFixed(1)}% Loss` : `+${marginPct.toFixed(1)}%`}
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className={`px-3 py-3 text-right font-bold ${v.stock_qty < -0.0001 ? 'text-rose-600' : 'text-slate-900'}`} title={isCoilUnit(v.unit) ? `${v.stock_qty} Coil` : undefined}>
                      <div>{formatStockQty(v.stock_qty, v.unit, gojPerCoil)}</div>
                      {Number(v.gift_stock_qty || 0) > 0.0001 && (
                        <div className="mt-0.5">
                          <span className="inline-flex items-center px-1.5 py-0.2 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold whitespace-nowrap">
                            +{formatStockQty(Number(v.gift_stock_qty || 0), v.unit, gojPerCoil)} 🎁 Gift
                          </span>
                        </div>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-3 text-right font-semibold text-slate-700">
                        {showFinancials ? `৳ ${Math.round(lineVal).toLocaleString()}` : '••••'}
                      </td>
                    )}
                    <td className="px-3 py-3">
                      <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${status.cls}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openHistory(v)}
                        title="360° Stock, Purchase & Sales History"
                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {canEditRecords && (
                        <>
                          {!isArchived && (
                            <>
                              <button
                                type="button"
                                onClick={() => openAdjust(v)}
                                title="Adjust Stock (with Reason)"
                                className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditing(v)}
                                title="Edit Product Details"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canHardDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteVariant(v)}
                              title="Delete Product (0 history)"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canArchive && (
                            <button
                              type="button"
                              onClick={() => handleToggleArchive(v, 0)}
                              title="Archive Product (hide from dropdowns, keep history)"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isArchived && (
                            <button
                              type="button"
                              onClick={() => handleToggleArchive(v, 1)}
                              title="Restore Product to Active Catalog"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold transition"
                            >
                              <RotateCcw className="w-3 h-3" /> Restore
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 10 : 8} className="px-5 py-10 text-center text-xs text-slate-400">
                    {loading ? 'Loading products...' : 'No products found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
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

      {/* Dedicated Stock Adjustment Modal (Admin Only — with Coil+Goj & Opening Cost support) */}
      {adjusting && (() => {
        const curQty = Number(adjusting.stock_qty || 0);
        const isCable = isCoilUnit(adjusting.unit);
        const targetQty = isCable
          ? Math.round((Number(adjForm.coils || 0) + Number(adjForm.goj || 0) / (gojPerCoil || 108)) * 1e6) / 1e6
          : Number(adjForm.new_stock_qty);
        const valid = isCable
          ? Number.isFinite(Number(adjForm.coils)) && Number.isFinite(Number(adjForm.goj))
          : adjForm.new_stock_qty.trim() !== '' && Number.isFinite(targetQty);
        const delta = valid ? Math.round((targetQty - curQty) * 1e6) / 1e6 : 0;
        return (
          <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
              onSubmit={handleAdjustSave}
              className="w-full max-w-md bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="font-bold text-slate-900 text-base">Adjust Stock</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {adjusting.product_en}
                    {adjusting.variant_en !== 'Standard' ? ` — ${adjusting.variant_en}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => setAdjusting(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-[#f8f9fc] rounded-xl border border-[#eceef5] p-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Current Stock</div>
                  <div className={`text-base font-extrabold mt-0.5 ${curQty < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                    {formatStockQty(curQty, adjusting.unit, gojPerCoil)}
                  </div>
                  {isCable && <div className="text-[10px] text-slate-400">{curQty.toFixed(4)} Coil</div>}
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-400">Difference (Δ)</div>
                  <div
                    className={`text-base font-extrabold mt-0.5 ${
                      !valid || Math.abs(delta) < 1e-6
                        ? 'text-slate-400'
                        : delta > 0
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {!valid || Math.abs(delta) < 1e-6
                      ? '0'
                      : `${delta > 0 ? '+' : '−'}${formatStockQty(Math.abs(delta), adjusting.unit, gojPerCoil)}`}
                  </div>
                </div>
              </div>

              {isCable ? (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">New Coils *</label>
                    <input
                      type="number"
                      step="1"
                      required
                      value={adjForm.coils}
                      onChange={(e) => setAdjForm({ ...adjForm, coils: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">+ Goj (/{gojPerCoil})</label>
                    <input
                      type="number"
                      step="0.5"
                      value={adjForm.goj}
                      onChange={(e) => setAdjForm({ ...adjForm, goj: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                    <input
                      type="date"
                      value={adjForm.date}
                      onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      New Stock Qty ({adjusting.unit}) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={adjForm.new_stock_qty}
                      onChange={(e) => setAdjForm({ ...adjForm, new_stock_qty: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                    <input
                      type="date"
                      value={adjForm.date}
                      onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              {delta > 1e-6 && (() => {
                const isGift = adjForm.reason === GIFT_ADJUST_REASON;
                return (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Unit Cost for Added Stock (৳ / {adjusting.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={isGift}
                    value={isGift ? '0' : adjForm.unit_cost}
                    onChange={(e) => setAdjForm({ ...adjForm, unit_cost: e.target.value })}
                    className={
                      isGift
                        ? 'w-full px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-bold cursor-not-allowed'
                        : inputCls
                    }
                  />
                  <p className={`text-[10px] mt-0.5 ${isGift ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                    {isGift
                      ? 'Free Gift batch is stored at ৳0 cost — does NOT change your product purchase rate or stock value! Selling it records 100% profit.'
                      : 'Used to value this added stock in FIFO & Balance Sheet (defaults to current WAC).'}
                  </p>
                </div>
                );
              })()}

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reason *</label>
                <select
                  required
                  value={adjForm.reason}
                  onChange={(e) => {
                    const nextReason = e.target.value;
                    setAdjForm((prev) => ({
                      ...prev,
                      reason: nextReason,
                      unit_cost:
                        nextReason === GIFT_ADJUST_REASON
                          ? '0'
                          : prev.reason === GIFT_ADJUST_REASON
                          ? String(Number(adjusting.cost_wac || adjusting.last_purchase_cost || 0))
                          : prev.unit_cost,
                    }));
                  }}
                  className={inputCls}
                >
                  {ADJUST_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Additional Note (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Counted shelf physically, found 2 pcs..."
                  value={adjForm.note}
                  onChange={(e) => setAdjForm({ ...adjForm, note: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
                <button
                  type="button"
                  onClick={() => setAdjusting(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjSaving || !valid || Math.abs(delta) < 1e-6}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-xs font-semibold shadow-sm"
                >
                  {adjSaving ? 'Saving...' : 'Confirm Adjustment'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* 360° Product History Modal (All Movements | Purchase History | Sales History) */}
      {historyFor && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-[#eef0f6] p-6 space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f1f3f9] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Product History — {historyFor.product_en}
                  {historyFor.variant_en !== 'Standard' ? ` (${historyFor.variant_en})` : ''}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  Current Stock:{' '}
                  <span className={`font-bold ${historyFor.stock_qty < -0.0001 ? 'text-rose-600' : 'text-slate-700'}`}>
                    {formatStockQty(historyFor.stock_qty, historyFor.unit, gojPerCoil)}
                  </span>
                  {isCoilUnit(historyFor.unit) ? ` (${Number(historyFor.stock_qty).toFixed(4)} Coil)` : ` ${historyFor.unit}`}
                  {historyFor.sku ? ` · SKU: ${historyFor.sku}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = historyFor;
                      setHistoryFor(null);
                      openAdjust(target);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Stock
                  </button>
                )}
                <button type="button" onClick={() => setHistoryFor(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 5 Clean Pill Tabs */}
            <div className="inline-flex flex-wrap rounded-xl bg-[#f5f6fa] p-1 gap-1 self-start">
              <button
                type="button"
                onClick={() => setHistoryTab('moves')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  historyTab === 'moves' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All Movements ({moves.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('adjusts')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  historyTab === 'adjusts' ? 'bg-white text-amber-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Adjustments ({moves.filter((m) => m.type === 'adjust').length})
              </button>
              {!hideCost && (
                <button
                  type="button"
                  onClick={() => setHistoryTab('purchases')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    historyTab === 'purchases' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Purchases ({historyPurchases.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryTab('sales')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  historyTab === 'sales' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Sales ({historySales.length})
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setHistoryTab('prices')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    historyTab === 'prices' ? 'bg-white text-violet-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Price Log ({historyPrices.length})
                </button>
              )}
            </div>

            <div className="overflow-y-auto flex-1 border border-[#eef0f6] rounded-xl">
              {historyLoading ? (
                <div className="p-10 text-center text-xs text-slate-400">Loading product history...</div>
              ) : historyTab === 'moves' || historyTab === 'adjusts' ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Memo / Party</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      {!hideCost && <th className="px-3 py-2.5 text-right">Unit Cost</th>}
                      <th className="px-3 py-2.5 text-right">Running Stock</th>
                      <th className="px-3 py-2.5">Note</th>
                      {isAdmin && <th className="px-3 py-2.5 text-right">Undo</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {(historyTab === 'adjusts' ? moves.filter((m) => m.type === 'adjust') : moves).map((m) => {
                      const qtyVal = m.display_qty_delta !== undefined ? m.display_qty_delta : m.qty_delta;
                      const unitLbl = m.display_unit ? ` ${m.display_unit}` : '';
                      const costVal = m.display_unit_cost !== undefined ? m.display_unit_cost : m.unit_cost;
                      const badgeCls =
                        m.type === 'purchase'
                          ? 'bg-emerald-50 text-emerald-700'
                          : m.type === 'sale'
                          ? 'bg-indigo-50 text-indigo-700'
                          : m.type === 'adjust'
                          ? 'bg-amber-50 text-amber-700'
                          : m.type === 'return'
                          ? 'bg-violet-50 text-violet-700'
                          : 'bg-slate-100 text-slate-600';
                      return (
                        <tr key={m.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{m.date}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${m.is_free_gift === 1 ? 'bg-emerald-100 text-emerald-700' : badgeCls}`}>
                              {m.is_free_gift === 1 ? '🎁 Gift' : m.type}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {m.memo_no ? (
                              <div>
                                <span className="font-semibold text-slate-800">{m.memo_no}</span>
                                {m.party_name && <span className="text-slate-500 ml-1">· {m.party_name}</span>}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${qtyVal >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                            {qtyVal >= 0 ? `+${qtyVal}` : qtyVal}{unitLbl}
                          </td>
                          {!hideCost && (
                            <td className="px-3 py-2 text-right text-slate-600 whitespace-nowrap">
                              ৳ {Number(costVal || 0).toFixed(2)}
                            </td>
                          )}
                          <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${(m.running_balance ?? 0) < -0.0001 ? 'text-rose-600' : 'text-slate-800'}`}>
                            {m.running_balance !== undefined
                              ? formatStockQty(m.running_balance, historyFor.unit, gojPerCoil)
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-500 max-w-[200px] truncate" title={m.note || ''}>
                            {m.note || '—'}
                          </td>
                          {isAdmin && (
                            <td className="px-3 py-2 text-right">
                              {m.type === 'adjust' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReverseTarget({
                                      id: m.id,
                                      date: m.date,
                                      productLabel: historyFor.product_en,
                                      qtyLabel: `${qtyVal >= 0 ? `+${qtyVal}` : qtyVal}${unitLbl}`,
                                      note: m.note || '—',
                                    });
                                    setReverseConfirm('');
                                  }}
                                  title="Reverse / Delete this manual stock adjustment"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold transition"
                                >
                                  <Trash2 className="w-3 h-3" /> Reverse
                                </button>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {(historyTab === 'adjusts' ? moves.filter((m) => m.type === 'adjust') : moves).length === 0 && (
                      <tr>
                        <td colSpan={isAdmin ? 8 : 6} className="px-3 py-8 text-center text-slate-400">
                          {historyTab === 'adjusts' ? 'No manual stock adjustments for this product.' : 'No stock movements yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : historyTab === 'prices' ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5">Date &amp; Time</th>
                      <th className="px-3 py-2.5 text-right">Old Sale Price</th>
                      <th className="px-3 py-2.5 text-right">New Sale Price</th>
                      <th className="px-3 py-2.5 text-right">Change</th>
                      <th className="px-3 py-2.5">Source</th>
                      <th className="px-3 py-2.5">Changed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {historyPrices.map((pc) => {
                      const diff = pc.new_sale_price - pc.old_sale_price;
                      return (
                        <tr key={pc.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{pc.created_at}</td>
                          <td className="px-3 py-2 text-right text-slate-500">৳ {pc.old_sale_price.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">৳ {pc.new_sale_price.toFixed(2)}</td>
                          <td className={`px-3 py-2 text-right font-bold ${diff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {diff >= 0 ? `+৳${diff.toFixed(2)}` : `-৳${Math.abs(diff).toFixed(2)}`}
                          </td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[10px] font-semibold">
                              {pc.source === 'quick_edit' ? 'Quick Edit' : 'Edit Product'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600 font-medium">{pc.user_name}</td>
                        </tr>
                      );
                    })}
                    {historyPrices.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                          No Sale Price changes recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : historyTab === 'purchases' ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Memo #</th>
                      <th className="px-3 py-2.5">Supplier</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-right">List Rate</th>
                      <th className="px-3 py-2.5 text-right">Disc %</th>
                      <th className="px-3 py-2.5 text-right">Landed Cost</th>
                      <th className="px-3 py-2.5 text-right">Net Total</th>
                      <th className="px-3 py-2.5 text-right">FIFO Left</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {historyPurchases.map((p) => (
                      <tr key={p.id} className={`hover:bg-[#f8f9fc] ${p.is_free_gift === 1 ? 'bg-emerald-50/35' : ''}`}>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{p.date}</td>
                        <td className="px-3 py-2 font-semibold text-indigo-600 whitespace-nowrap">
                          <span>{p.memo_no}</span>
                          {p.is_free_gift === 1 && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9.5px] font-bold">
                              🎁 Gift
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800">{p.supplier_name}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-600 whitespace-nowrap">
                          {formatStockQty(p.qty, historyFor.unit, gojPerCoil)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600">
                          {p.is_free_gift === 1 ? 'FREE' : `৳ ${Number(p.unit_price || 0).toFixed(2)}`}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-500">
                          {p.is_free_gift === 1 ? '—' : Number(p.discount_pct || 0) > 0 ? `${Number(p.discount_pct).toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">
                          ৳ {Number(p.exact_unit_cost || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900">
                          ৳ {Number(p.net_value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${Number(p.qty_remaining) > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                            {formatStockQty(Number(p.qty_remaining || 0), historyFor.unit, gojPerCoil)}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {historyPurchases.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                          No purchase memos recorded for this product yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Memo #</th>
                      <th className="px-3 py-2.5">Customer</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-right">Sale Rate</th>
                      <th className="px-3 py-2.5 text-right">Line Total</th>
                      {!hideCost && <th className="px-3 py-2.5 text-right">Profit</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {historySales.map((s) => (
                      <tr key={s.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{s.date}</td>
                        <td className="px-3 py-2 font-semibold text-indigo-600 whitespace-nowrap">{s.memo_no}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">{s.customer_name}</td>
                        <td className="px-3 py-2 text-right font-bold text-slate-800 whitespace-nowrap">
                          {s.display_qty} {s.display_unit}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600">৳ {Number(s.display_price || 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900">
                          ৳ {Number(s.line_total || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        {!hideCost && (
                          <td className={`px-3 py-2 text-right font-bold ${(s.line_profit ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            ৳ {Number(s.line_profit || 0).toFixed(2)}
                          </td>
                        )}
                      </tr>
                    ))}
                    {historySales.length === 0 && (
                      <tr>
                        <td colSpan={hideCost ? 6 : 7} className="px-3 py-8 text-center text-slate-400">
                          No sales recorded for this product yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 1-Click Quick Sale Price Edit Modal (Admin) */}
      {quickPriceTarget && (() => {
        const c = Number(quickPriceTarget.cost_wac ?? 0);
        const sp = Number(quickPriceVal || 0);
        const profit = sp - c;
        const mPct = sp > 0 && c > 0 ? (profit / sp) * 100 : null;
        return (
          <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => !quickPriceSaving && setQuickPriceTarget(null)}>
            <form
              onSubmit={handleQuickPriceSave}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Quick Update Sale Price</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {quickPriceTarget.product_en}
                    {quickPriceTarget.variant_en !== 'Standard' ? ` — ${quickPriceTarget.variant_en}` : ''}
                  </p>
                </div>
                <button type="button" disabled={quickPriceSaving} onClick={() => setQuickPriceTarget(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#f8f9fc] border border-[#eceef5] rounded-xl px-3.5 py-2.5 text-xs tabular-nums">
                <div>
                  <div className="text-[10.5px] text-slate-400">Purchase Cost (WAC)</div>
                  <div className="font-bold text-slate-800">৳ {c.toFixed(2)}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10.5px] text-slate-400">Live Profit / Margin</div>
                  <div className={`font-bold ${c > 0 && profit <= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {c > 0 ? `${profit >= 0 ? '+' : ''}৳${profit.toFixed(2)} (${mPct !== null ? `${mPct.toFixed(1)}%` : '—'})` : '—'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">New Sale Price (৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  autoFocus
                  value={quickPriceVal}
                  onChange={(e) => setQuickPriceVal(e.target.value)}
                  className={inputCls}
                />
                {c > 0 && (
                  <div className="flex items-center gap-1.5 mt-2">
                    <span className="text-[10.5px] text-slate-400">Quick markup:</span>
                    {[10, 15, 20, 25].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setQuickPriceVal(String(Math.round(c * (1 + pct / 100) * 100) / 100))}
                        className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold"
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                )}
                {c > 0 && sp > 0 && sp <= c && (
                  <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                    Warning: Sale price is at or below Purchase Cost (৳{c.toFixed(2)})!
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
                <button type="button" disabled={quickPriceSaving} onClick={() => setQuickPriceTarget(null)} className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">
                  Cancel
                </button>
                <button type="submit" disabled={quickPriceSaving} className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-xs font-bold shadow-sm shadow-indigo-500/20">
                  {quickPriceSaving ? 'Saving...' : 'Save Price'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Shop-Wide Stock Adjustment History Modal (Admin) */}
      {showShopAdj && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => setShowShopAdj(false)}>
          <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-6 space-y-4 max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f1f3f9] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-amber-500" />
                  <span>Shop-Wide Stock Adjustment History ({filteredShopAdj.length})</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">Every manual stock adjustment across all products with value impact &amp; safe reversal</p>
              </div>
              <button type="button" onClick={() => setShowShopAdj(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search product, brand, note..."
                  value={shopAdjSearch}
                  onChange={(e) => { setShopAdjSearch(e.target.value); setShopAdjPage(1); }}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs"
                />
              </div>
              <select
                value={shopAdjReason}
                onChange={(e) => { setShopAdjReason(e.target.value); setShopAdjPage(1); }}
                className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-700"
              >
                <option value="">All Reasons</option>
                {ADJUST_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              {(shopAdjSearch || shopAdjReason) && (
                <button
                  type="button"
                  onClick={() => { setShopAdjSearch(''); setShopAdjReason(''); setShopAdjPage(1); }}
                  className="px-2.5 py-1.5 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-500 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="overflow-y-auto flex-1 border border-[#eef0f6] rounded-xl">
              {shopAdjLoading ? (
                <div className="p-10 text-center text-xs text-slate-400">Loading adjustments...</div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Product</th>
                      <th className="px-3 py-2.5 text-right">Δ Qty</th>
                      <th className="px-3 py-2.5 text-right">Value Impact</th>
                      <th className="px-3 py-2.5">Reason &amp; Note</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                    {filteredShopAdj.slice((safeShopAdjPage - 1) * 10, safeShopAdjPage * 10).map((a) => {
                      const prodLbl = `${a.product_en}${a.variant_en !== 'Standard' ? ` — ${a.variant_en}` : ''}`;
                      const qtyLbl = `${a.qty_delta >= 0 ? '+' : '−'}${formatStockQty(Math.abs(a.qty_delta), a.unit, gojPerCoil)}`;
                      return (
                        <tr key={a.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{String(a.date || '').slice(0, 10)}</td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{prodLbl}</div>
                            {a.brand_en && <div className="text-[10.5px] text-slate-400">{a.brand_en}</div>}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${a.qty_delta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {qtyLbl}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap ${a.value_impact >= 0 ? 'text-slate-700' : 'text-rose-600'}`}>
                            {showFinancials ? `${a.value_impact >= 0 ? '+' : '-'}৳ ${Math.abs(a.value_impact).toFixed(2)}` : '••••'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 max-w-[260px]" title={a.note || ''}>
                            {a.note || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTarget({
                                  id: a.id,
                                  date: String(a.date || '').slice(0, 10),
                                  productLabel: prodLbl,
                                  qtyLabel: qtyLbl,
                                  note: a.note || '—',
                                  fromShopModal: true,
                                });
                                setReverseConfirm('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold transition"
                            >
                              <Trash2 className="w-3 h-3" /> Reverse
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredShopAdj.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-10 text-center text-slate-400">
                          No manual stock adjustments found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {filteredShopAdj.length > 10 && (
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>
                  Showing {(safeShopAdjPage - 1) * 10 + 1}–{Math.min(safeShopAdjPage * 10, filteredShopAdj.length)} of {filteredShopAdj.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeShopAdjPage <= 1}
                    onClick={() => setShopAdjPage(Math.max(1, safeShopAdjPage - 1))}
                    className="px-2.5 py-1 rounded-lg border border-[#eceef5] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="px-2 font-semibold text-slate-700">{safeShopAdjPage} / {shopAdjTotalPages}</span>
                  <button
                    type="button"
                    disabled={safeShopAdjPage >= shopAdjTotalPages}
                    onClick={() => setShopAdjPage(Math.min(shopAdjTotalPages, safeShopAdjPage + 1))}
                    className="px-2.5 py-1 rounded-lg border border-[#eceef5] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Enterprise-Safe Reverse Stock Adjustment Modal (with past-date CONFIRM guard) */}
      {reverseTarget && (() => {
        const isPastDate = String(reverseTarget.date || '').slice(0, 10) < new Date().toISOString().slice(0, 10);
        const canConfirm = !isPastDate || reverseConfirm.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/45 z-[60] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl border border-[#eef0f6] shadow-2xl p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Reverse Stock Adjustment?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {reverseTarget.productLabel} · <b>{reverseTarget.qtyLabel}</b> ({reverseTarget.date})
                  </p>
                </div>
                <button type="button" disabled={reverseBusy} onClick={() => setReverseTarget(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-40">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="font-bold">Note: {reverseTarget.note}</div>
                <div className="text-[11px]">
                  This deletes the manual adjustment row and replays FIFO stock batches. Real Purchase &amp; Sale memos are never touched.
                </div>
              </div>

              {isPastDate && (
                <div>
                  <label className="block text-[11px] font-semibold text-rose-600 mb-1">
                    Past-date adjustment — type <b>CONFIRM</b> to unlock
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
                <button
                  type="button"
                  disabled={reverseBusy}
                  onClick={() => setReverseTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#eceef5] text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  Keep Adjustment
                </button>
                <button
                  type="button"
                  disabled={!canConfirm || reverseBusy}
                  onClick={handleConfirmReverseAdjust}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {reverseBusy ? 'Reversing...' : 'Yes, Reverse Adjustment'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Manage Companies & Categories Modal */}
      {showManageModal && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => setShowManageModal(false)}>
          <div className="bg-white rounded-2xl border border-[#eef0f6] max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <div className="font-bold text-slate-900">Manage Companies &amp; Categories</div>
              <button type="button" onClick={() => setShowManageModal(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-2">Companies / Brands ({brands.length})</div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newBrandName.trim()) return;
                    await api('/api/catalog/brands', { method: 'POST', body: JSON.stringify({ name_en: newBrandName.trim() }) });
                    setNewBrandName('');
                    load();
                  }}
                  className="flex gap-1.5 mb-2.5"
                >
                  <input type="text" placeholder="New company name..." value={newBrandName} onChange={(e) => setNewBrandName(e.target.value)} className="flex-1 px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-500 text-white text-xs font-semibold">+ Add</button>
                </form>
                <div className="divide-y divide-[#f5f6fa] border border-[#eef0f6] rounded-xl max-h-72 overflow-y-auto">
                  {brands.map((b) => (
                    <div key={b.id} className="flex items-center justify-between px-3 py-2 text-xs hover:bg-[#f8f9fc]">
                      <span className="font-medium text-slate-800">{b.name_en}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = prompt('Rename Company / Brand:', b.name_en);
                          if (next && next.trim() && next.trim() !== b.name_en) {
                            await api(`/api/catalog/brands/${b.id}`, { method: 'PATCH', body: JSON.stringify({ name_en: next.trim() }) });
                            load();
                          }
                        }}
                        className="text-indigo-600 hover:underline font-semibold"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-2">Categories ({subCats.length})</div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCatName.trim()) return;
                    await api('/api/catalog/sub-categories', { method: 'POST', body: JSON.stringify({ name_en: newCatName.trim(), main_category_id: mainCats[0]?.id || 1 }) });
                    setNewCatName('');
                    load();
                  }}
                  className="flex gap-1.5 mb-2.5"
                >
                  <input type="text" placeholder="New category name..." value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="flex-1 px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs" />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-500 text-white text-xs font-semibold">+ Add</button>
                </form>
                <div className="divide-y divide-[#f5f6fa] border border-[#eef0f6] rounded-xl max-h-72 overflow-y-auto">
                  {subCats.map((s) => (
                    <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs hover:bg-[#f8f9fc]">
                      <span className="font-medium text-slate-800">{s.name_en}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = prompt('Rename Category:', s.name_en);
                          if (next && next.trim() && next.trim() !== s.name_en) {
                            await api(`/api/catalog/sub-categories/${s.id}`, { method: 'PATCH', body: JSON.stringify({ name_en: next.trim() }) });
                            load();
                          }
                        }}
                        className="text-indigo-600 hover:underline font-semibold"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
