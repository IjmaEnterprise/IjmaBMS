import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, History, Edit2, Link2, Zap, CheckCircle2 } from 'lucide-react';
import { api } from '../api';

interface Party {
  id: number;
  name: string;
  shop: string;
  phone: string;
  address: string;
  route?: string;
  point?: string;
  current_due: number;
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
  payment_status?: 'paid' | 'partial' | 'unpaid';
}

const statusBadgeCls = (status?: string) =>
  status === 'paid'
    ? 'bg-emerald-100 text-emerald-800'
    : status === 'partial'
    ? 'bg-amber-100 text-amber-800'
    : 'bg-rose-100 text-rose-800';

export default function CustomersPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');
  const [items, setItems] = useState<Party[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [ledgerParty, setLedgerParty] = useState<Party | null>(null);
  const [payments, setPayments] = useState<PartyPaymentRow[]>([]);
  const [memos, setMemos] = useState<PartyMemoRow[]>([]);
  const [allocMode, setAllocMode] = useState<'against' | 'fifo' | 'onacct'>('against');
  const [draftAllocs, setDraftAllocs] = useState<Record<number, string>>({});
  const [payNotice, setPayNotice] = useState('');
  const [assigningPay, setAssigningPay] = useState<PartyPaymentRow | null>(null);
  const [assignDraft, setAssignDraft] = useState<Record<number, string>>({});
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

  const load = () => {
    api<{ items: Party[] }>(`/api/parties/${tab}`).then((r) => setItems(r.items));
  };

  const refreshLedger = async (partyId: number) => {
    const pType = tab === 'suppliers' ? 'supplier' : 'customer';
    const [payRes, listRes] = await Promise.all([
      api<{ items: PartyPaymentRow[]; memos: PartyMemoRow[] }>(`/api/parties/${pType}/${partyId}/payments`),
      api<{ items: Party[] }>(`/api/parties/${tab}`),
    ]);
    setPayments(payRes.items || []);
    setMemos(payRes.memos || []);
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

  useEffect(() => {
    load();
  }, [tab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/parties/${tab}`, {
      method: 'POST',
      body: JSON.stringify({ ...form, opening_due: Number(form.opening_due) }),
    });
    setForm({ name: '', shop: '', phone: '', address: '', route: '', point: '', opening_due: '0' });
    setShowAdd(false);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{t('customers')}</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('customers')}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              tab === 'customers' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            Customers (Retailers)
          </button>
          <button
            onClick={() => setTab('suppliers')}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              tab === 'suppliers' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            Suppliers
          </button>
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm"
          >
            <Plus className="w-4 h-4" /> Add {tab === 'customers' ? 'Customer' : 'Supplier'}
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input
            type="text"
            required
            placeholder="Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="text"
            placeholder="Shop / Company"
            value={form.shop}
            onChange={(e) => setForm({ ...form, shop: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="text"
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="text"
            placeholder="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          {tab === 'customers' && (
            <>
              <input
                type="text"
                placeholder="Route (e.g. Nalitabari)"
                value={form.route}
                onChange={(e) => setForm({ ...form, route: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Point (e.g. Sherpur-L)"
                value={form.point}
                onChange={(e) => setForm({ ...form, point: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </>
          )}
          <input
            type="number"
            step="0.01"
            placeholder="Opening Due (৳)"
            value={form.opening_due}
            onChange={(e) => setForm({ ...form, opening_due: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">
              Save
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3">Name / Shop</th>
              <th className="px-4 py-3">Phone</th>
              {tab === 'customers' && <th className="px-4 py-3">Route / Point</th>}
              <th className="px-4 py-3 text-right">Due / Advance</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{p.name}</div>
                  {p.shop && <div className="text-xs text-slate-500">{p.shop}</div>}
                </td>
                <td className="px-4 py-3 text-slate-600">{p.phone || '—'}</td>
                {tab === 'customers' && (
                  <td className="px-4 py-3 text-slate-600">
                    {[p.route, p.point].filter(Boolean).join(' · ') || '—'}
                  </td>
                )}
                <td className="px-4 py-3 text-right font-semibold">
                  {p.current_due < 0 ? (
                    <span className="text-emerald-600">Advance ৳ {Math.abs(p.current_due).toFixed(2)}</span>
                  ) : (
                    <span className="text-rose-600">৳ {Number(p.current_due).toFixed(2)}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setEditingParty({ ...p })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-blue-600 hover:bg-blue-50"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setLedgerParty(p);
                      setDraftAllocs({});
                      setAllocMode('against');
                      setPayNotice('');
                      setAssigningPay(null);
                      const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                      const [payRes, accRes] = await Promise.all([
                        api<{ items: PartyPaymentRow[]; memos: PartyMemoRow[] }>(`/api/parties/${pType}/${p.id}/payments`),
                        api<{ accounts: { id: number; name: string }[] }>('/api/settings/accounts'),
                      ]);
                      setPayments(payRes.items || []);
                      setMemos(payRes.memos || []);
                      setAccounts(accRes.accounts || []);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <History className="w-3.5 h-3.5" /> Payments / Advance
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                  No records yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editingParty && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingParty.name.trim()) return;
              await api(`/api/parties/${tab}/${editingParty.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  name: editingParty.name.trim(),
                  shop: editingParty.shop || '',
                  phone: editingParty.phone || '',
                  address: editingParty.address || '',
                  route: editingParty.route || '',
                  point: editingParty.point || '',
                }),
              });
              setEditingParty(null);
              load();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-semibold text-slate-800">Edit {tab === 'suppliers' ? 'Supplier / SR' : 'Customer'}</h3>
              <button type="button" onClick={() => setEditingParty(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name *</label>
              <input type="text" required value={editingParty.name} onChange={(e) => setEditingParty({ ...editingParty, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Shop / Company</label>
              <input type="text" value={editingParty.shop || ''} onChange={(e) => setEditingParty({ ...editingParty, shop: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input type="text" value={editingParty.phone || ''} onChange={(e) => setEditingParty({ ...editingParty, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
              <input type="text" value={editingParty.address || ''} onChange={(e) => setEditingParty({ ...editingParty, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingParty(null)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {ledgerParty && (() => {
        const openMemos = memos
          .filter((m) => Number(m.bill_due ?? m.due_amount ?? 0) > 0.005)
          .sort((a, b) => {
            const dc = String(a.date || '').localeCompare(String(b.date || ''));
            return dc !== 0 ? dc : a.id - b.id;
          });
        const payAmtNum = Math.max(0, Number(payForm.amount || 0));
        const draftAllocList =
          allocMode === 'onacct'
            ? []
            : Object.entries(draftAllocs)
                .map(([mid, val]) => ({ memo_id: Number(mid), amount: Math.round(Number(val || 0) * 100) / 100 }))
                .filter((x) => x.memo_id > 0 && x.amount > 0);
        const draftAllocSum = Math.round(draftAllocList.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        const draftUnalloc = Math.round((payAmtNum - draftAllocSum) * 100) / 100;

        return (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-base">
                  {ledgerParty.name} — Payment &amp; Bill-by-Bill Allocation
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {ledgerParty.current_due < 0 ? (
                    <span className="text-emerald-600 font-semibold">
                      Advance Balance: ৳ {Math.abs(ledgerParty.current_due).toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-rose-600 font-semibold">
                      Current Total Due: ৳ {Number(ledgerParty.current_due).toFixed(2)}
                    </span>
                  )}
                  <span className="text-slate-400 ml-2">· {openMemos.length} open memo{openMemos.length !== 1 ? 's' : ''}</span>
                </div>
              </div>
              <button type="button" onClick={() => { setLedgerParty(null); setAssigningPay(null); }} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
            </div>

            {payNotice && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{payNotice}</span>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!payForm.amount || Number(payForm.amount) <= 0) return;
                if (allocMode !== 'onacct' && draftAllocSum > payAmtNum + 0.01) {
                  alert(`Allocated total (৳${draftAllocSum.toFixed(2)}) exceeds payment amount (৳${payAmtNum.toFixed(2)}).`);
                  return;
                }
                const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                try {
                  const payload: Record<string, unknown> = {
                    payment_type: allocMode === 'onacct' ? payForm.payment_type : 'due_payment',
                    amount: Number(payForm.amount),
                    account_id: Number(payForm.account_id),
                    paid_at: payForm.paid_at.replace('T', ' '),
                    note: payForm.note,
                  };
                  if (allocMode === 'fifo') {
                    payload.auto_fifo = true;
                  } else if (allocMode === 'against' && draftAllocList.length > 0) {
                    payload.allocations = draftAllocList;
                  }
                  const saved = await api<{
                    id: number;
                    allocations?: { memo_no: string; amount: number }[];
                    allocated_total?: number;
                    unallocated_amount?: number;
                  }>(`/api/parties/${pType}/${ledgerParty.id}/payments`, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                  });
                  await refreshLedger(ledgerParty.id);
                  const linkedStr = saved.allocations?.length
                    ? `Applied to: ${saved.allocations.map((a) => `${a.memo_no} (৳${a.amount.toFixed(2)})`).join(', ')}.`
                    : 'Recorded On Account (unlinked).';
                  setPayNotice(`Saved payment ৳${Number(payForm.amount).toFixed(2)}! ${linkedStr}`);
                  setPayForm({ ...payForm, amount: '', note: '' });
                  setDraftAllocs({});
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Payment failed');
                }
              }}
              className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3"
            >
              {/* 3 ERP Allocation Mode Pills */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAllocMode('against')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    allocMode === 'against'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Against Specific Memo(s)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocMode('fifo');
                    setDraftAllocs(computeFifoDraft(payAmtNum, memos));
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    allocMode === 'fifo'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" /> Auto-Fill Oldest First (FIFO)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocMode('onacct');
                    setDraftAllocs({});
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    allocMode === 'onacct'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  On Account / Advance
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
                  <select
                    value={payForm.payment_type}
                    onChange={(e) => setPayForm({ ...payForm, payment_type: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="due_payment">Due Payment</option>
                    <option value="advance">Advance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={payForm.amount}
                    onChange={(e) => {
                      const v = e.target.value;
                      setPayForm({ ...payForm, amount: v });
                      if (allocMode === 'fifo') {
                        setDraftAllocs(computeFifoDraft(Number(v || 0), memos));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
                  <select
                    value={payForm.account_id}
                    onChange={(e) => setPayForm({ ...payForm, account_id: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    value={payForm.paid_at}
                    onChange={(e) => setPayForm({ ...payForm, paid_at: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                  >
                    Save Payment
                  </button>
                </div>
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    placeholder="Note (optional, e.g. Paid via SR / bKash ref)..."
                    value={payForm.note}
                    onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              {/* Bill-by-Bill Open Memos Allocation Picker */}
              {allocMode !== 'onacct' && openMemos.length > 0 && (
                <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                  <div className="bg-slate-100/80 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Apply Payment to Open Memos ({openMemos.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAllocMode('against');
                        setDraftAllocs(computeFifoDraft(payAmtNum, memos));
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold text-slate-700"
                    >
                      <Zap className="w-3 h-3 text-amber-500" /> Auto-Fill Oldest First
                    </button>
                  </div>
                  <div className="overflow-x-auto max-h-48 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                        <tr>
                          <th className="px-2.5 py-1.5">Date</th>
                          <th className="px-2.5 py-1.5">Memo #</th>
                          <th className="px-2.5 py-1.5 text-right">Bill (৳)</th>
                          <th className="px-2.5 py-1.5 text-right">Already Paid</th>
                          <th className="px-2.5 py-1.5 text-right">Bill Due</th>
                          <th className="px-2.5 py-1.5 text-right">Apply Now (৳)</th>
                          <th className="px-2.5 py-1.5 text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {openMemos.map((m) => {
                          const rem = Number(m.bill_due ?? m.due_amount ?? 0);
                          const totPaid = Number(m.total_paid ?? m.paid_amount ?? 0);
                          return (
                            <tr key={m.id} className="hover:bg-slate-50/70">
                              <td className="px-2.5 py-1.5 text-slate-600">{m.date}</td>
                              <td className="px-2.5 py-1.5 font-semibold text-slate-900">{m.memo_no}</td>
                              <td className="px-2.5 py-1.5 text-right">৳ {Number(m.total_amount).toFixed(2)}</td>
                              <td className="px-2.5 py-1.5 text-right text-emerald-700">৳ {totPaid.toFixed(2)}</td>
                              <td className="px-2.5 py-1.5 text-right font-bold text-rose-600">৳ {rem.toFixed(2)}</td>
                              <td className="px-2.5 py-1.5 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={rem}
                                  placeholder="0.00"
                                  value={draftAllocs[m.id] ?? ''}
                                  onChange={(e) => {
                                    setAllocMode('against');
                                    const raw = e.target.value;
                                    const next = { ...draftAllocs, [m.id]: raw };
                                    setDraftAllocs(next);
                                    const newSum = Object.values(next).reduce((s, v) => s + Math.max(0, Number(v || 0)), 0);
                                    if (newSum > Number(payForm.amount || 0)) {
                                      setPayForm((pf) => ({ ...pf, amount: newSum.toFixed(2) }));
                                    }
                                  }}
                                  className="w-24 px-2 py-1 text-right rounded border border-slate-300 bg-white font-semibold focus:border-emerald-500 focus:outline-none"
                                />
                              </td>
                              <td className="px-2.5 py-1.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAllocMode('against');
                                    const next = { [m.id]: rem.toFixed(2) };
                                    setDraftAllocs(next);
                                    setPayForm((pf) => ({ ...pf, amount: rem.toFixed(2) }));
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-semibold"
                                >
                                  Pay Full
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="bg-slate-50 px-3 py-2 border-t border-slate-200 flex flex-wrap justify-between gap-2 text-xs tabular-nums">
                    <span>
                      Allocated to Memos: <b className="text-emerald-700">৳ {draftAllocSum.toFixed(2)}</b> of{' '}
                      <b>৳ {payAmtNum.toFixed(2)}</b>
                    </span>
                    <span className={draftUnalloc < -0.01 ? 'text-rose-600 font-bold' : 'text-amber-700 font-medium'}>
                      {draftUnalloc < -0.01
                        ? `Over-allocated by ৳ ${Math.abs(draftUnalloc).toFixed(2)}!`
                        : `Unallocated (On Account): ৳ ${Math.max(0, draftUnalloc).toFixed(2)}`}
                    </span>
                  </div>
                </div>
              )}
            </form>

            {/* Retroactive Assign Existing Payment Sub-Panel */}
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
                <div className="bg-blue-50/80 border-2 border-blue-300 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-blue-950 uppercase">
                        Link Existing Payment #{assigningPay.id} (৳ {assignAmt.toFixed(2)} on {assigningPay.paid_at}) to Memo(s)
                      </div>
                      <div className="text-[11px] text-blue-800">
                        Retroactively updates Memo Paid &amp; Status — zero impact on Cash Book or Total Due.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAssignDraft(computeFifoDraft(assignAmt, memos, assigningPay.allocations))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-xs font-semibold text-blue-900 hover:bg-blue-100"
                      >
                        <Zap className="w-3 h-3 text-amber-500" /> Auto-Fill Oldest First
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssigningPay(null)}
                        className="text-blue-700 hover:text-blue-950 text-xs font-semibold px-2 py-1"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-blue-200 overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-2.5 py-1.5">Date</th>
                          <th className="px-2.5 py-1.5">Memo #</th>
                          <th className="px-2.5 py-1.5 text-right">Bill</th>
                          <th className="px-2.5 py-1.5 text-right">Available Due</th>
                          <th className="px-2.5 py-1.5 text-right">Link Amount (৳)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {candidateMemos.map((m) => {
                          const avail = Math.round(((m.bill_due ?? m.due_amount ?? 0) + (ownByMemo.get(m.id) || 0)) * 100) / 100;
                          return (
                            <tr key={m.id}>
                              <td className="px-2.5 py-1.5 text-slate-600">{m.date}</td>
                              <td className="px-2.5 py-1.5 font-semibold">{m.memo_no}</td>
                              <td className="px-2.5 py-1.5 text-right">৳ {Number(m.total_amount).toFixed(2)}</td>
                              <td className="px-2.5 py-1.5 text-right font-semibold text-rose-600">৳ {avail.toFixed(2)}</td>
                              <td className="px-2.5 py-1.5 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={avail}
                                  placeholder="0.00"
                                  value={assignDraft[m.id] ?? ''}
                                  onChange={(e) => setAssignDraft({ ...assignDraft, [m.id]: e.target.value })}
                                  className="w-24 px-2 py-1 text-right rounded border border-slate-300 font-semibold"
                                />
                              </td>
                            </tr>
                          );
                        })}
                        {candidateMemos.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-3 text-center text-slate-400">
                              All memos are already fully settled.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Linked: <b className={assignSum > assignAmt + 0.01 ? 'text-rose-700' : 'text-emerald-700'}>৳ {assignSum.toFixed(2)}</b> / ৳ {assignAmt.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      disabled={assignSum > assignAmt + 0.01}
                      onClick={async () => {
                        const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                        try {
                          await api(`/api/parties/${pType}/${ledgerParty.id}/payments/${assigningPay.id}/allocate`, {
                            method: 'POST',
                            body: JSON.stringify({ allocations: assignList }),
                          });
                          await refreshLedger(ledgerParty.id);
                          setPayNotice(`Updated memo links for Payment #${assigningPay.id} (৳${assignSum.toFixed(2)} linked).`);
                          setAssigningPay(null);
                        } catch (err) {
                          alert(err instanceof Error ? err.message : 'Failed to link payment');
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold disabled:opacity-40"
                    >
                      Save Memo Link
                    </button>
                  </div>
                </div>
              );
            })()}

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-xs font-semibold text-slate-700 uppercase">
                All Memos ({memos.length}) — Bill-by-Bill Status
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50/50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Memo #</th>
                    <th className="px-3 py-2 text-right">Bill Total (৳)</th>
                    <th className="px-3 py-2 text-right">Total Paid (৳)</th>
                    <th className="px-3 py-2 text-right">Bill Due (৳)</th>
                    <th className="px-3 py-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {memos.map((m) => {
                    const day1 = Number(m.paid_at_memo ?? m.paid_amount ?? 0);
                    const later = Number(m.later_paid ?? 0);
                    const totPaid = Number(m.total_paid ?? day1 + later);
                    const billDue = Number(m.bill_due ?? m.due_amount ?? 0);
                    const st = m.payment_status || (billDue <= 0.005 ? 'paid' : totPaid > 0 ? 'partial' : 'unpaid');
                    return (
                      <tr key={m.id}>
                        <td className="px-3 py-2 text-xs text-slate-600">{m.date}</td>
                        <td className="px-3 py-2 text-xs font-medium text-slate-800">{m.memo_no}</td>
                        <td className="px-3 py-2 text-right text-xs font-medium">৳ {Number(m.total_amount).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-xs text-emerald-700">
                          <div className="font-semibold">৳ {totPaid.toFixed(2)}</div>
                          {later > 0 && (
                            <div className="text-[10px] text-blue-600">
                              Day1 ৳{day1.toFixed(0)} + Khata ৳{later.toFixed(2)}
                            </div>
                          )}
                        </td>
                        <td className={`px-3 py-2 text-right text-xs font-semibold ${billDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          ৳ {billDue.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusBadgeCls(st)}`}>
                            {st}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {memos.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-slate-400 text-xs">
                        No memos yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-xs font-semibold text-slate-700 uppercase">
                Payment &amp; Advance History ({payments.length})
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Date &amp; Time</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Linked Memo(s)</th>
                    <th className="px-3 py-2.5">Account</th>
                    <th className="px-3 py-2.5 text-right">Amount (৳)</th>
                    <th className="px-3 py-2.5">Note</th>
                    <th className="px-3 py-2.5 text-right">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((pay) => {
                    const isStandalone = pay.payment_type !== 'cash_paid' && pay.memo_type !== 'return';
                    const allocs = pay.allocations || [];
                    const hasUnalloc = (pay.unallocated_amount ?? 0) > 0.005;
                    return (
                      <tr key={pay.id}>
                        <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">{pay.paid_at}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${
                            pay.payment_type === 'advance'
                              ? 'bg-emerald-100 text-emerald-700'
                              : pay.payment_type === 'cash_paid'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}>
                            {pay.payment_type === 'advance' ? 'Advance' : pay.payment_type === 'cash_paid' ? 'At Memo' : 'Due Payment'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {allocs.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {allocs.map((a) => (
                                <span key={a.id} className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[10.5px] font-semibold">
                                  {a.memo_no}: ৳{Number(a.amount).toFixed(2)}
                                </span>
                              ))}
                              {hasUnalloc && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px]">
                                  +৳{Number(pay.unallocated_amount).toFixed(2)} On Acct
                                </span>
                              )}
                            </div>
                          ) : pay.memo_no ? (
                            <span className="text-slate-700 font-medium">{pay.memo_no}</span>
                          ) : (
                            <span className="text-slate-400">On Account</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">{pay.account_name || 'Cash'}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          ৳ {Number(pay.amount).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500">{pay.note || '—'}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {isStandalone ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAssigningPay(pay);
                                const init: Record<number, string> = {};
                                for (const a of allocs) init[a.memo_id] = Number(a.amount).toFixed(2);
                                setAssignDraft(init);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold ${
                                allocs.length === 0
                                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Link2 className="w-3 h-3" /> {allocs.length === 0 ? 'Assign Memo' : 'Edit Link'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {payments.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-400 text-xs">
                        No payment or advance records yet.
                      </td>
                    </tr>
                  )}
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
