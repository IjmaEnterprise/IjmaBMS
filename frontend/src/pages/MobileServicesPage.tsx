import { useEffect, useState } from 'react';
import { RefreshCw, ArrowRightLeft, RotateCcw, CheckCircle2, Wallet, Smartphone, Eye, CreditCard, Edit2, Trash2, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import NumInput from '../components/NumInput';

interface Account {
  id: number;
  name: string;
  type: string;
  opening_balance: number;
  cost_ratio?: number;
}

interface MobileTx {
  id: number;
  date: string;
  tx_type: string;
  sub_type: string;
  account_id: number;
  account_name: string;
  source_account_id: number;
  amount: number;
  fee_amount: number;
  cash_amount: number;
  cost_ratio_snapshot: number;
  profit_amount: number;
  paid_amount: number;
  due_amount: number;
  status: string;
  customer_phone: string;
  customer_name: string;
  reference_no: string;
  note: string;
}

interface Summary {
  date: string;
  recharge: number;
  bill_pay: number;
  cash_in: number;
  cash_out: number;
  commission_fees: number;
  profit: number;
  load_charges: number;
  total_due: number;
}

interface RechargeCard {
  id: number;
  operator: string;
  card_type: string;
  name: string;
  face_value: number;
  stock_qty: number;
  avg_cost: number;
  buy_tx_count?: number;
  total_bought_qty?: number;
  total_bought_cost?: number;
  sold_qty?: number;
  first_buy_date?: string | null;
  first_buy_account_id?: number | null;
  missing_buy_record?: boolean;
}

interface CardTx {
  id: number;
  card_id: number;
  date: string;
  tx_type: 'buy' | 'sell';
  qty: number;
  unit_price: number;
  total_amount: number;
  profit_amount: number;
  account_id?: number;
  account_name?: string;
  paid_amount: number;
  due_amount: number;
  customer_name: string;
  note: string;
  operator: string;
  card_type: string;
  card_name: string;
  face_value: number;
}

export default function MobileServicesPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [txs, setTxs] = useState<MobileTx[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tab, setTab] = useState<'tx' | 'load' | 'transfer' | 'reconcile' | 'cards'>('tx');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [viewTx, setViewTx] = useState<MobileTx | null>(null);
  const [editTx, setEditTx] = useState<MobileTx | null>(null);

  // Filters
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [fAcc, setFAcc] = useState('');
  const [fType, setFType] = useState('');

  // Customer TX state
  const [subType, setSubType] = useState<'recharge' | 'bill_pay' | 'cash_in' | 'cash_out'>('recharge');
  const [walletId, setWalletId] = useState('');
  const [cashAccId, setCashAccId] = useState('1');
  const [amount, setAmount] = useState(0);
  const [fee, setFee] = useState(0);
  const [simComm, setSimComm] = useState(0);
  const [paidAmt, setPaidAmt] = useState<string>('');
  const [txDate, setTxDate] = useState(today);
  const [custPhone, setCustPhone] = useState('');
  const [custName, setCustName] = useState('');
  const [refNo, setRefNo] = useState('');
  const [txNote, setTxNote] = useState('');

  // Load state
  const [loadType, setLoadType] = useState<'sim_load' | 'mfs_load'>('sim_load');
  const [loadWalletId, setLoadWalletId] = useState('');
  const [loadSourceId, setLoadSourceId] = useState('1');
  const [loadCashPaid, setLoadCashPaid] = useState(0);
  const [loadReceived, setLoadReceived] = useState(0);
  const [loadFee, setLoadFee] = useState(0);
  const [loadDate, setLoadDate] = useState(today);
  const [loadNote, setLoadNote] = useState('');

  // Transfer state
  const [trFrom, setTrFrom] = useState('1');
  const [trTo, setTrTo] = useState('');
  const [trAmt, setTrAmt] = useState(0);
  const [trFee, setTrFee] = useState(0);
  const [trDate, setTrDate] = useState(today);
  const [trNote, setTrNote] = useState('');

  // Reconcile state
  const [recAccId, setRecAccId] = useState('');
  const [recActual, setRecActual] = useState(0);
  const [recReason, setRecReason] = useState('');

  // Cards state
  const [cards, setCards] = useState<RechargeCard[]>([]);
  const [cardTxs, setCardTxs] = useState<CardTx[]>([]);
  const [cardOp, setCardOp] = useState('GP');
  const [cardType, setCardType] = useState('Minute');
  const [cardName, setCardName] = useState('');
  const [cardFace, setCardFace] = useState(29);
  const [cardInitQty, setCardInitQty] = useState(0);
  const [cardInitPaid, setCardInitPaid] = useState(0);
  const [editingCardId, setEditingCardId] = useState<number | null>(null);
  const [cardTxMode, setCardTxMode] = useState<'sell' | 'buy'>('sell');
  const [selCardId, setSelCardId] = useState('');
  const [cardQty, setCardQty] = useState(1);
  const [cardPrice, setCardPrice] = useState(29);
  const [cardTotalPaid, setCardTotalPaid] = useState(0);
  const [cardCust, setCardCust] = useState('');
  const [cardDate, setCardDate] = useState(today);
  const [cardAccId, setCardAccId] = useState('1');
  const [editingCardSoldQty, setEditingCardSoldQty] = useState(0);
  const [editingCardTxId, setEditingCardTxId] = useState<number | null>(null);

  const loadData = async () => {
    const qs = new URLSearchParams();
    if (fFrom) qs.set('from', fFrom);
    if (fTo) qs.set('to', fTo);
    if (fAcc) qs.set('account_id', fAcc);
    if (fType) qs.set('sub_type', fType);

    const res = await api<{ accounts: Account[]; transactions: MobileTx[]; summary: Summary }>(`/api/mobile?${qs.toString()}`);
    setAccounts(res.accounts);
    setTxs(res.transactions);
    setSummary(res.summary);

    const wallets = res.accounts.filter((a) => a.type !== 'cash' && a.type !== 'bank');
    if (!walletId && wallets.length) setWalletId(String(wallets[0].id));
    if (!loadWalletId && wallets.length) setLoadWalletId(String(wallets[0].id));
    if (!trTo && wallets.length) setTrTo(String(wallets[0].id));
    if (!recAccId && res.accounts.length) setRecAccId(String(res.accounts[0].id));

    const cRes = await api<{ cards: RechargeCard[]; transactions: CardTx[] }>('/api/mobile/cards');
    setCards(cRes.cards);
    setCardTxs(cRes.transactions);
    if (!selCardId && cRes.cards.length) {
      setSelCardId(String(cRes.cards[0].id));
      setCardPrice(cRes.cards[0].face_value);
    }
  };

  useEffect(() => {
    loadData();
  }, [fFrom, fTo, fAcc, fType]);

  const flash = (m: string, isErr = false) => {
    if (isErr) setErr(m);
    else setMsg(m);
    setTimeout(() => { setMsg(''); setErr(''); }, 4000);
  };

  const wallets = accounts.filter((a) => a.type !== 'cash' && a.type !== 'bank');
  const cashBank = accounts.filter((a) => a.type === 'cash' || a.type === 'bank');

  const handleTx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/mobile/tx', {
        method: 'POST',
        body: JSON.stringify({
          sub_type: subType,
          account_id: Number(walletId),
          source_account_id: Number(cashAccId),
          amount,
          fee_amount: fee,
          sim_commission: subType === 'recharge' ? simComm : 0,
          paid_amount: paidAmt !== '' ? Number(paidAmt) : undefined,
          date: txDate,
          customer_phone: custPhone,
          customer_name: custName,
          reference_no: refNo,
          note: txNote,
        }),
      });
      setAmount(0); setFee(0); setSimComm(0); setPaidAmt(''); setCustPhone(''); setCustName(''); setRefNo(''); setTxNote('');
      flash('Transaction recorded!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  const handleLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const rec = loadType === 'mfs_load' ? Math.max(0, loadCashPaid - loadFee) : loadReceived;
      await api('/api/mobile/load', {
        method: 'POST',
        body: JSON.stringify({
          load_type: loadType,
          account_id: Number(loadWalletId),
          source_account_id: Number(loadSourceId),
          cash_paid: loadCashPaid,
          received_amount: rec,
          fee_amount: loadType === 'mfs_load' ? loadFee : 0,
          date: loadDate,
          note: loadNote,
        }),
      });
      setLoadCashPaid(0); setLoadReceived(0); setLoadFee(0); setLoadNote('');
      flash('Balance loaded successfully!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/mobile/transfer', {
        method: 'POST',
        body: JSON.stringify({
          from_account_id: Number(trFrom),
          to_account_id: Number(trTo),
          amount: trAmt,
          fee_amount: trFee,
          date: trDate,
          note: trNote,
        }),
      });
      setTrAmt(0); setTrFee(0); setTrNote('');
      flash('Transfer completed!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/mobile/reconcile', {
        method: 'POST',
        body: JSON.stringify({
          account_id: Number(recAccId),
          actual_balance: recActual,
          reason: recReason,
        }),
      });
      setRecReason('');
      flash('Account reconciled!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Flexiload &amp; MFS</h1>
          <p className="text-xs text-slate-400 mt-0.5">SIM balances, bKash, Nagad, Rocket, Bill Pay, Cards &amp; Transfers</p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
          <span>Refresh</span>
        </button>
      </div>

      {msg && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">{msg}</div>}
      {err && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{err}</div>}

      {/* Live Wallet Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {accounts.map((a) => (
          <div key={a.id} className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400 mb-1.5">
              <span className="font-semibold uppercase tracking-wide">{a.type}</span>
              <span className={`w-6 h-6 rounded-full flex items-center justify-center ${a.type === 'sim' || a.type === 'flexiload' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                {a.type === 'sim' || a.type === 'flexiload' ? <Smartphone className="w-3 h-3" /> : <Wallet className="w-3 h-3" />}
              </span>
            </div>
            <div className="font-semibold text-slate-700 text-xs truncate">{a.name}</div>
            <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">৳ {Number(a.opening_balance || 0).toFixed(2)}</div>
            {a.cost_ratio && a.cost_ratio !== 1 && (
              <div className="text-[10.5px] text-slate-400 tabular-nums">Ratio: {Number(a.cost_ratio).toFixed(4)}</div>
            )}
          </div>
        ))}
      </div>

      {/* Today's Summary */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] px-5 py-4 text-xs tabular-nums">
          <div><div className="text-[11px] text-slate-400 font-medium">Today Recharge</div><div className="text-sm font-extrabold text-slate-900 mt-0.5">৳ {summary.recharge.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Bill Pay</div><div className="text-sm font-extrabold text-slate-900 mt-0.5">৳ {summary.bill_pay.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Cash-In</div><div className="text-sm font-extrabold text-slate-900 mt-0.5">৳ {summary.cash_in.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Cash-Out</div><div className="text-sm font-extrabold text-slate-900 mt-0.5">৳ {summary.cash_out.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Load Charges</div><div className="text-sm font-extrabold text-rose-500 mt-0.5">৳ {summary.load_charges.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Today Profit</div><div className="text-sm font-extrabold text-emerald-600 mt-0.5">+৳ {summary.profit.toFixed(2)}</div></div>
          <div><div className="text-[11px] text-slate-400 font-medium">Pending Dues</div><div className="text-sm font-extrabold text-amber-600 mt-0.5">৳ {summary.total_due.toFixed(2)}</div></div>
        </div>
      )}

      {/* Action Tabs */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
        <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1 gap-0.5">
          {[
            { id: 'tx', label: 'Customer Transaction' },
            { id: 'load', label: 'Load Balance (SIM / MFS)' },
            { id: 'transfer', label: 'Internal Transfer' },
            { id: 'reconcile', label: 'Reconcile Balance' },
            { id: 'cards', label: 'Recharge / Minute Cards' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'tx' && (
          <form onSubmit={handleTx} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
              <select value={subType} onChange={(e) => setSubType(e.target.value as typeof subType)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="recharge">Mobile Recharge</option>
                <option value="bill_pay">Bill Pay (Electric / Internet)</option>
                <option value="cash_in">MFS Cash-In</option>
                <option value="cash_out">MFS Cash-Out</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">SIM / MFS Wallet</label>
              <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {wallets.map((w) => <option key={w.id} value={w.id}>{w.name} (৳{Number(w.opening_balance || 0).toFixed(2)})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳)</label>
              <NumInput min={0} value={amount} onChange={setAmount} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Service Fee / Comm (৳)</label>
              <NumInput min={0} value={fee} onChange={setFee} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            {subType === 'recharge' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">SIM Cashback / Comm (৳)</label>
                <NumInput min={0} value={simComm} onChange={setSimComm} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cash Received (blank = full)</label>
              <input type="text" placeholder="Full amount" value={paidAmt} onChange={(e) => setPaidAmt(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Customer Phone</label>
              <input type="text" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Customer Name (for Due)</label>
              <input type="text" value={custName} onChange={(e) => setCustName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date & Cash Account</label>
              <div className="flex gap-1.5">
                <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-xs" />
                <select value={cashAccId} onChange={(e) => setCashAccId(e.target.value)} className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-xs">
                  {cashBank.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                Save Transaction
              </button>
            </div>
          </form>
        )}

        {tab === 'load' && (
          <form onSubmit={handleLoad} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Load Type</label>
              <select value={loadType} onChange={(e) => setLoadType(e.target.value as typeof loadType)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                <option value="sim_load">Flexiload SIM (with Bonus)</option>
                <option value="mfs_load">MFS Wallet (with Charge)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Wallet</label>
              <select value={loadWalletId} onChange={(e) => setLoadWalletId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Paid From</label>
              <select value={loadSourceId} onChange={(e) => setLoadSourceId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {cashBank.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cash Paid (৳)</label>
              <NumInput min={0} value={loadCashPaid} onChange={setLoadCashPaid} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            {loadType === 'sim_load' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Received in SIM (৳)</label>
                <NumInput min={0} value={loadReceived} onChange={setLoadReceived} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Load Charge / Fee (৳)</label>
                <NumInput min={0} value={loadFee} onChange={setLoadFee} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
              <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Note</label>
              <input type="text" value={loadNote} onChange={(e) => setLoadNote(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
                Load Balance
              </button>
            </div>
          </form>
        )}

        {tab === 'transfer' && (
          <form onSubmit={handleTransfer} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">From Account</label>
              <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} (৳{Number(a.opening_balance || 0).toFixed(2)})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">To Account</label>
              <select value={trTo} onChange={(e) => setTrTo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (৳)</label>
              <NumInput min={0} value={trAmt} onChange={setTrAmt} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Transfer Fee (৳)</label>
              <NumInput min={0} value={trFee} onChange={setTrFee} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4" /> Transfer
              </button>
            </div>
          </form>
        )}

        {tab === 'reconcile' && (
          <form onSubmit={handleReconcile} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Account / Wallet</label>
              <select value={recAccId} onChange={(e) => setRecAccId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} (Sys: ৳{Number(a.opening_balance || 0).toFixed(2)})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Actual Balance (৳)</label>
              <NumInput min={0} value={recActual} onChange={setRecActual} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason *</label>
              <input type="text" required value={recReason} onChange={(e) => setRecReason(e.target.value)} placeholder="e.g. Verified with SIM" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold">
                Adjust & Reconcile
              </button>
            </div>
          </form>
        )}

        {tab === 'cards' && (
          <div className="space-y-5">
            {/* Add / Edit Card Variant */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  if (editingCardId) {
                    const res = await api<{ ok: boolean; message?: string }>(`/api/mobile/cards/${editingCardId}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        operator: cardOp,
                        card_type: cardType,
                        name: cardName,
                        face_value: cardFace,
                        initial_buy_qty: cardInitQty,
                        total_paid: cardInitPaid,
                        date: cardDate,
                        account_id: Number(cardAccId || 1),
                      }),
                    });
                    flash(res.message || 'Card updated & Cash Book synced!');
                  } else {
                    await api('/api/mobile/cards', {
                      method: 'POST',
                      body: JSON.stringify({
                        operator: cardOp,
                        card_type: cardType,
                        name: cardName,
                        face_value: cardFace,
                        qty: cardInitQty,
                        total_paid: cardInitPaid,
                        date: cardDate,
                        account_id: Number(cardAccId || 1),
                      }),
                    });
                    flash('Card variant added & recorded in Buy History!');
                  }
                  setEditingCardId(null);
                  setEditingCardSoldQty(0);
                  setCardName('');
                  setCardInitQty(0);
                  setCardInitPaid(0);
                  loadData();
                } catch (ex: unknown) {
                  flash(ex instanceof Error ? ex.message : 'Failed to save card', true);
                }
              }}
              className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
            >
              {editingCardId && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-lg">
                  <span>
                    Editing Card #{editingCardId} ({cardOp} • {cardName})
                    {editingCardSoldQty > 0 && (
                      <> · <b>{editingCardSoldQty} pcs already sold</b> (Remaining Stock = Bought Qty − {editingCardSoldQty})</>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCardId(null);
                      setEditingCardSoldQty(0);
                      setCardName('');
                      setCardInitQty(0);
                      setCardInitPaid(0);
                    }}
                    className="font-semibold text-amber-800 hover:underline"
                  >
                    Cancel Edit
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-9 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Buy Date</label>
                  <input type="date" value={cardDate} onChange={(e) => setCardDate(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Operator</label>
                  <select value={cardOp} onChange={(e) => setCardOp(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs">
                    {['GP', 'BL', 'Robi', 'Circle', 'Teletalk'].map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
                  <select value={cardType} onChange={(e) => setCardType(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs">
                    {['Minute', 'Internet', 'Recharge'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Card Name / Offer *</label>
                  <input type="text" required placeholder="e.g. 29 for 45 min" value={cardName} onChange={(e) => setCardName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Face ৳</label>
                  <NumInput min={1} value={cardFace} onChange={setCardFace} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {editingCardId ? 'Total Bought' : 'Init Qty'}
                  </label>
                  <NumInput min={editingCardSoldQty} value={cardInitQty} onChange={setCardInitQty} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Total Paid ৳</label>
                  <NumInput min={0} value={cardInitPaid} onChange={setCardInitPaid} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs" />
                </div>
                <div>
                  <button type="submit" className="w-full px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold">
                    {editingCardId ? 'Save Update' : '+ Add Card'}
                  </button>
                </div>
              </div>
            </form>

            {/* Card Stock Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {cards.map((c) => {
                const openEditCard = () => {
                  const sold = Number(c.sold_qty || 0);
                  const boughtQty = Number(c.buy_tx_count || 0) > 0 ? Number(c.total_bought_qty || 0) : c.stock_qty + sold;
                  const boughtCost =
                    Number(c.buy_tx_count || 0) > 0
                      ? Number(c.total_bought_cost || 0)
                      : +(boughtQty * Number(c.avg_cost || 0)).toFixed(2);
                  setEditingCardId(c.id);
                  setEditingCardSoldQty(sold);
                  setCardOp(c.operator);
                  setCardType(c.card_type);
                  setCardName(c.name);
                  setCardFace(c.face_value);
                  setCardInitQty(boughtQty);
                  setCardInitPaid(boughtCost);
                  if (c.first_buy_date) setCardDate(c.first_buy_date);
                  if (c.first_buy_account_id) setCardAccId(String(c.first_buy_account_id));
                };
                return (
                  <div
                    key={c.id}
                    className={`p-3 rounded-lg border bg-white flex flex-col justify-between ${
                      c.missing_buy_record ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-blue-600">{c.operator} • {c.card_type}</span>
                      <button type="button" onClick={openEditCard} className="text-amber-600 hover:underline" title="Edit Card & Initial Buy">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="font-medium text-slate-800 text-xs mt-1">{c.name}</div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-base font-bold text-slate-900">{c.stock_qty} pcs</span>
                      <span className="text-xs text-slate-500">Val: ৳{(c.stock_qty * c.face_value).toFixed(0)} | Avg: ৳{Number(c.avg_cost || 0).toFixed(2)}</span>
                    </div>
                    {c.missing_buy_record && (
                      <button
                        type="button"
                        onClick={openEditCard}
                        className="mt-2 w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-semibold"
                      >
                        <AlertTriangle className="w-3 h-3" /> Missing Buy Record · Click to Fix
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Buy / Sell Card Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  if (editingCardTxId) {
                    const total = cardTxMode === 'buy' ? cardTotalPaid : cardPrice * cardQty;
                    await api(`/api/mobile/cards/tx/${editingCardTxId}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        qty: cardQty,
                        unit_price: cardTxMode === 'buy' ? total / cardQty : cardPrice,
                        total_amount: total,
                        paid_amount: total,
                        account_id: Number(cardAccId || 1),
                        date: cardDate,
                        customer_name: cardCust,
                      }),
                    });
                    setEditingCardTxId(null);
                    flash('Card transaction updated & Cash Book synced!');
                  } else {
                    await api('/api/mobile/cards/tx', {
                      method: 'POST',
                      body: JSON.stringify({
                        card_id: Number(selCardId),
                        tx_type: cardTxMode,
                        qty: cardQty,
                        unit_price: cardPrice,
                        total_amount: cardTotalPaid,
                        account_id: Number(cardAccId || 1),
                        date: cardDate,
                        customer_name: cardCust,
                      }),
                    });
                    flash(cardTxMode === 'buy' ? 'Cards purchased!' : 'Card sold!');
                  }
                  setCardQty(1); setCardTotalPaid(0); setCardCust('');
                  loadData();
                } catch (ex: unknown) {
                  flash(ex instanceof Error ? ex.message : 'Failed', true);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-8 gap-2 p-3 rounded-lg bg-blue-50/50 border border-blue-200"
            >
              <input type="date" value={cardDate} onChange={(e) => setCardDate(e.target.value)} className="px-2 py-2 rounded border border-slate-300 bg-white text-xs" />
              <select value={cardTxMode} onChange={(e) => setCardTxMode(e.target.value as 'sell' | 'buy')} disabled={!!editingCardTxId} className="px-2 py-2 rounded border border-slate-300 bg-white text-xs font-semibold disabled:opacity-60">
                <option value="sell">Sell Card</option>
                <option value="buy">Buy Card (Stock In)</option>
              </select>
              <select
                value={selCardId}
                disabled={!!editingCardTxId}
                onChange={(e) => {
                  setSelCardId(e.target.value);
                  const found = cards.find((x) => x.id === Number(e.target.value));
                  if (found) setCardPrice(found.face_value);
                }}
                className="px-2 py-2 rounded border border-slate-300 bg-white text-xs sm:col-span-2 disabled:opacity-60"
              >
                {cards.map((c) => <option key={c.id} value={c.id}>{c.operator} - {c.name} (#{c.id} · Stock: {c.stock_qty})</option>)}
              </select>
              <select value={cardAccId} onChange={(e) => setCardAccId(e.target.value)} className="px-2 py-2 rounded border border-slate-300 bg-white text-xs">
                {accounts.filter((a) => a.type === 'cash' || a.type === 'bank').map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <NumInput min={1} value={cardQty} onChange={setCardQty} placeholder="Qty" className="px-2 py-2 rounded border border-slate-300 bg-white text-xs" />
              {cardTxMode === 'sell' ? (
                <NumInput min={0} value={cardPrice} onChange={setCardPrice} placeholder="Sell Price ৳" className="px-2 py-2 rounded border border-slate-300 bg-white text-xs" />
              ) : (
                <NumInput min={0} value={cardTotalPaid} onChange={setCardTotalPaid} placeholder="Total Paid ৳" className="px-2 py-2 rounded border border-slate-300 bg-white text-xs" />
              )}
              <div className="flex gap-1">
                <button type="submit" className="flex-1 px-2.5 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1">
                  <CreditCard className="w-3.5 h-3.5" /> {editingCardTxId ? 'Update' : cardTxMode === 'sell' ? 'Sell' : 'Buy'}
                </button>
                {editingCardTxId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCardTxId(null);
                      setCardQty(1);
                      setCardTotalPaid(0);
                    }}
                    className="px-2 py-2 rounded border border-slate-300 bg-white text-xs text-slate-600"
                  >
                    ✕
                  </button>
                )}
              </div>
            </form>

            {/* Card Transactions */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Card</th>
                    <th className="px-3 py-2">Account</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit ৳</th>
                    <th className="px-3 py-2 text-right">Total ৳</th>
                    <th className="px-3 py-2 text-right">Profit ৳</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cardTxs.map((ct) => (
                    <tr key={ct.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2">{ct.date}</td>
                      <td className="px-3 py-2 uppercase font-semibold">{ct.tx_type}</td>
                      <td className="px-3 py-2">{ct.operator} - {ct.card_name} (#{ct.card_id})</td>
                      <td className="px-3 py-2 text-slate-500">{ct.account_name || 'Cash in Hand'}</td>
                      <td className="px-3 py-2 text-right">{ct.qty}</td>
                      <td className="px-3 py-2 text-right">৳ {Number(ct.unit_price).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold">৳ {Number(ct.total_amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-emerald-600 font-semibold">৳ {Number(ct.profit_amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCardTxId(ct.id);
                            setCardTxMode(ct.tx_type);
                            setSelCardId(String(ct.card_id));
                            setCardAccId(String(ct.account_id || 1));
                            setCardQty(ct.qty);
                            setCardPrice(ct.unit_price);
                            setCardTotalPaid(ct.total_amount);
                            setCardDate(ct.date);
                            setCardCust(ct.customer_name || '');
                          }}
                          title="Edit Transaction"
                          className="p-1 text-amber-600 hover:bg-amber-50 rounded"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete this ${ct.tx_type} transaction (${ct.qty} pcs · ৳${ct.total_amount})?`)) return;
                            try {
                              await api(`/api/mobile/cards/tx/${ct.id}`, { method: 'DELETE' });
                              flash('Card transaction deleted & balances synced!');
                              loadData();
                            } catch (ex: unknown) {
                              flash(ex instanceof Error ? ex.message : 'Delete failed', true);
                            }
                          }}
                          title="Delete Transaction"
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Combined Transaction History */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-800">Transaction History</div>
          <div className="flex flex-wrap gap-2">
            <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
            <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />
            <select value={fAcc} onChange={(e) => setFAcc(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs">
              <option value="">All Accounts</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select value={fType} onChange={(e) => setFType(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs">
              <option value="">All Types</option>
              <option value="recharge">Recharge</option>
              <option value="bill_pay">Bill Pay</option>
              <option value="cash_in">Cash-In</option>
              <option value="cash_out">Cash-Out</option>
              <option value="sim_load">SIM Load</option>
              <option value="mfs_load">MFS Load</option>
              <option value="transfer">Transfer</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Wallet / Account</th>
                <th className="px-3 py-2">Customer / Phone</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Fee</th>
                <th className="px-3 py-2 text-right">Profit</th>
                <th className="px-3 py-2 text-right">Due</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {txs.map((t) => (
                <tr key={t.id} className={`hover:bg-slate-50 ${t.status === 'reversed' ? 'opacity-50' : ''}`}>
                  <td className="px-3 py-2 text-xs text-slate-600">{t.date}</td>
                  <td className="px-3 py-2 text-xs font-medium uppercase">{t.sub_type || t.tx_type}</td>
                  <td className="px-3 py-2 font-medium text-slate-800">{t.account_name}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{t.customer_name || t.customer_phone || '—'}</td>
                  <td className="px-3 py-2 text-right font-semibold">৳ {Number(t.amount || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right text-xs">৳ {Number(t.fee_amount || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right text-emerald-600 font-medium">৳ {Number(t.profit_amount || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right text-rose-600 font-medium">{t.due_amount > 0 ? `৳ ${Number(t.due_amount).toFixed(2)}` : '—'}</td>
                  <td className="px-3 py-2 text-center text-xs">{t.status}</td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    <button
                      onClick={() => setViewTx(t)}
                      title="View Details"
                      className="p-1 rounded text-slate-600 hover:bg-slate-100"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    {t.due_amount > 0 && t.status === 'completed' && (
                      <button
                        onClick={async () => {
                          await api(`/api/mobile/tx/${t.id}/collect-due`, { method: 'POST', body: JSON.stringify({ amount: t.due_amount }) });
                          flash('Due collected!');
                          loadData();
                        }}
                        title="Collect Due"
                        className="p-1 rounded text-emerald-600 hover:bg-emerald-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    )}
                    {t.status === 'completed' && t.sub_type !== 'reversal' && t.sub_type !== 'transfer' && (
                      <button
                        onClick={() =>
                          setEditTx({
                            ...t,
                            paid_amount: Number(t.paid_amount ?? t.cash_amount ?? 0),
                            fee_amount: Number(t.fee_amount ?? 0),
                            customer_name: t.customer_name || '',
                            customer_phone: t.customer_phone || '',
                            note: t.note || '',
                          })
                        }
                        title="Edit Transaction"
                        className="p-1 rounded text-amber-600 hover:bg-amber-50"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {t.status === 'completed' && t.sub_type !== 'reversal' && (
                      <button
                        onClick={async () => {
                          await api(`/api/mobile/tx/${t.id}/reverse`, { method: 'POST' });
                          flash('Transaction reversed!');
                          loadData();
                        }}
                        title="Reverse Transaction"
                        className="p-1 rounded text-rose-600 hover:bg-rose-50"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {txs.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-6 text-center text-slate-400">No transactions found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editTx && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setEditTx(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/api/mobile/tx/${editTx.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    date: editTx.date,
                    amount: Number(editTx.amount || 0),
                    fee_amount: Number(editTx.fee_amount || 0),
                    paid_amount: Number(editTx.paid_amount ?? editTx.cash_amount ?? 0),
                    customer_name: editTx.customer_name || '',
                    customer_phone: editTx.customer_phone || '',
                    note: editTx.note || '',
                  }),
                });
                setEditTx(null);
                flash('Transaction updated!');
                loadData();
              } catch (ex: unknown) {
                flash(ex instanceof Error ? ex.message : 'Update failed', true);
              }
            }}
            className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2">
              <div className="font-bold text-slate-900">Edit Transaction #{editTx.id}</div>
              <button type="button" onClick={() => setEditTx(null)} className="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200">Close</button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Date</label>
                <input type="date" value={editTx.date} onChange={(e) => setEditTx({ ...editTx, date: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {editTx.sub_type === 'sim_load' || editTx.sub_type === 'mfs_load'
                    ? 'Received in Wallet (৳)'
                    : 'Amount (৳)'}
                </label>
                <NumInput min={0} value={editTx.amount} onChange={(v) => setEditTx({ ...editTx, amount: v })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Fee / Comm (৳)</label>
                <NumInput min={0} value={editTx.fee_amount} onChange={(v) => setEditTx({ ...editTx, fee_amount: v })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {editTx.sub_type === 'sim_load' || editTx.sub_type === 'mfs_load'
                    ? 'Cash Paid (৳)'
                    : 'Cash Paid / Recv (৳)'}
                </label>
                <NumInput min={0} value={editTx.paid_amount} onChange={(v) => setEditTx({ ...editTx, paid_amount: v })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Customer Name</label>
                <input type="text" value={editTx.customer_name || ''} onChange={(e) => setEditTx({ ...editTx, customer_name: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Phone</label>
                <input type="text" value={editTx.customer_phone || ''} onChange={(e) => setEditTx({ ...editTx, customer_phone: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">Note</label>
                <input type="text" value={editTx.note || ''} onChange={(e) => setEditTx({ ...editTx, note: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTx(null)} className="px-3 py-1.5 rounded bg-slate-100 text-xs font-medium">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold">Update Transaction</button>
            </div>
          </form>
        </div>
      )}

      {viewTx && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setViewTx(null)}>
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <div className="font-bold text-slate-900">Transaction #{viewTx.id}</div>
              <button onClick={() => setViewTx(null)} className="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200">Close</button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="text-slate-500">Date:</div><div className="font-medium">{viewTx.date}</div>
              <div className="text-slate-500">Type:</div><div className="font-medium uppercase">{viewTx.sub_type || viewTx.tx_type}</div>
              <div className="text-slate-500">Wallet:</div><div className="font-medium">{viewTx.account_name}</div>
              <div className="text-slate-500">Status:</div><div className="font-medium uppercase">{viewTx.status}</div>
              <div className="text-slate-500">Amount:</div><div className="font-semibold">৳ {Number(viewTx.amount || 0).toFixed(2)}</div>
              <div className="text-slate-500">Cash Paid/Rec:</div><div className="font-medium">৳ {Number(viewTx.cash_amount || 0).toFixed(2)}</div>
              <div className="text-slate-500">Fee / Comm:</div><div className="font-medium">৳ {Number(viewTx.fee_amount || 0).toFixed(2)}</div>
              <div className="text-slate-500">Profit:</div><div className="font-semibold text-emerald-600">৳ {Number(viewTx.profit_amount || 0).toFixed(2)}</div>
              <div className="text-slate-500">Due:</div><div className="font-semibold text-rose-600">৳ {Number(viewTx.due_amount || 0).toFixed(2)}</div>
              <div className="text-slate-500">Cost Ratio:</div><div className="font-medium">{Number(viewTx.cost_ratio_snapshot || 1).toFixed(4)}</div>
              {viewTx.customer_name && <><div className="text-slate-500">Customer:</div><div className="font-medium">{viewTx.customer_name}</div></>}
              {viewTx.customer_phone && <><div className="text-slate-500">Phone:</div><div className="font-medium">{viewTx.customer_phone}</div></>}
              {viewTx.note && <><div className="text-slate-500">Note:</div><div className="font-medium">{viewTx.note}</div></>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
