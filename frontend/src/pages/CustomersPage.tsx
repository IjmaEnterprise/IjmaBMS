import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, History, Edit2 } from 'lucide-react';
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

export default function CustomersPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');
  const [items, setItems] = useState<Party[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [accounts, setAccounts] = useState<{ id: number; name: string }[]>([]);
  const [ledgerParty, setLedgerParty] = useState<Party | null>(null);
  const [payments, setPayments] = useState<
    { id: number; paid_at: string; payment_type: string; memo_no: string | null; account_name: string | null; amount: number; note: string }[]
  >([]);
  const [memos, setMemos] = useState<
    { id: number; memo_no: string; date: string; total_amount: number; paid_amount: number; due_amount: number }[]
  >([]);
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
                      const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                      const [payRes, accRes] = await Promise.all([
                        api<{ items: typeof payments; memos: typeof memos }>(`/api/parties/${pType}/${p.id}/payments`),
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

      {ledgerParty && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-base">
                  {ledgerParty.name} — Payment &amp; Advance History
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {ledgerParty.current_due < 0 ? (
                    <span className="text-emerald-600 font-semibold">
                      Advance Balance: ৳ {Math.abs(ledgerParty.current_due).toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-rose-600 font-semibold">
                      Current Due: ৳ {Number(ledgerParty.current_due).toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setLedgerParty(null)} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!payForm.amount || Number(payForm.amount) <= 0) return;
                const pType = tab === 'suppliers' ? 'supplier' : 'customer';
                try {
                  await api(`/api/parties/${pType}/${ledgerParty.id}/payments`, {
                    method: 'POST',
                    body: JSON.stringify({
                      payment_type: payForm.payment_type,
                      amount: Number(payForm.amount),
                      account_id: Number(payForm.account_id),
                      paid_at: payForm.paid_at.replace('T', ' '),
                      note: payForm.note,
                    }),
                  });
                  const [payRes, listRes] = await Promise.all([
                    api<{ items: typeof payments; memos: typeof memos }>(`/api/parties/${pType}/${ledgerParty.id}/payments`),
                    api<{ items: Party[] }>(`/api/parties/${tab}`),
                  ]);
                  setPayments(payRes.items);
                  setMemos(payRes.memos || []);
                  setItems(listRes.items);
                  const updated = listRes.items.find((x) => x.id === ledgerParty.id);
                  if (updated) setLedgerParty(updated);
                  setPayForm({ ...payForm, amount: '', note: '' });
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Payment failed');
                }
              }}
              className="bg-slate-50 rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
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
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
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
                <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
                  Save
                </button>
              </div>
              <div className="sm:col-span-5">
                <input
                  type="text"
                  placeholder="Note (optional)..."
                  value={payForm.note}
                  onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>
            </form>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-xs font-semibold text-slate-700 uppercase">
                Memos ({memos.length})
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50/50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Memo #</th>
                    <th className="px-3 py-2 text-right">Total (৳)</th>
                    <th className="px-3 py-2 text-right">Paid (৳)</th>
                    <th className="px-3 py-2 text-right">Due (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {memos.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 text-xs text-slate-600">{m.date}</td>
                      <td className="px-3 py-2 text-xs font-medium text-slate-800">{m.memo_no}</td>
                      <td className="px-3 py-2 text-right text-xs">৳ {Number(m.total_amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-xs text-emerald-600">৳ {Number(m.paid_amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-xs font-semibold text-rose-600">৳ {Number(m.due_amount).toFixed(2)}</td>
                    </tr>
                  ))}
                  {memos.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-slate-400 text-xs">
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
                    <th className="px-3 py-2.5">Memo #</th>
                    <th className="px-3 py-2.5">Account</th>
                    <th className="px-3 py-2.5 text-right">Amount (৳)</th>
                    <th className="px-3 py-2.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="px-3 py-2 text-xs text-slate-600">{pay.paid_at}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          pay.payment_type === 'advance'
                            ? 'bg-emerald-100 text-emerald-700'
                            : pay.payment_type === 'cash_paid'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}>
                          {pay.payment_type === 'advance' ? 'Advance' : pay.payment_type === 'cash_paid' ? 'Cash Paid' : 'Due Payment'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">{pay.memo_no || '—'}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{pay.account_name || 'Cash'}</td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-800">৳ {Number(pay.amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{pay.note || '—'}</td>
                    </tr>
                  ))}
                  {payments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-400 text-xs">
                        No payment or advance records yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
