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
  const [ledgerTab, setLedgerTab] = useState<'memos' | 'history'>('memos');
  const [payments, setPayments] = useState<PartyPaymentRow[]>([]);
  const [memos, setMemos] = useState<PartyMemoRow[]>([]);
  const [allocMode, setAllocMode] = useState<'fifo' | 'against' | 'onacct'>('fifo');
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
                      setLedgerTab('memos');
                      setDraftAllocs({});
                      setAllocMode('fifo');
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
          (p) => p.payment_type !== 'cash_paid' && p.memo_type !== 'return' && (p.allocations?.length ?? 0) === 0
        ).length;

        return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Clean Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold text-slate-900 text-base">{ledgerParty.name}</h3>
                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                  {ledgerParty.current_due < 0 ? (
                    <span className="text-emerald-600 font-semibold">
                      Advance ৳ {Math.abs(ledgerParty.current_due).toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-rose-600 font-semibold">
                      Total Due ৳ {Number(ledgerParty.current_due).toFixed(2)}
                    </span>
                  )}
                  <span className="text-slate-300">·</span>
                  <span>{openMemos.length} unpaid memo{openMemos.length !== 1 ? 's' : ''}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setLedgerParty(null); setAssigningPay(null); }}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {payNotice && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {payNotice}
                  </span>
                  <button type="button" onClick={() => setPayNotice('')} className="text-emerald-600 hover:text-emerald-900">✕</button>
                </div>
              )}

              {/* Simple, Focused Payment Form */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!payForm.amount || Number(payForm.amount) <= 0) return;
                  if (allocMode === 'against' && draftAllocSum > payAmtNum + 0.01) {
                    alert(`Allocated total (৳${draftAllocSum.toFixed(2)}) exceeds payment amount (৳${payAmtNum.toFixed(2)}).`);
                    return;
                  }
                  const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                  try {
                    const payload: Record<string, unknown> = {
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
                      allocations?: { memo_no: string; amount: number }[];
                    }>(`/api/parties/${pType}/${ledgerParty.id}/payments`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await refreshLedger(ledgerParty.id);
                    const linkedStr = saved.allocations?.length
                      ? `Linked to ${saved.allocations.map((a) => `${a.memo_no} (৳${a.amount.toFixed(0)})`).join(', ')}.`
                      : 'Saved as Advance / On Account.';
                    setPayNotice(`Payment ৳${Number(payForm.amount).toFixed(2)} saved. ${linkedStr}`);
                    setPayForm({ ...payForm, amount: '', note: '' });
                    setDraftAllocs({});
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Payment failed');
                  }
                }}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Amount (৳) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={payForm.amount}
                      onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Account</label>
                    <select
                      value={payForm.account_id}
                      onChange={(e) => setPayForm({ ...payForm, account_id: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      value={payForm.paid_at}
                      onChange={(e) => setPayForm({ ...payForm, paid_at: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
                    >
                      Save
                    </button>
                  </div>
                </div>

                {/* Clean 1-line Apply Mode + Note */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setAllocMode('fifo')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition ${
                        allocMode === 'fifo' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Zap className="w-3 h-3" /> Auto (Oldest)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocMode('against')}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        allocMode === 'against' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pick Memo
                    </button>
                    <button
                      type="button"
                      onClick={() => { setAllocMode('onacct'); setDraftAllocs({}); }}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        allocMode === 'onacct' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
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
                    className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>

                {/* Compact 1-line Auto-FIFO Preview (zero clutter!) */}
                {allocMode === 'fifo' && payAmtNum > 0 && (
                  <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {draftAllocList.length > 0 ? (
                        <>
                          Auto-applies to:{' '}
                          {draftAllocList.map((a, idx) => (
                            <span key={a.memo_id} className="font-semibold text-slate-900">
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
                      <span className="text-amber-700 font-medium">+৳{draftUnalloc.toFixed(2)} Advance</span>
                    )}
                  </div>
                )}

                {/* Compact Memo Picker (ONLY shown when user chooses "Pick Memo") */}
                {allocMode === 'against' && (
                  <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                    {openMemos.length > 0 ? (
                      <>
                        <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                          {openMemos.map((m) => {
                            const rem = Number(m.bill_due ?? m.due_amount ?? 0);
                            return (
                              <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900">{m.memo_no}</span>
                                  <span className="text-slate-400 ml-2">{m.date}</span>
                                  <span className="text-rose-600 font-medium ml-2">Due ৳{rem.toFixed(2)}</span>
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
                                    className="w-24 px-2 py-1 text-right rounded-md border border-slate-300 text-xs font-semibold tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDraftAllocs({ [m.id]: rem.toFixed(2) });
                                      setPayForm((pf) => ({ ...pf, amount: rem.toFixed(2) }));
                                    }}
                                    className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium"
                                  >
                                    Full
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="bg-slate-50 px-3 py-1.5 border-t border-slate-200 flex justify-between text-[11px] text-slate-500 tabular-nums">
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

              {/* Retroactive Link Drawer (only visible when user clicks Assign Memo) */}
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
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-800">
                        Link Payment ৳{assignAmt.toFixed(2)} <span className="text-slate-500 font-normal">({assigningPay.paid_at})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAssignDraft(computeFifoDraft(assignAmt, memos, assigningPay.allocations))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Zap className="w-3 h-3 text-amber-500" /> Auto Oldest
                        </button>
                        <button type="button" onClick={() => setAssigningPay(null)} className="text-xs text-slate-500 hover:text-slate-800">
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto">
                      {candidateMemos.map((m) => {
                        const avail = Math.round(((m.bill_due ?? m.due_amount ?? 0) + (ownByMemo.get(m.id) || 0)) * 100) / 100;
                        return (
                          <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-semibold text-slate-900">{m.memo_no}</span>
                              <span className="text-slate-400 ml-2">{m.date}</span>
                              <span className="text-rose-600 ml-2">Due ৳{avail.toFixed(2)}</span>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={avail}
                              placeholder="0"
                              value={assignDraft[m.id] ?? ''}
                              onChange={(e) => setAssignDraft({ ...assignDraft, [m.id]: e.target.value })}
                              className="w-24 px-2 py-1 text-right rounded-md border border-slate-300 font-semibold tabular-nums"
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
                        disabled={assignSum > assignAmt + 0.01}
                        onClick={async () => {
                          const pType = tab === 'suppliers' ? 'supplier' : 'customer';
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
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-40"
                      >
                        Save Link
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Clean Segmented Tabs: Memos vs Payment History */}
              <div>
                <div className="flex items-center gap-1 border-b border-slate-200 mb-3">
                  <button
                    type="button"
                    onClick={() => setLedgerTab('memos')}
                    className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition ${
                      ledgerTab === 'memos'
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Memos ({memos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerTab('history')}
                    className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
                      ledgerTab === 'history'
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <span>Payment History ({payments.length})</span>
                    {unlinkedCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        {unlinkedCount} unlinked
                      </span>
                    )}
                  </button>
                </div>

                {ledgerTab === 'memos' ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-medium">Memo</th>
                          <th className="px-3 py-2 font-medium text-right">Bill</th>
                          <th className="px-3 py-2 font-medium text-right">Paid</th>
                          <th className="px-3 py-2 font-medium text-right">Due</th>
                          <th className="px-3 py-2 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {memos.map((m) => {
                          const later = Number(m.later_paid ?? 0);
                          const totPaid = Number(m.total_paid ?? m.paid_amount ?? 0);
                          const billDue = Number(m.bill_due ?? m.due_amount ?? 0);
                          const st = m.payment_status || (billDue <= 0.005 ? 'paid' : totPaid > 0 ? 'partial' : 'unpaid');
                          return (
                            <tr key={m.id} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-slate-900">{m.memo_no}</div>
                                <div className="text-[11px] text-slate-400">{m.date}</div>
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-700">৳ {Number(m.total_amount).toFixed(2)}</td>
                              <td className="px-3 py-2.5 text-right text-emerald-700">
                                <div className="font-medium">৳ {totPaid.toFixed(2)}</div>
                                {later > 0 && (
                                  <div className="text-[10px] text-slate-400">+৳{later.toFixed(0)} later</div>
                                )}
                              </td>
                              <td className={`px-3 py-2.5 text-right font-semibold ${billDue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                                ৳ {billDue.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${statusBadgeCls(st)}`}>
                                  {st}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        {memos.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-400">No memos yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-medium">Date</th>
                          <th className="px-3 py-2 font-medium">Memo Link</th>
                          <th className="px-3 py-2 font-medium">Account</th>
                          <th className="px-3 py-2 font-medium text-right">Amount</th>
                          <th className="px-3 py-2 font-medium text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {payments.map((pay) => {
                          const isStandalone = pay.payment_type !== 'cash_paid' && pay.memo_type !== 'return';
                          const allocs = pay.allocations || [];
                          return (
                            <tr key={pay.id} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2.5">
                                <div className="text-slate-700">{pay.paid_at}</div>
                                {pay.note && <div className="text-[11px] text-slate-400 truncate max-w-[180px]">{pay.note}</div>}
                              </td>
                              <td className="px-3 py-2.5">
                                {allocs.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {allocs.map((a) => (
                                      <span key={a.id} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                                        {a.memo_no} · ৳{Number(a.amount).toFixed(0)}
                                      </span>
                                    ))}
                                  </div>
                                ) : pay.memo_no ? (
                                  <span className="text-slate-600">{pay.memo_no} <span className="text-slate-400">(At memo)</span></span>
                                ) : (
                                  <span className="text-amber-600">Unlinked</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600">{pay.account_name || 'Cash'}</td>
                              <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                                ৳ {Number(pay.amount).toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                {isStandalone && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAssigningPay(pay);
                                      const init: Record<number, string> = {};
                                      for (const a of allocs) init[a.memo_id] = Number(a.amount).toFixed(2);
                                      setAssignDraft(init);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium ${
                                      allocs.length === 0
                                        ? 'bg-slate-900 text-white hover:bg-slate-800'
                                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                                    }`}
                                  >
                                    <Link2 className="w-3 h-3" /> {allocs.length === 0 ? 'Assign' : 'Edit'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {payments.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-400">No payments yet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
