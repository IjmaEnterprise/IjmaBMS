import { useEffect, useState } from 'react';
import { RotateCcw, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import ProductSearchSelect, { type SearchableVariant } from '../components/ProductSearchSelect';
import { formatStockQty, getUnitFactor, isCoilUnit } from '../lib/units';

interface ReturnRow {
  id: number;
  date: string;
  return_type: 'sale_return' | 'purchase_return';
  party_name: string;
  product_name: string;
  qty: number;
  unit_price: number;
  total_amount: number;
  refund_method: string;
  note: string;
  base_unit?: string;
  display_qty?: number;
  display_unit?: string;
  display_price?: number;
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

export default function ReturnsPage() {
  const [returnType, setReturnType] = useState<'sale_return' | 'purchase_return'>('sale_return');
  const [variants, setVariants] = useState<SearchableVariant[]>([]);
  const [customers, setCustomers] = useState<{ id: number; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: number; name: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [items, setItems] = useState<ReturnRow[]>([]);
  const [partyMemos, setPartyMemos] = useState<{ id: number; memo_no: string; date: string; total_amount: number }[]>([]);
  const [selectedMemoId, setSelectedMemoId] = useState('');
  const [gojPerCoil, setGojPerCoil] = useState(108);
  const [preventNegativeStock, setPreventNegativeStock] = useState(true);
  const [memoItems, setMemoItems] = useState<
    {
      variant_id: number;
      product_en: string;
      variant_en: string;
      qty: number;
      unit_price: number;
      display_qty: number;
      display_unit: string;
      display_price: number;
      return_qty: number;
    }[]
  >([]);

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    party_id: '',
    variant_id: '',
    qty: '1',
    sell_unit: 'Coil' as 'Coil' | 'Goj' | 'Meter',
    unit_price: '',
    refund_method: 'due_adjust' as 'due_adjust' | 'cash_refund',
    account_id: '1',
    note: '',
  });

  const loadAll = async () => {
    const [retRes, varRes, custRes, supRes, accRes, setRes] = await Promise.all([
      api<{ items: ReturnRow[] }>('/api/returns'),
      api<{ items: SearchableVariant[] }>('/api/catalog/variants'),
      api<{ items: { id: number; name: string }[] }>('/api/parties/customers'),
      api<{ items: { id: number; name: string }[] }>('/api/parties/suppliers'),
      api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
      api<{ settings: Record<string, string> }>('/api/settings'),
    ]);
    setItems(retRes.items || []);
    setVariants(varRes.items || []);
    setCustomers(custRes.items || []);
    setSuppliers(supRes.items || []);
    setAccounts(accRes.accounts || []);
    if (setRes.settings?.cable_goj_per_coil) setGojPerCoil(Number(setRes.settings.cable_goj_per_coil));
    setPreventNegativeStock(setRes.settings?.prevent_negative_stock !== '0');
  };

  useEffect(() => {
    loadAll();
  }, []);

  const parties = returnType === 'sale_return' ? customers : suppliers;

  // Check stock shortage strictly for Purchase Returns (Shop -> Supplier deducts stock)
  const purchaseReturnShortages: Array<{ label: string; requested: string; available: string }> = [];
  if (returnType === 'purchase_return' && preventNegativeStock) {
    if (selectedMemoId && memoItems.length > 0) {
      for (const m of memoItems) {
        if (m.return_qty <= 0) continue;
        const v = variants.find((x) => x.id === m.variant_id);
        if (!v) continue;
        const factor = getUnitFactor(m.display_unit, v.unit, gojPerCoil);
        const reqBase = m.return_qty / (factor || 1);
        const avail = Number(v.stock_qty ?? 0);
        if (reqBase > avail + 1e-4) {
          purchaseReturnShortages.push({
            label: `${m.product_en}${m.variant_en !== 'Standard' ? ` — ${m.variant_en}` : ''}`,
            requested: formatStockQty(reqBase, v.unit, gojPerCoil),
            available: formatStockQty(avail, v.unit, gojPerCoil),
          });
        }
      }
    } else if (form.variant_id && Number(form.qty) > 0) {
      const v = variants.find((x) => String(x.id) === form.variant_id);
      if (v) {
        const effUnit = isCoilUnit(v.unit) ? form.sell_unit : (v.unit || 'Pcs');
        const factor = getUnitFactor(effUnit, v.unit, gojPerCoil);
        const reqBase = Number(form.qty) / (factor || 1);
        const avail = Number(v.stock_qty ?? 0);
        if (reqBase > avail + 1e-4) {
          purchaseReturnShortages.push({
            label: `${v.product_en}${v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}`,
            requested: formatStockQty(reqBase, v.unit, gojPerCoil),
            available: formatStockQty(avail, v.unit, gojPerCoil),
          });
        }
      }
    }
  }
  const returnBlockedByStock = purchaseReturnShortages.length > 0;

  const handleProductChange = (variantId: string) => {
    const v = variants.find((x) => String(x.id) === variantId);
    const memoIt = memoItems.find((m) => String(m.variant_id) === variantId);
    const price = memoIt
      ? memoIt.display_price
      : returnType === 'sale_return'
      ? (v?.sale_price ?? v?.cost_wac ?? 0)
      : (v?.last_purchase_cost ?? v?.cost_wac ?? 0);
    setForm({
      ...form,
      variant_id: variantId,
      sell_unit: 'Coil',
      unit_price: variantId ? String(price) : '',
    });
  };

  const handlePartyChange = async (partyId: string) => {
    setForm({ ...form, party_id: partyId, variant_id: '', unit_price: '' });
    setSelectedMemoId('');
    setMemoItems([]);
    if (!partyId) {
      setPartyMemos([]);
      return;
    }
    const pType = returnType === 'sale_return' ? 'customer' : 'supplier';
    const res = await api<{ memos: typeof partyMemos }>(`/api/parties/${pType}/${partyId}/payments`);
    setPartyMemos(res.memos || []);
  };

  const handleMemoChange = async (memoId: string) => {
    setSelectedMemoId(memoId);
    setMemoItems([]);
    if (!memoId) return;
    if (returnType === 'sale_return') {
      const res = await api<{
        items: {
          variant_id: number;
          product_en: string;
          variant_en: string;
          qty: number;
          unit_price: number;
          unit?: string;
          display_qty?: number;
          display_unit?: string;
          display_price?: number;
        }[];
      }>(`/api/sales/${memoId}`);
      setMemoItems(
        (res.items || []).map((it) => ({
          ...it,
          display_qty: it.display_qty ?? it.qty,
          display_unit: it.display_unit || it.unit || 'Pcs',
          display_price: it.display_price ?? it.unit_price,
          return_qty: 0,
        }))
      );
    } else {
      const res = await api<{
        items: { variant_id: number; product_en: string; variant_en: string; qty: number; unit_price: number; unit?: string }[];
      }>(`/api/purchases/${memoId}`);
      setMemoItems(
        (res.items || []).map((it) => ({
          ...it,
          display_qty: it.qty,
          display_unit: it.unit || 'Pcs',
          display_price: it.unit_price,
          return_qty: 0,
        }))
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (returnBlockedByStock) return;
    const p = parties.find((x) => String(x.id) === form.party_id);
    try {
      if (selectedMemoId && memoItems.length > 0) {
        const toReturn = memoItems.filter((m) => m.return_qty > 0);
        if (toReturn.length === 0) return;
        for (const m of toReturn) {
          await api('/api/returns', {
            method: 'POST',
            body: JSON.stringify({
              date: form.date,
              return_type: returnType,
              party_id: form.party_id ? Number(form.party_id) : null,
              party_name: p?.name || '',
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
        }
        setSelectedMemoId('');
        setMemoItems([]);
        setForm({ ...form, variant_id: '', qty: '1', unit_price: '', note: '' });
        loadAll();
        return;
      }

      if (!form.variant_id || Number(form.qty) <= 0) return;
      const selV = variants.find((x) => String(x.id) === form.variant_id);
      const effUnit = isCoilUnit(selV?.unit) ? form.sell_unit : (selV?.unit || 'Pcs');
      await api('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          date: form.date,
          return_type: returnType,
          party_id: form.party_id ? Number(form.party_id) : null,
          party_name: p?.name || '',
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
      setForm({ ...form, variant_id: '', qty: '1', unit_price: '', note: '' });
      loadAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Return failed');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Product Returns</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Sales returns (stock in) &amp; purchase returns (stock out) with automatic due or cash adjustment
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-[#eceef5] p-1">
          <button
            type="button"
            onClick={() => {
              setReturnType('sale_return');
              setForm({ ...form, party_id: '' });
              setSelectedMemoId('');
              setMemoItems([]);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              returnType === 'sale_return' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Sales Return (Customer → Shop)
          </button>
          <button
            type="button"
            onClick={() => {
              setReturnType('purchase_return');
              setForm({ ...form, party_id: '' });
              setSelectedMemoId('');
              setMemoItems([]);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              returnType === 'purchase_return' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Purchase Return (Shop → Supplier)
          </button>
        </div>
      </div>

      {/* Form Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 grid grid-cols-1 sm:grid-cols-6 gap-3.5 items-end"
      >
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            {returnType === 'sale_return' ? 'Customer' : 'Supplier / SR'}
          </label>
          <select value={form.party_id} onChange={(e) => handlePartyChange(e.target.value)} className={inputCls}>
            <option value="">Walk-in / Optional</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Select Memo (Optional)</label>
          <select
            value={selectedMemoId}
            onChange={(e) => handleMemoChange(e.target.value)}
            disabled={!form.party_id || partyMemos.length === 0}
            className={`${inputCls} disabled:opacity-60`}
          >
            <option value="">
              {!form.party_id ? 'Select customer/supplier first...' : partyMemos.length === 0 ? 'No memos found' : 'All Products...'}
            </option>
            {partyMemos.map((m) => (
              <option key={m.id} value={m.id}>{m.memo_no} ({m.date} · ৳{Number(m.total_amount).toFixed(0)})</option>
            ))}
          </select>
        </div>

        {memoItems.length > 0 ? (
          <div className="sm:col-span-6 border border-[#eef0f6] rounded-2xl overflow-hidden">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-3 py-2.5 text-right">Memo Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit Price (৳)</th>
                  <th className="px-3 py-2.5 text-right w-32">Return Qty</th>
                  <th className="px-4 py-2.5 text-right">Return Total (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                {memoItems.map((m, idx) => (
                  <tr key={`${m.variant_id}-${idx}`}>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">
                      {m.product_en}{m.variant_en !== 'Standard' ? ` — ${m.variant_en}` : ''}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{m.display_qty} {m.display_unit}</td>
                    <td className="px-3 py-2.5 text-right font-medium">৳ {Number(m.display_price).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={m.display_qty}
                        value={m.return_qty}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          const val = Math.min(m.display_qty, Math.max(0, isNaN(raw) ? 0 : raw));
                          setMemoItems((prev) => prev.map((row, i) => (i === idx ? { ...row, return_qty: val } : row)));
                        }}
                        className="w-24 px-2.5 py-1 rounded-lg bg-[#f8f9fc] border border-[#eceef5] text-sm text-right"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                      ৳ {(m.return_qty * m.display_price).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#f8f9fc] border-t border-[#f1f3f9] tabular-nums">
                <tr>
                  <td colSpan={4} className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase">Total Return Amount</td>
                  <td className="px-4 py-2.5 text-right font-extrabold text-indigo-600">
                    ৳ {memoItems.reduce((s, m) => s + m.return_qty * m.display_price, 0).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <>
            <div className="sm:col-span-3">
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
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Qty *</label>
              <div className="flex gap-1">
                <input type="number" step="0.01" required value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className={inputCls} />
                {isCoilUnit(variants.find((x) => String(x.id) === form.variant_id)?.unit) && (
                  <select
                    value={form.sell_unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as 'Coil' | 'Goj' | 'Meter';
                      const v = variants.find((x) => String(x.id) === form.variant_id);
                      const basePrice = returnType === 'sale_return' ? (v?.sale_price ?? v?.cost_wac ?? 0) : (v?.last_purchase_cost ?? v?.cost_wac ?? 0);
                      const factor = getUnitFactor(nextUnit, v?.unit, gojPerCoil);
                      setForm({ ...form, sell_unit: nextUnit, unit_price: String(+(basePrice / factor).toFixed(2)) });
                    }}
                    className="px-2 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-semibold"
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
              <input type="number" step="0.01" required value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} className={inputCls} />
            </div>
          </>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Adjustment</label>
          <select value={form.refund_method} onChange={(e) => setForm({ ...form, refund_method: e.target.value as 'due_adjust' | 'cash_refund' })} className={inputCls}>
            <option value="due_adjust">Adjust Due</option>
            <option value="cash_refund">Cash Refund</option>
          </select>
        </div>
        {form.refund_method === 'cash_refund' && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account</label>
            <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className={inputCls}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}
        <div className={form.refund_method === 'cash_refund' ? 'sm:col-span-3' : 'sm:col-span-4'}>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
          <input type="text" placeholder="Reason for return..." value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />
        </div>
        {returnBlockedByStock && (
          <div className="sm:col-span-6 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 space-y-1">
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
        <div>
          <button
            type="submit"
            disabled={returnBlockedByStock}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm shadow-indigo-500/20 transition"
          >
            <RotateCcw className="w-4 h-4" /> Save Return
          </button>
        </div>
      </form>

      {/* Return History Table */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#f1f3f9] font-bold text-slate-900 text-sm">
          Return History ({items.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Party</th>
                <th className="px-3 py-3">Product</th>
                <th className="px-3 py-3 text-right">Qty</th>
                <th className="px-3 py-3 text-right">Total (৳)</th>
                <th className="px-3 py-3">Method</th>
                <th className="px-5 py-3">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {items.map((r) => (
                <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                  <td className="px-5 py-3 text-slate-500 text-xs whitespace-nowrap">{r.date}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${
                        r.return_type === 'sale_return' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {r.return_type === 'sale_return' ? 'Sales Return' : 'Purchase Return'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{r.party_name || '—'}</td>
                  <td className="px-3 py-3 font-semibold text-slate-800">{r.product_name}</td>
                  <td className="px-3 py-3 text-right">
                    {r.display_qty !== undefined
                      ? `${r.display_qty} ${r.display_unit || ''}`
                      : formatStockQty(r.qty, r.base_unit, gojPerCoil)}
                  </td>
                  <td className="px-3 py-3 text-right font-bold text-slate-900">৳ {Number(r.total_amount).toFixed(2)}</td>
                  <td className="px-3 py-3 text-xs text-slate-500">{r.refund_method === 'cash_refund' ? 'Cash Refund' : 'Due Adjust'}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{r.note || '—'}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-400">
                    No returns recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
