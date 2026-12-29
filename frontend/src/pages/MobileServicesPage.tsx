import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  RefreshCw,
  ArrowRightLeft,
  RotateCcw,
  CheckCircle2,
  Wallet,
  Smartphone,
  Eye,
  CreditCard,
  Edit2,
  Trash2,
  AlertTriangle,
  Search,
  Plus,
  X,
  TrendingUp,
  Clock,
  SlidersHorizontal,
  EyeOff,
  ImagePlus,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { compressImageFile } from '../lib/imageCompress';
import NumInput from '../components/NumInput';

interface Account {
  id: number;
  name: string;
  type: string;
  opening_balance: number;
  cost_ratio?: number;
  is_active?: number;
  wallet_group?: string;
  image_data?: string;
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

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const compactInputCls =
  'w-full px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 transition';

function isSimWallet(a: Account): boolean {
  if (a.wallet_group === 'sim') return true;
  if (a.wallet_group === 'mfs') return false;
  const n = a.name.toLowerCase();
  return (
    a.type === 'sim' ||
    a.type === 'flexiload' ||
    n.includes('sim') ||
    n.includes('gp') ||
    n.includes('bl') ||
    n.includes('robi') ||
    n.includes('airtel') ||
    n.includes('teletalk') ||
    n.includes('circle')
  );
}

function getWalletDot(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('bkash')) return 'bg-pink-500';
  if (n.includes('nagad')) return 'bg-orange-500';
  if (n.includes('rocket')) return 'bg-purple-600';
  if (n.includes('gp') || n.includes('grameen')) return 'bg-sky-500';
  if (n.includes('bl') || n.includes('banglalink')) return 'bg-amber-500';
  if (n.includes('robi') || n.includes('airtel')) return 'bg-rose-500';
  if (n.includes('teletalk')) return 'bg-emerald-500';
  return 'bg-indigo-500';
}

function formatTypeLabel(sub: string, txType: string): { label: string; cls: string } {
  const k = (sub || txType || '').toLowerCase();
  if (k === 'recharge') return { label: 'Recharge', cls: 'bg-sky-50 text-sky-700' };
  if (k === 'cash_in') return { label: 'Cash-In', cls: 'bg-emerald-50 text-emerald-700' };
  if (k === 'cash_out') return { label: 'Cash-Out', cls: 'bg-violet-50 text-violet-700' };
  if (k === 'bill_pay') return { label: 'Bill Pay', cls: 'bg-indigo-50 text-indigo-700' };
  if (k === 'sim_load') return { label: 'SIM Load', cls: 'bg-teal-50 text-teal-700' };
  if (k === 'mfs_load') return { label: 'MFS Load', cls: 'bg-amber-50 text-amber-700' };
  if (k === 'transfer') return { label: 'Transfer', cls: 'bg-slate-100 text-slate-700' };
  if (k === 'reconcile') return { label: 'Reconcile', cls: 'bg-amber-50 text-amber-700' };
  if (k === 'reversal') return { label: 'Reversal', cls: 'bg-rose-50 text-rose-600' };
  return { label: k || 'TX', cls: 'bg-slate-100 text-slate-600' };
}

const REVERSE_REASONS = [
  'Wrong entry',
  'Duplicate entry',
  'Customer cancelled',
  'Wrong wallet or amount',
  'Other',
];

function shiftDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export default function MobileServicesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const outletCtx = useOutletContext<{ privacyMode?: boolean } | null>();
  const privacyMode = Boolean(outletCtx?.privacyMode);

  const today = new Date().toISOString().slice(0, 10);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [txs, setTxs] = useState<MobileTx[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tab, setTab] = useState<'tx' | 'load' | 'cards' | 'transfer' | 'reconcile'>('tx');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [viewTx, setViewTx] = useState<MobileTx | null>(null);
  const [editTx, setEditTx] = useState<MobileTx | null>(null);

  // Safe Reverse & Restore state (reason + CONFIRM guard for past-date records)
  const [showReversePanel, setShowReversePanel] = useState(false);
  const [reverseReason, setReverseReason] = useState(REVERSE_REASONS[0]);
  const [reverseNote, setReverseNote] = useState('');
  const [reverseConfirmText, setReverseConfirmText] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);
  const [lastReversedTx, setLastReversedTx] = useState<MobileTx | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<MobileTx | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [showReversedRows, setShowReversedRows] = useState(false);

  // Manage Wallets Modal (Add / Edit / Logo / Hide)
  const [showManageWallets, setShowManageWallets] = useState(false);
  const [newWallet, setNewWallet] = useState({ name: '', wallet_group: 'mfs' as 'mfs' | 'sim', image_data: '' });
  const [editingWallet, setEditingWallet] = useState<{
    id: number;
    name: string;
    wallet_group: 'mfs' | 'sim';
    image_data: string;
  } | null>(null);
  const [walletSaving, setWalletSaving] = useState(false);

  // History Filters & Pagination (Default 10 rows per page)
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | 'month'>('all');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [fAcc, setFAcc] = useState('');
  const [fType, setFType] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [fDueOnly, setFDueOnly] = useState(false);
  const [txPage, setTxPage] = useState(1);
  const [txPerPage, setTxPerPage] = useState(10);
  const [cardPage, setCardPage] = useState(1);
  const [cardPerPage, setCardPerPage] = useState(10);

  // Customer TX state
  const [subType, setSubType] = useState<'recharge' | 'cash_in' | 'cash_out' | 'bill_pay'>('recharge');
  const [walletId, setWalletId] = useState('');
  const [cashAccId, setCashAccId] = useState('1');
  const [amount, setAmount] = useState(0);
  const [fee, setFee] = useState(0);
  const [simComm, setSimComm] = useState(0);
  const [paidAmt, setPaidAmt] = useState<string>('');
  const [txDate, setTxDate] = useState(today);
  const [custPhone, setCustPhone] = useState('');
  const [custName, setCustName] = useState('');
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
  const [showAddCard, setShowAddCard] = useState(false);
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

    const [res, cRes] = await Promise.all([
      api<{ accounts: Account[]; transactions: MobileTx[]; summary: Summary }>(`/api/mobile?${qs.toString()}`),
      api<{ cards: RechargeCard[]; transactions: CardTx[] }>('/api/mobile/cards'),
    ]);
    setAccounts(res.accounts);
    setTxs(res.transactions);
    setSummary(res.summary);

    const allWallets = res.accounts.filter((a) => a.type !== 'cash' && a.type !== 'bank' && a.is_active !== 0);
    const sims = allWallets.filter(isSimWallet);
    if ((!walletId || !allWallets.some((w) => String(w.id) === String(walletId))) && allWallets.length) {
      setWalletId(String((sims[0] || allWallets[0]).id));
    }
    if ((!loadWalletId || !allWallets.some((w) => String(w.id) === String(loadWalletId))) && allWallets.length) {
      setLoadWalletId(String((sims[0] || allWallets[0]).id));
    }
    if ((!trTo || !allWallets.some((w) => String(w.id) === String(trTo))) && allWallets.length) {
      setTrTo(String(allWallets[0].id));
    }
    if (!recAccId && allWallets.length) setRecAccId(String(allWallets[0].id));

    setCards(cRes.cards);
    setCardTxs(cRes.transactions);
    if (!selCardId && cRes.cards.length) {
      setSelCardId(String(cRes.cards[0].id));
      setCardPrice(cRes.cards[0].face_value);
    }
  };

  useEffect(() => {
    loadData();
    setTxPage(1);
  }, [fFrom, fTo, fAcc, fType]);

  useEffect(() => {
    setTxPage(1);
  }, [fSearch, fDueOnly, showReversedRows]);

  const flash = (m: string, isErr = false) => {
    if (isErr) setErr(m);
    else setMsg(m);
    setTimeout(() => {
      setMsg('');
      setErr('');
    }, 4000);
  };

  const allManageableWallets = useMemo(
    () => accounts.filter((a) => a.type !== 'cash' && a.type !== 'bank'),
    [accounts]
  );
  const wallets = useMemo(
    () => allManageableWallets.filter((a) => a.is_active !== 0),
    [allManageableWallets]
  );
  const hiddenWalletCount = allManageableWallets.length - wallets.length;
  const mfsWallets = useMemo(() => wallets.filter((a) => !isSimWallet(a)), [wallets]);
  const simWallets = useMemo(() => wallets.filter(isSimWallet), [wallets]);
  const cashBank = useMemo(() => accounts.filter((a) => a.type === 'cash' || a.type === 'bank'), [accounts]);

  const primaryCash = useMemo(
    () => accounts.find((a) => a.id === 1) || cashBank.find((a) => a.type === 'cash') || null,
    [accounts, cashBank]
  );
  const totalWalletFloat = useMemo(
    () => allManageableWallets.reduce((s, w) => s + Number(w.opening_balance || 0), 0),
    [allManageableWallets]
  );

  const handleAddWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWallet.name.trim() || walletSaving) return;
    setWalletSaving(true);
    try {
      await api('/api/mobile/wallets', {
        method: 'POST',
        body: JSON.stringify(newWallet),
      });
      setNewWallet({ name: '', wallet_group: 'mfs', image_data: '' });
      flash('Wallet added!');
      await loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed to add wallet', true);
    } finally {
      setWalletSaving(false);
    }
  };

  const handleSaveWalletEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWallet || !editingWallet.name.trim() || walletSaving) return;
    setWalletSaving(true);
    try {
      await api(`/api/mobile/wallets/${editingWallet.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingWallet.name.trim(),
          wallet_group: editingWallet.wallet_group,
          image_data: editingWallet.image_data,
        }),
      });
      setEditingWallet(null);
      flash('Wallet updated!');
      await loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed to update wallet', true);
    } finally {
      setWalletSaving(false);
    }
  };

  const handleToggleWalletVisible = async (w: Account) => {
    const nextActive = w.is_active === 0 ? 1 : 0;
    try {
      await api(`/api/mobile/wallets/${w.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      flash(nextActive === 0 ? `Hid "${w.name}".` : `Shown "${w.name}".`);
      await loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed to update wallet', true);
    }
  };

  // Switch TX mode cleanly and auto-pick matching wallet group if appropriate
  const selectSubType = (next: typeof subType) => {
    setSubType(next);
    const cur = wallets.find((w) => String(w.id) === String(walletId));
    if (next === 'recharge' && cur && !isSimWallet(cur) && simWallets.length > 0) {
      setWalletId(String(simWallets[0].id));
    } else if ((next === 'cash_in' || next === 'cash_out') && cur && isSimWallet(cur) && mfsWallets.length > 0) {
      setWalletId(String(mfsWallets[0].id));
    }
  };

  // Clicking a wallet card selects it in the active form
  const handleWalletCardClick = (w: Account) => {
    if (tab === 'tx') {
      setWalletId(String(w.id));
      if (isSimWallet(w) && (subType === 'cash_in' || subType === 'cash_out')) {
        setSubType('recharge');
      } else if (!isSimWallet(w) && subType === 'recharge') {
        setSubType('cash_in');
      }
    } else if (tab === 'load') {
      setLoadWalletId(String(w.id));
      setLoadType(isSimWallet(w) ? 'sim_load' : 'mfs_load');
    } else if (tab === 'transfer') {
      setTrTo(String(w.id));
    } else if (tab === 'reconcile') {
      setRecAccId(String(w.id));
    } else {
      setTab('tx');
      setWalletId(String(w.id));
    }
  };

  const activeWalletId =
    tab === 'tx' ? walletId : tab === 'load' ? loadWalletId : tab === 'transfer' ? trTo : tab === 'reconcile' ? recAccId : '';

  const applyDatePreset = (preset: typeof datePreset) => {
    setDatePreset(preset);
    if (preset === 'all') {
      setFFrom('');
      setFTo('');
    } else if (preset === 'today') {
      setFFrom(today);
      setFTo(today);
    } else if (preset === '7d') {
      setFFrom(shiftDate(6));
      setFTo(today);
    } else if (preset === 'month') {
      setFFrom(`${today.slice(0, 7)}-01`);
      setFTo(today);
    }
  };

  const reversedCount = useMemo(
    () => txs.filter((t) => t.status === 'reversed').length,
    [txs]
  );

  const filteredTxs = useMemo(() => {
    const q = fSearch.trim().toLowerCase();
    return txs.filter((t) => {
      // Keep daily history spotless: hide reversed & reversal audit rows unless "Show Reversed" is toggled on
      if (t.sub_type === 'reversal') return false;
      if (!showReversedRows && t.status === 'reversed') return false;
      if (fDueOnly && !(Number(t.due_amount || 0) > 0 && t.status === 'completed')) return false;
      if (!q) return true;
      const hay = `${t.account_name} ${t.customer_name || ''} ${t.customer_phone || ''} ${t.note || ''} ${t.sub_type || t.tx_type}`.toLowerCase();
      return hay.includes(q);
    });
  }, [txs, fSearch, fDueOnly, showReversedRows]);

  const openViewTx = (t: MobileTx) => {
    setViewTx(t);
    setShowReversePanel(false);
    setReverseReason(REVERSE_REASONS[0]);
    setReverseNote('');
    setReverseConfirmText('');
  };

  const openRestoreModal = (t: MobileTx) => {
    setRestoreTarget(t);
    setRestoreConfirmText('');
  };

  const handleConfirmReverse = async () => {
    if (!viewTx || reverseBusy) return;
    const isOld = viewTx.date < today;
    if (isOld && reverseConfirmText.trim().toUpperCase() !== 'CONFIRM') return;
    const fullReason = reverseNote.trim() ? `${reverseReason} — ${reverseNote.trim()}` : reverseReason;
    setReverseBusy(true);
    try {
      await api(`/api/mobile/tx/${viewTx.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: fullReason }),
      });
      setLastReversedTx({ ...viewTx, status: 'reversed' });
      setViewTx(null);
      setShowReversePanel(false);
      flash(`Reversed #${viewTx.id} (৳${Number(viewTx.amount).toFixed(2)} on ${viewTx.account_name}).`);
      await loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Reverse failed', true);
    } finally {
      setReverseBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || restoreBusy) return;
    const isOld = restoreTarget.date < today;
    if (isOld && restoreConfirmText.trim().toUpperCase() !== 'CONFIRM') return;
    setRestoreBusy(true);
    try {
      await api(`/api/mobile/tx/${restoreTarget.id}/restore`, { method: 'POST' });
      if (lastReversedTx?.id === restoreTarget.id) setLastReversedTx(null);
      const restoredId = restoreTarget.id;
      setRestoreTarget(null);
      setRestoreConfirmText('');
      flash(`Restored Transaction #${restoredId} and synced balances!`);
      await loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Restore failed', true);
    } finally {
      setRestoreBusy(false);
    }
  };

  const historyTotals = useMemo(() => {
    return filteredTxs.reduce(
      (acc, t) => {
        if (t.status === 'reversed') return acc;
        acc.amount += Number(t.amount || 0);
        acc.profit += Number(t.profit_amount || 0);
        acc.due += Number(t.due_amount || 0);
        return acc;
      },
      { amount: 0, profit: 0, due: 0 }
    );
  }, [filteredTxs]);

  const handleTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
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
          reference_no: '',
          note: txNote,
        }),
      });
      setAmount(0);
      setFee(0);
      setSimComm(0);
      setPaidAmt('');
      setCustPhone('');
      setCustName('');
      setTxNote('');
      flash('Transaction saved!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  const handleLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadCashPaid <= 0) return;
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
      setLoadCashPaid(0);
      setLoadReceived(0);
      setLoadFee(0);
      setLoadNote('');
      flash('Balance loaded successfully!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trAmt <= 0) return;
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
      setTrAmt(0);
      setTrFee(0);
      setTrNote('');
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
      flash('Balance reconciled!');
      loadData();
    } catch (ex: unknown) {
      flash(ex instanceof Error ? ex.message : 'Failed', true);
    }
  };

  // Live impact preview for Customer Transaction
  const selTxWallet = wallets.find((w) => String(w.id) === String(walletId));
  const selCashAcc = cashBank.find((c) => String(c.id) === String(cashAccId));
  const txWalletDelta = subType === 'cash_out' ? amount : -amount;
  const txExpectedCash = subType === 'cash_out' ? Math.max(0, amount - fee) : amount + fee;
  const txActualCash = paidAmt !== '' ? Number(paidAmt || 0) : txExpectedCash;
  const txCashDelta = subType === 'cash_out' ? -txActualCash : txActualCash;
  const txLowWarn =
    amount > 0 &&
    ((txWalletDelta < 0 && selTxWallet && amount > Number(selTxWallet.opening_balance || 0) + 0.01) ||
      (txCashDelta < 0 && selCashAcc && txActualCash > Number(selCashAcc.opening_balance || 0) + 0.01));

  // Selected card for Sell/Buy preview & stock guard
  const selCard = cards.find((c) => String(c.id) === String(selCardId));
  const cardSellOverStock = !editingCardTxId && cardTxMode === 'sell' && selCard && cardQty > selCard.stock_qty;

  // Ordered wallet options in New Entry dropdown (matching group on top)
  const orderedTxWallets =
    subType === 'recharge' ? [...simWallets, ...mfsWallets] : [...mfsWallets, ...simWallets];

  const hasHistoryFilters = Boolean(fFrom || fTo || fAcc || fType || fSearch || fDueOnly);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">Flexiload &amp; MFS</h1>
          <p className="text-xs text-slate-400 mt-0.5">Click any wallet below to start a quick transaction or load balance</p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowManageWallets(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
              <span>Manage Wallets</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#eceef5] text-xs font-semibold text-slate-600 transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')}>✕</button>
        </div>
      )}
      {err && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')}>✕</button>
        </div>
      )}
      {lastReversedTx && isAdmin && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
          <span>
            Reversed <b>TX #{lastReversedTx.id}</b> (৳{Number(lastReversedTx.amount).toFixed(2)} · {lastReversedTx.account_name}). Made a mistake?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openRestoreModal(lastReversedTx)}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
            >
              Undo Reverse...
            </button>
            <button type="button" onClick={() => setLastReversedTx(null)} className="text-amber-700 hover:text-amber-950 font-bold">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 4 Clean Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">MFS &amp; SIM Float</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {privacyMode ? '•••••' : `৳ ${Math.round(totalWalletFloat).toLocaleString()}`}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">{primaryCash?.name || 'Cash in Hand'}</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {privacyMode ? '•••••' : `৳ ${Math.round(Number(primaryCash?.opening_balance || 0)).toLocaleString()}`}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Today&apos;s Profit</div>
            <div className="text-2xl font-extrabold text-emerald-600 tabular-nums mt-0.5">
              {privacyMode ? '•••••' : `+৳ ${Number(summary?.profit || 0).toFixed(2)}`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFDueOnly((v) => !v)}
          className={`text-left bg-white rounded-2xl border p-5 flex items-center gap-3.5 transition-all shadow-[0_2px_10px_rgba(15,23,42,0.025)] ${
            fDueOnly ? 'border-amber-300 ring-2 ring-amber-500/15' : 'border-[#eef0f6] hover:border-amber-200'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Pending Dues</div>
            <div className="text-2xl font-extrabold text-amber-600 tabular-nums mt-0.5">
              ৳ {Number(summary?.total_due || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
        </button>
      </div>

      {/* Grouped Clickable Wallet Strip (MFS + Flexiload SIMs) */}
      {(wallets.length > 0 || hiddenWalletCount > 0) && (
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-4 space-y-3">
          {mfsWallets.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  MFS Wallets
                </span>
                {hiddenWalletCount > 0 && isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowManageWallets(true)}
                    className="text-[11px] font-semibold text-slate-400 hover:text-indigo-600 transition"
                  >
                    {hiddenWalletCount} hidden · Manage
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {mfsWallets.map((w) => {
                  const selected = String(w.id) === String(activeWalletId);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleWalletCardClick(w)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-all ${
                        selected
                          ? 'bg-indigo-50/70 border-indigo-300 ring-2 ring-indigo-500/10'
                          : 'bg-[#fafbfe] border-[#eef0f6] hover:border-indigo-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {w.image_data ? (
                          <img src={w.image_data} alt="" className="w-6 h-6 rounded-lg object-cover border border-[#eceef5] shrink-0" />
                        ) : (
                          <span className={`w-2 h-2 rounded-full shrink-0 ${getWalletDot(w.name)}`} />
                        )}
                        <span className="text-xs font-semibold text-slate-700 truncate">{w.name}</span>
                      </div>
                      <div className="text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                        {privacyMode ? '••••' : `৳ ${Number(w.opening_balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {simWallets.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Flexiload SIMs
                </span>
                {mfsWallets.length === 0 && hiddenWalletCount > 0 && isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowManageWallets(true)}
                    className="text-[11px] font-semibold text-slate-400 hover:text-indigo-600 transition"
                  >
                    {hiddenWalletCount} hidden · Manage
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {simWallets.map((w) => {
                  const selected = String(w.id) === String(activeWalletId);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleWalletCardClick(w)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-all ${
                        selected
                          ? 'bg-indigo-50/70 border-indigo-300 ring-2 ring-indigo-500/10'
                          : 'bg-[#fafbfe] border-[#eef0f6] hover:border-indigo-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex items-center gap-2 min-w-0">
                          {w.image_data ? (
                            <img src={w.image_data} alt="" className="w-6 h-6 rounded-lg object-cover border border-[#eceef5] shrink-0" />
                          ) : (
                            <span className={`w-2 h-2 rounded-full shrink-0 ${getWalletDot(w.name)}`} />
                          )}
                          <span className="text-xs font-semibold text-slate-700 truncate">{w.name}</span>
                        </span>
                        {w.cost_ratio && w.cost_ratio !== 1 && (
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {((1 - Number(w.cost_ratio)) * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div className="text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                        {privacyMode ? '••••' : `৳ ${Number(w.opening_balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {wallets.length === 0 && hiddenWalletCount > 0 && (
            <div className="text-center py-3 text-xs text-slate-400">
              All {hiddenWalletCount} wallets are currently hidden.{' '}
              {isAdmin && (
                <button type="button" onClick={() => setShowManageWallets(true)} className="text-indigo-600 font-semibold hover:underline">
                  Manage Wallets
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Action Workspace */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 space-y-4">
        <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-1 gap-0.5">
          {[
            { id: 'tx', label: 'New Entry' },
            { id: 'load', label: 'Load Balance' },
            { id: 'cards', label: 'Cards' },
            { id: 'transfer', label: 'Transfer' },
            { id: 'reconcile', label: 'Reconcile' },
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

        {/* TAB 1: NEW ENTRY (Customer Transaction) */}
        {tab === 'tx' && (
          <form onSubmit={handleTx} className="space-y-4">
            {/* 4 Simple Mode Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'recharge', label: 'Mobile Recharge', hint: 'SIM → Customer' },
                { id: 'cash_in', label: 'MFS Cash-In', hint: 'Cash In · Wallet Out' },
                { id: 'cash_out', label: 'MFS Cash-Out', hint: 'Wallet In · Cash Out' },
                { id: 'bill_pay', label: 'Bill Pay', hint: 'Electric / Internet' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => selectSubType(m.id as typeof subType)}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                    subType === m.id
                      ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                      : 'bg-[#fafbfe] border-[#eef0f6] text-slate-600 hover:bg-white'
                  }`}
                >
                  <div className="text-xs font-bold">{m.label}</div>
                  <div className="text-[10.5px] opacity-70 mt-0.5">{m.hint}</div>
                </button>
              ))}
            </div>

            {/* Row 1: Core Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Wallet / SIM *</label>
                <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className={inputCls}>
                  {orderedTxWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} (৳{Number(w.opening_balance || 0).toFixed(0)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                  <span>Amount (৳) *</span>
                  <span className="flex gap-1">
                    {[50, 100, 500, 1000].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setAmount(q)}
                        className="px-1.5 py-0.2 rounded bg-slate-100 hover:bg-indigo-100 hover:text-indigo-700 text-[10px] font-semibold text-slate-500"
                      >
                        {q}
                      </button>
                    ))}
                  </span>
                </label>
                <NumInput min={0} value={amount} onChange={setAmount} className={`${inputCls} font-bold`} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {subType === 'cash_out' ? 'Cash-Out Charge / Fee (৳)' : 'Service Fee / Comm (৳)'}
                </label>
                <NumInput min={0} value={fee} onChange={setFee} className={inputCls} />
              </div>
              {subType === 'recharge' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">SIM Cashback (Optional)</label>
                  <NumInput min={0} value={simComm} onChange={setSimComm} className={inputCls} />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date &amp; Cash Account</label>
                  <div className="flex gap-1.5">
                    <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className={compactInputCls} />
                    <select value={cashAccId} onChange={(e) => setCashAccId(e.target.value)} className={compactInputCls}>
                      {cashBank.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Row 2: Optional Customer / Partial Payment */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {subType === 'cash_out' ? 'Cash Given (blank = full)' : 'Cash Received (blank = full)'}
                </label>
                <input
                  type="text"
                  placeholder={amount > 0 ? `Full (৳${txExpectedCash.toFixed(0)})` : 'Full amount'}
                  value={paidAmt}
                  onChange={(e) => setPaidAmt(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer Phone</label>
                <input type="text" placeholder="01XXXXXXXXX" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer Name (if Due)</label>
                <input type="text" placeholder="Optional" value={custName} onChange={(e) => setCustName(e.target.value)} className={inputCls} />
              </div>
              {subType === 'recharge' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date &amp; Cash Account</label>
                  <div className="flex gap-1.5">
                    <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className={compactInputCls} />
                    <select value={cashAccId} onChange={(e) => setCashAccId(e.target.value)} className={compactInputCls}>
                      {cashBank.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
                  <input type="text" placeholder="Optional note..." value={txNote} onChange={(e) => setTxNote(e.target.value)} className={inputCls} />
                </div>
              )}
            </div>

            {/* Live Impact Bar + Save */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#f1f3f9]">
              <div className="text-xs tabular-nums">
                {amount > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${txWalletDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                      {selTxWallet?.name || 'Wallet'}: {txWalletDelta >= 0 ? '+' : '−'}৳{Math.abs(txWalletDelta).toFixed(2)}
                    </span>
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${txCashDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {selCashAcc?.name || 'Cash'}: {txCashDelta >= 0 ? '+' : '−'}৳{Math.abs(txCashDelta).toFixed(2)}
                    </span>
                    {txLowWarn && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Low balance
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-slate-400">Enter an amount to preview live wallet &amp; cash impact.</span>
                )}
              </div>
              <button
                type="submit"
                disabled={amount <= 0}
                className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 transition"
              >
                Save Transaction
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: LOAD BALANCE */}
        {tab === 'load' && (
          <form onSubmit={handleLoad} className="space-y-4">
            <div className="inline-flex rounded-xl bg-[#f4f5fb] p-1 gap-0.5">
              <button
                type="button"
                onClick={() => setLoadType('sim_load')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  loadType === 'sim_load' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                }`}
              >
                Flexiload SIM (with Bonus)
              </button>
              <button
                type="button"
                onClick={() => setLoadType('mfs_load')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  loadType === 'mfs_load' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                }`}
              >
                MFS Wallet (with Charge)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Target Wallet</label>
                <select value={loadWalletId} onChange={(e) => setLoadWalletId(e.target.value)} className={inputCls}>
                  {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Paid From</label>
                <select value={loadSourceId} onChange={(e) => setLoadSourceId(e.target.value)} className={inputCls}>
                  {cashBank.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cash Paid (৳) *</label>
                <NumInput min={0} value={loadCashPaid} onChange={setLoadCashPaid} className={`${inputCls} font-bold`} />
              </div>
              {loadType === 'sim_load' ? (
                <div>
                  <label className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                    <span>Received in SIM (৳) *</span>
                    {loadCashPaid > 0 && (
                      <button
                        type="button"
                        onClick={() => setLoadReceived(+(loadCashPaid * 1.03).toFixed(2))}
                        className="text-[10px] font-semibold text-indigo-600 hover:underline"
                      >
                        +3%
                      </button>
                    )}
                  </label>
                  <NumInput min={0} value={loadReceived} onChange={setLoadReceived} className={`${inputCls} font-bold`} />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Load Charge / Fee (৳)</label>
                  <NumInput min={0} value={loadFee} onChange={setLoadFee} className={inputCls} />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
                <input type="text" placeholder="Optional..." value={loadNote} onChange={(e) => setLoadNote(e.target.value)} className={inputCls} />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={loadCashPaid <= 0}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold shadow-sm transition"
                >
                  Load Balance
                </button>
              </div>
            </div>

            {loadCashPaid > 0 && (
              <div className="text-xs text-slate-600 bg-[#f8f9fc] rounded-xl border border-[#eceef5] px-3.5 py-2 tabular-nums">
                {loadType === 'sim_load' ? (
                  loadReceived >= loadCashPaid ? (
                    <span>
                      SIM Bonus:{' '}
                      <b className="text-emerald-600">
                        +৳{(loadReceived - loadCashPaid).toFixed(2)} ({loadCashPaid > 0 ? (((loadReceived - loadCashPaid) / loadCashPaid) * 100).toFixed(2) : '0'}%)
                      </b>
                      {loadReceived > 0 && ` · Cost Ratio: ${(loadCashPaid / loadReceived).toFixed(4)}`}
                    </span>
                  ) : (
                    <span className="text-slate-400">Enter Received in SIM (usually higher than Cash Paid).</span>
                  )
                ) : (
                  <span>
                    Net Added to Wallet: <b className="text-emerald-600">৳{Math.max(0, loadCashPaid - loadFee).toFixed(2)}</b>
                    {loadFee > 0 && <span className="text-rose-500"> · Load Charge: ৳{loadFee.toFixed(2)}</span>}
                  </span>
                )}
              </div>
            )}
          </form>
        )}

        {/* TAB 3: RECHARGE / MINUTE CARDS */}
        {tab === 'cards' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-500">
                Click any card tile to select it for fast Sell or Buy.
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCardId(null);
                  setEditingCardSoldQty(0);
                  setCardName('');
                  setCardInitQty(0);
                  setCardInitPaid(0);
                  setShowAddCard((p) => !p);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-600 text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5" /> {showAddCard ? 'Close Form' : 'New Card Type'}
              </button>
            </div>

            {/* Collapsible Add / Edit Card Form */}
            {(showAddCard || editingCardId !== null) && (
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
                      flash('Card added & recorded in Buy History!');
                    }
                    setEditingCardId(null);
                    setEditingCardSoldQty(0);
                    setShowAddCard(false);
                    setCardName('');
                    setCardInitQty(0);
                    setCardInitPaid(0);
                    loadData();
                  } catch (ex: unknown) {
                    flash(ex instanceof Error ? ex.message : 'Failed to save card', true);
                  }
                }}
                className="space-y-3 p-4 rounded-xl bg-[#f8f9fc] border border-[#eceef5]"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    {editingCardId
                      ? `Edit Card #${editingCardId} (${cardOp} · ${cardName})${editingCardSoldQty > 0 ? ` — ${editingCardSoldQty} pcs sold` : ''}`
                      : 'Add New Recharge / Minute Card'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCardId(null);
                      setEditingCardSoldQty(0);
                      setShowAddCard(false);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:bg-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Buy Date</label>
                    <input type="date" value={cardDate} onChange={(e) => setCardDate(e.target.value)} className={compactInputCls} />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Operator</label>
                    <select value={cardOp} onChange={(e) => setCardOp(e.target.value)} className={compactInputCls}>
                      {['GP', 'BL', 'Robi', 'Circle', 'Teletalk'].map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Type</label>
                    <select value={cardType} onChange={(e) => setCardType(e.target.value)} className={compactInputCls}>
                      {['Minute', 'Internet', 'Recharge'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Card Name / Offer *</label>
                    <input type="text" required placeholder="e.g. 29 for 45 min" value={cardName} onChange={(e) => setCardName(e.target.value)} className={compactInputCls} />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Face ৳</label>
                    <NumInput min={1} value={cardFace} onChange={setCardFace} className={compactInputCls} />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                      {editingCardId ? 'Total Bought' : 'Init Qty'}
                    </label>
                    <NumInput min={editingCardSoldQty} value={cardInitQty} onChange={setCardInitQty} className={compactInputCls} />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Total Paid ৳</label>
                    <NumInput min={0} value={cardInitPaid} onChange={setCardInitPaid} className={compactInputCls} />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="px-4 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold">
                    {editingCardId ? 'Save Update' : 'Save Card'}
                  </button>
                </div>
              </form>
            )}

            {/* Clickable Card Stock Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {cards.map((c) => {
                const isSelected = String(c.id) === String(selCardId);
                const openEditCard = (e: React.MouseEvent) => {
                  e.stopPropagation();
                  const sold = Number(c.sold_qty || 0);
                  const boughtQty = Number(c.buy_tx_count || 0) > 0 ? Number(c.total_bought_qty || 0) : c.stock_qty + sold;
                  const boughtCost =
                    Number(c.buy_tx_count || 0) > 0
                      ? Number(c.total_bought_cost || 0)
                      : +(boughtQty * Number(c.avg_cost || 0)).toFixed(2);
                  setEditingCardId(c.id);
                  setEditingCardSoldQty(sold);
                  setShowAddCard(true);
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
                    onClick={() => {
                      if (!editingCardTxId) {
                        setSelCardId(String(c.id));
                        setCardPrice(c.face_value);
                      }
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                      c.missing_buy_record
                        ? 'border-amber-300 bg-amber-50/40'
                        : isSelected
                        ? 'border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-500/10'
                        : 'border-[#eef0f6] bg-[#fafbfe] hover:bg-white hover:border-indigo-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-slate-700">
                        <span className={`w-2 h-2 rounded-full ${getWalletDot(c.operator)}`} />
                        {c.operator} · {c.card_type}
                      </span>
                      <button type="button" onClick={openEditCard} className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50" title="Edit Card">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="font-semibold text-slate-800 text-xs mt-1">{c.name} (৳{c.face_value})</div>
                    <div className="mt-2 flex items-baseline justify-between tabular-nums">
                      <span className={`text-base font-extrabold ${c.stock_qty <= 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                        {c.stock_qty} pcs
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Avg: ৳{Number(c.avg_cost || 0).toFixed(2)}
                      </span>
                    </div>
                    {c.missing_buy_record && (
                      <button
                        type="button"
                        onClick={openEditCard}
                        className="mt-2 w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-semibold"
                      >
                        <AlertTriangle className="w-3 h-3" /> Missing Buy Record
                      </button>
                    )}
                  </div>
                );
              })}
              {cards.length === 0 && (
                <div className="col-span-full text-center py-6 text-xs text-slate-400">
                  No cards yet. Click <b>+ New Card Type</b> to add one.
                </div>
              )}
            </div>

            {/* Clean Sell / Buy Card Bar */}
            {cards.length > 0 && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (cardSellOverStock) return;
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
                    setCardQty(1);
                    setCardTotalPaid(0);
                    setCardCust('');
                    loadData();
                  } catch (ex: unknown) {
                    flash(ex instanceof Error ? ex.message : 'Failed', true);
                  }
                }}
                className="p-4 rounded-xl bg-[#f8f9fc] border border-[#eceef5] space-y-3"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Action</label>
                    <select value={cardTxMode} onChange={(e) => setCardTxMode(e.target.value as 'sell' | 'buy')} disabled={!!editingCardTxId} className={`${compactInputCls} font-bold`}>
                      <option value="sell">Sell Card</option>
                      <option value="buy">Buy Card</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Card</label>
                    <select
                      value={selCardId}
                      disabled={!!editingCardTxId}
                      onChange={(e) => {
                        setSelCardId(e.target.value);
                        const found = cards.find((x) => x.id === Number(e.target.value));
                        if (found) setCardPrice(found.face_value);
                      }}
                      className={compactInputCls}
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.operator} - {c.name} (#{c.id} · {c.stock_qty} pcs)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Qty</label>
                    <NumInput min={1} value={cardQty} onChange={setCardQty} className={`${compactInputCls} ${cardSellOverStock ? 'border-rose-400 text-rose-600 font-bold' : ''}`} />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                      {cardTxMode === 'sell' ? 'Sell Price / pc (৳)' : 'Total Paid (৳)'}
                    </label>
                    {cardTxMode === 'sell' ? (
                      <NumInput min={0} value={cardPrice} onChange={setCardPrice} className={compactInputCls} />
                    ) : (
                      <NumInput min={0} value={cardTotalPaid} onChange={setCardTotalPaid} className={compactInputCls} />
                    )}
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Date &amp; Acc</label>
                    <div className="flex gap-1">
                      <input type="date" value={cardDate} onChange={(e) => setCardDate(e.target.value)} className={compactInputCls} />
                      <select value={cardAccId} onChange={(e) => setCardAccId(e.target.value)} className={compactInputCls}>
                        {cashBank.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="submit"
                      disabled={Boolean(cardSellOverStock)}
                      className="flex-1 px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1"
                    >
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
                        className="px-2 py-1.5 rounded-xl border border-[#eceef5] bg-white text-xs text-slate-500"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
                {cardSellOverStock && selCard && (
                  <div className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Only {selCard.stock_qty} pcs in stock for {selCard.operator} {selCard.name}.
                  </div>
                )}
              </form>
            )}

            {/* Card History Table */}
            <div className="border border-[#eef0f6] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Card</th>
                    <th className="px-3 py-2.5">Account</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Unit ৳</th>
                    <th className="px-3 py-2.5 text-right">Total ৳</th>
                    <th className="px-3 py-2.5 text-right">Profit ৳</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa]">
                  {cardTxs.slice((cardPage - 1) * cardPerPage, cardPage * cardPerPage).map((ct) => (
                    <tr key={ct.id} className="hover:bg-[#f8f9fc]">
                      <td className="px-3 py-2 text-slate-500">{ct.date}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${ct.tx_type === 'sell' ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {ct.tx_type}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">{ct.operator} - {ct.card_name} (#{ct.card_id})</td>
                      <td className="px-3 py-2 text-slate-500">{ct.account_name || 'Cash in Hand'}</td>
                      <td className="px-3 py-2 text-right font-semibold">{ct.qty}</td>
                      <td className="px-3 py-2 text-right text-slate-600">৳ {Number(ct.unit_price).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">৳ {Number(ct.total_amount).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-emerald-600 font-bold">
                        {privacyMode ? '•••' : `৳ ${Number(ct.profit_amount).toFixed(2)}`}
                      </td>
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
                          className="p-1 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg"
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
                          className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {cardTxs.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-6 text-center text-slate-400">No card transactions yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {cardTxs.length > 0 && (
                <div className="px-3.5 py-2.5 bg-[#f8f9fc] border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <div className="flex items-center gap-2">
                    <span>Rows</span>
                    <select
                      value={cardPerPage}
                      onChange={(e) => { setCardPerPage(Number(e.target.value)); setCardPage(1); }}
                      className="px-2 py-0.5 rounded-lg bg-white border border-[#eceef5] text-xs font-medium text-slate-700"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                    <span>
                      {(cardPage - 1) * cardPerPage + 1}–{Math.min(cardPage * cardPerPage, cardTxs.length)} of {cardTxs.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={cardPage <= 1}
                      onClick={() => setCardPage((p) => p - 1)}
                      className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold"
                    >
                      Prev
                    </button>
                    <span className="px-1.5 font-semibold text-slate-700">
                      {cardPage} / {Math.max(1, Math.ceil(cardTxs.length / cardPerPage))}
                    </span>
                    <button
                      type="button"
                      disabled={cardPage >= Math.ceil(cardTxs.length / cardPerPage)}
                      onClick={() => setCardPage((p) => p + 1)}
                      className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: INTERNAL TRANSFER */}
        {tab === 'transfer' && (
          <form onSubmit={handleTransfer} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">From Account</label>
              <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)} className={inputCls}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} (৳{Number(a.opening_balance || 0).toFixed(0)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">To Account</label>
              <select value={trTo} onChange={(e) => setTrTo(e.target.value)} className={inputCls}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Amount (৳) *</label>
              <NumInput min={0} value={trAmt} onChange={setTrAmt} className={`${inputCls} font-bold`} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Transfer Fee (৳)</label>
              <NumInput min={0} value={trFee} onChange={setTrFee} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
              <input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <button
                type="submit"
                disabled={trAmt <= 0}
                className="w-full py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
              </button>
            </div>
          </form>
        )}

        {/* TAB 5: RECONCILE */}
        {tab === 'reconcile' && (() => {
          const selRec = accounts.find((a) => String(a.id) === String(recAccId));
          const sysBal = Number(selRec?.opening_balance || 0);
          const diff = recActual - sysBal;
          return (
            <form onSubmit={handleReconcile} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Account / Wallet</label>
                  <select value={recAccId} onChange={(e) => setRecAccId(e.target.value)} className={inputCls}>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} (Sys: ৳{Number(a.opening_balance || 0).toFixed(2)})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Actual Balance (৳) *</label>
                  <NumInput min={0} value={recActual} onChange={setRecActual} className={`${inputCls} font-bold`} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Reason *</label>
                  <input type="text" required value={recReason} onChange={(e) => setRecReason(e.target.value)} placeholder="e.g. Checked on SIM" className={inputCls} />
                </div>
                <div>
                  <button type="submit" className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold">
                    Adjust &amp; Reconcile
                  </button>
                </div>
              </div>
              {selRec && (
                <div className="text-xs text-slate-500 bg-[#f8f9fc] rounded-xl border border-[#eceef5] px-3.5 py-2 tabular-nums">
                  System: <b className="text-slate-800">৳{sysBal.toFixed(2)}</b> → Actual: <b className="text-slate-800">৳{recActual.toFixed(2)}</b> · Difference:{' '}
                  <b className={diff >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                    {diff >= 0 ? '+' : '−'}৳{Math.abs(diff).toFixed(2)}
                  </b>
                </div>
              )}
            </form>
          );
        })()}
      </div>

      {/* Transaction History */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="p-4 border-b border-[#f1f3f9] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">Transaction History</div>
            <div className="inline-flex rounded-xl bg-[#f4f5fb] p-0.5 text-[11px] font-semibold">
              {[
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7D' },
                { id: 'month', label: 'Month' },
                { id: 'all', label: 'All' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyDatePreset(p.id as typeof datePreset)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    datePreset === p.id ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search customer, phone, wallet, note..."
                value={fSearch}
                onChange={(e) => setFSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400"
              />
            </div>
            <select value={fAcc} onChange={(e) => setFAcc(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700">
              <option value="">All Wallets</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select value={fType} onChange={(e) => setFType(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700">
              <option value="">All Types</option>
              <option value="recharge">Recharge</option>
              <option value="cash_in">Cash-In</option>
              <option value="cash_out">Cash-Out</option>
              <option value="bill_pay">Bill Pay</option>
              <option value="sim_load">SIM Load</option>
              <option value="mfs_load">MFS Load</option>
              <option value="transfer">Transfer</option>
            </select>
            <button
              type="button"
              onClick={() => setFDueOnly((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                fDueOnly ? 'bg-amber-50 border-amber-300 text-amber-700' : 'bg-[#f8f9fc] border-[#eceef5] text-slate-600 hover:bg-white'
              }`}
            >
              Due Only
            </button>
            {reversedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowReversedRows((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  showReversedRows ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-[#f8f9fc] border-[#eceef5] text-slate-500 hover:bg-white'
                }`}
              >
                {showReversedRows ? `Showing Reversed (${reversedCount})` : `Show Reversed (${reversedCount})`}
              </button>
            )}
            {(hasHistoryFilters || showReversedRows) && (
              <button
                type="button"
                onClick={() => {
                  setDatePreset('all');
                  setFFrom('');
                  setFTo('');
                  setFAcc('');
                  setFType('');
                  setFSearch('');
                  setFDueOnly(false);
                  setShowReversedRows(false);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left tabular-nums">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Wallet</th>
                <th className="px-3 py-3">Customer / Note</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-3 py-3 text-right">Fee</th>
                <th className="px-3 py-3 text-right">Profit</th>
                <th className="px-3 py-3 text-right">Due</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa]">
              {filteredTxs.slice((txPage - 1) * txPerPage, txPage * txPerPage).map((t) => {
                const badge = formatTypeLabel(t.sub_type, t.tx_type);
                return (
                  <tr key={t.id} className={`hover:bg-[#f8f9fc] transition-colors ${t.status === 'reversed' ? 'opacity-45 line-through' : ''}`}>
                    <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{t.date}</td>
                    <td className="px-3 py-2.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{t.account_name}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 max-w-[200px] truncate" title={t.note || ''}>
                      {t.customer_name || t.customer_phone || t.note || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-900">৳ {Number(t.amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-500">
                      {Number(t.fee_amount || 0) > 0 ? `৳ ${Number(t.fee_amount).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-600 font-semibold">
                      {privacyMode ? '•••' : Number(t.profit_amount || 0) !== 0 ? `৳ ${Number(t.profit_amount).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-rose-600 font-bold">
                      {t.due_amount > 0 ? `৳ ${Number(t.due_amount).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openViewTx(t)}
                        title="View Details / Reverse"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {t.due_amount > 0 && t.status === 'completed' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Collect ৳${Number(t.due_amount).toFixed(2)} pending due?`)) return;
                            await api(`/api/mobile/tx/${t.id}/collect-due`, { method: 'POST', body: JSON.stringify({ amount: t.due_amount }) });
                            flash('Due collected!');
                            loadData();
                          }}
                          title="Collect Due"
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {t.status === 'completed' && t.sub_type !== 'reversal' && t.sub_type !== 'transfer' && (
                        <button
                          type="button"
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
                          className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {t.status === 'reversed' && isAdmin && (
                        <button
                          type="button"
                          onClick={() => openRestoreModal(t)}
                          title="Restore this reversed transaction"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold transition"
                        >
                          <RotateCcw className="w-3 h-3" /> Restore
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredTxs.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-400">
                    No transactions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Pagination + Summary Footer */}
        {filteredTxs.length > 0 && (() => {
          const totalPages = Math.max(1, Math.ceil(filteredTxs.length / txPerPage));
          const safePage = Math.min(txPage, totalPages);
          return (
            <div className="px-4 py-3 bg-[#f8f9fc] border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-2.5 text-slate-500">
                <span>Rows</span>
                <select
                  value={txPerPage}
                  onChange={(e) => { setTxPerPage(Number(e.target.value)); setTxPage(1); }}
                  className="px-2 py-1 rounded-lg bg-white border border-[#eceef5] text-xs font-medium text-slate-700"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span>
                  Showing <b className="text-slate-800">{(safePage - 1) * txPerPage + 1}–{Math.min(safePage * txPerPage, filteredTxs.length)}</b> of <b className="text-slate-800">{filteredTxs.length}</b>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <span className="text-slate-600">Total: <b className="text-slate-900">৳ {historyTotals.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></span>
                <span className="text-slate-600">
                  Profit: <b className="text-emerald-600">{privacyMode ? '••••' : `৳ ${historyTotals.profit.toFixed(2)}`}</b>
                </span>
                {historyTotals.due > 0 && (
                  <span className="text-slate-600">Due: <b className="text-rose-600">৳ {historyTotals.due.toFixed(2)}</b></span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold text-slate-600"
                >
                  Prev
                </button>
                <span className="px-2 font-semibold text-slate-700">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setTxPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold text-slate-600"
                >
                  Next
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Manage Wallets Modal (Add, Edit Name, Upload Logo, Hide/Show) */}
      {showManageWallets && isAdmin && (
        <div
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => {
            setShowManageWallets(false);
            setEditingWallet(null);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-[#eef0f6] max-w-2xl w-full p-6 space-y-5 shadow-2xl max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Manage MFS &amp; Flexiload Wallets</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Add new wallets, rename, upload custom logos, or hide ones you don&apos;t currently use
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowManageWallets(false);
                  setEditingWallet(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Add New Wallet Form */}
            <form onSubmit={handleAddWallet} className="p-3.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4">
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">New Wallet / SIM Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Upay, Airtel SIM"
                  value={newWallet.name}
                  onChange={(e) => setNewWallet({ ...newWallet, name: e.target.value })}
                  className={compactInputCls}
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Group</label>
                <select
                  value={newWallet.wallet_group}
                  onChange={(e) => setNewWallet({ ...newWallet, wallet_group: e.target.value as 'mfs' | 'sim' })}
                  className={compactInputCls}
                >
                  <option value="mfs">MFS Wallet</option>
                  <option value="sim">Flexiload SIM</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">Logo (Optional)</label>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#eceef5] hover:border-indigo-300 text-xs font-medium text-slate-600 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{newWallet.image_data ? 'Change' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const dataUrl = await compressImageFile(f, 160, 0.8);
                        setNewWallet((p) => ({ ...p, image_data: dataUrl }));
                      }}
                    />
                  </label>
                  {newWallet.image_data && (
                    <img src={newWallet.image_data} alt="" className="w-7 h-7 rounded-lg object-cover border border-[#eceef5]" />
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={walletSaving}
                  className="w-full py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-bold"
                >
                  + Add
                </button>
              </div>
            </form>

            {/* Existing Wallets List */}
            <div className="overflow-y-auto flex-1 border border-[#eef0f6] rounded-xl divide-y divide-[#f5f6fa]">
              {allManageableWallets.map((w) => {
                const isHidden = w.is_active === 0;
                const isEditingThis = editingWallet?.id === w.id;
                const grp: 'mfs' | 'sim' = isSimWallet(w) ? 'sim' : 'mfs';

                if (isEditingThis) {
                  return (
                    <form key={w.id} onSubmit={handleSaveWalletEdit} className="p-3 bg-indigo-50/40 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          value={editingWallet.name}
                          onChange={(e) => setEditingWallet({ ...editingWallet, name: e.target.value })}
                          className={compactInputCls}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          value={editingWallet.wallet_group}
                          onChange={(e) => setEditingWallet({ ...editingWallet, wallet_group: e.target.value as 'mfs' | 'sim' })}
                          className={compactInputCls}
                        >
                          <option value="mfs">MFS Wallet</option>
                          <option value="sim">Flexiload SIM</option>
                        </select>
                      </div>
                      <div className="sm:col-span-3 flex items-center gap-1.5">
                        <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#eceef5] text-xs font-medium text-slate-600 cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Logo</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              const dataUrl = await compressImageFile(f, 160, 0.8);
                              setEditingWallet((p) => (p ? { ...p, image_data: dataUrl } : p));
                            }}
                          />
                        </label>
                        {editingWallet.image_data && (
                          <>
                            <img src={editingWallet.image_data} alt="" className="w-7 h-7 rounded-lg object-cover border border-[#eceef5]" />
                            <button
                              type="button"
                              onClick={() => setEditingWallet({ ...editingWallet, image_data: '' })}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                      <div className="sm:col-span-2 flex justify-end gap-1">
                        <button type="submit" disabled={walletSaving} className="px-2.5 py-1 rounded-lg bg-indigo-500 text-white text-xs font-semibold">
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingWallet(null)} className="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-200">
                          ✕
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div key={w.id} className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${isHidden ? 'bg-slate-50/70 opacity-65' : 'hover:bg-[#f8f9fc]'}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      {w.image_data ? (
                        <img src={w.image_data} alt="" className="w-8 h-8 rounded-lg object-cover border border-[#eceef5] shrink-0" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-[#f4f5fb] flex items-center justify-center shrink-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${getWalletDot(w.name)}`} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800 truncate">{w.name}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold uppercase">
                            {grp === 'sim' ? 'SIM' : 'MFS'}
                          </span>
                          {isHidden && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                              Hidden
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Balance: ৳ {Number(w.opening_balance || 0).toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingWallet({
                            id: w.id,
                            name: w.name,
                            wallet_group: grp,
                            image_data: w.image_data || '',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1"
                      >
                        <Edit2 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleWalletVisible(w)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                          isHidden
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-700'
                        }`}
                      >
                        {isHidden ? <><Eye className="w-3 h-3" /> Show</> : <><EyeOff className="w-3 h-3" /> Hide</>}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Edit Transaction Modal */}
      {editTx && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => setEditTx(null)}>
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
            className="bg-white rounded-2xl border border-[#eef0f6] max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <div className="font-bold text-slate-900">Edit Transaction #{editTx.id}</div>
              <button type="button" onClick={() => setEditTx(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                <input type="date" value={editTx.date} onChange={(e) => setEditTx({ ...editTx, date: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {editTx.sub_type === 'sim_load' || editTx.sub_type === 'mfs_load' ? 'Received in Wallet (৳)' : 'Amount (৳)'}
                </label>
                <NumInput min={0} value={editTx.amount} onChange={(v) => setEditTx({ ...editTx, amount: v })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Fee / Comm (৳)</label>
                <NumInput min={0} value={editTx.fee_amount} onChange={(v) => setEditTx({ ...editTx, fee_amount: v })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {editTx.sub_type === 'sim_load' || editTx.sub_type === 'mfs_load' ? 'Cash Paid (৳)' : 'Cash Paid / Recv (৳)'}
                </label>
                <NumInput min={0} value={editTx.paid_amount} onChange={(v) => setEditTx({ ...editTx, paid_amount: v })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer Name</label>
                <input type="text" value={editTx.customer_name || ''} onChange={(e) => setEditTx({ ...editTx, customer_name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone</label>
                <input type="text" value={editTx.customer_phone || ''} onChange={(e) => setEditTx({ ...editTx, customer_phone: e.target.value })} className={inputCls} />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Note</label>
                <input type="text" value={editTx.note || ''} onChange={(e) => setEditTx({ ...editTx, note: e.target.value })} className={inputCls} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f1f3f9]">
              {(isAdmin || user?.role === 'accounts') && editTx.status === 'completed' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = editTx;
                    setEditTx(null);
                    setViewTx(target);
                    setShowReversePanel(true);
                    setReverseReason(REVERSE_REASONS[0]);
                    setReverseNote('');
                    setReverseConfirmText('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reverse Entry...
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditTx(null)} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold">Update</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* View Transaction Modal (with Protected Reverse Inside) */}
      {viewTx && (() => {
        const isOldRecord = viewTx.date < today;
        const canReverseHere = (isAdmin || user?.role === 'accounts') && viewTx.status === 'completed' && viewTx.sub_type !== 'reversal';
        const reverseUnlocked = !isOldRecord || reverseConfirmText.trim().toUpperCase() === 'CONFIRM';
        return (
          <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => setViewTx(null)}>
            <div className="bg-white rounded-2xl border border-[#eef0f6] max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
                <div className="font-bold text-slate-900">Transaction #{viewTx.id}</div>
                <button type="button" onClick={() => setViewTx(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-y-2 text-xs tabular-nums">
                <div className="text-slate-400">Date</div><div className="font-semibold text-slate-800">{viewTx.date}</div>
                <div className="text-slate-400">Type</div><div className="font-semibold text-slate-800 uppercase">{viewTx.sub_type || viewTx.tx_type}</div>
                <div className="text-slate-400">Wallet</div><div className="font-semibold text-slate-800">{viewTx.account_name}</div>
                <div className="text-slate-400">Status</div>
                <div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${viewTx.status === 'reversed' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                    {viewTx.status}
                  </span>
                </div>
                <div className="text-slate-400">Amount</div><div className="font-bold text-slate-900">৳ {Number(viewTx.amount || 0).toFixed(2)}</div>
                <div className="text-slate-400">Cash Paid / Recv</div><div className="font-semibold text-slate-800">৳ {Number(viewTx.cash_amount || 0).toFixed(2)}</div>
                <div className="text-slate-400">Fee / Comm</div><div className="font-semibold text-slate-800">৳ {Number(viewTx.fee_amount || 0).toFixed(2)}</div>
                <div className="text-slate-400">Profit</div><div className="font-bold text-emerald-600">{privacyMode ? '••••' : `৳ ${Number(viewTx.profit_amount || 0).toFixed(2)}`}</div>
                <div className="text-slate-400">Due</div><div className="font-bold text-rose-600">৳ {Number(viewTx.due_amount || 0).toFixed(2)}</div>
                {viewTx.customer_name && <><div className="text-slate-400">Customer</div><div className="font-semibold text-slate-800">{viewTx.customer_name}</div></>}
                {viewTx.customer_phone && <><div className="text-slate-400">Phone</div><div className="font-semibold text-slate-800">{viewTx.customer_phone}</div></>}
                {viewTx.note && <><div className="text-slate-400">Note</div><div className="font-semibold text-slate-800">{viewTx.note}</div></>}
              </div>

              {viewTx.status === 'reversed' && isAdmin && (
                <div className="pt-3 border-t border-[#f1f3f9] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewTx;
                      setViewTx(null);
                      openRestoreModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore Transaction...
                  </button>
                </div>
              )}

              {canReverseHere && (
                <div className="pt-3 border-t border-[#f1f3f9] space-y-3">
                  {!showReversePanel ? (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">Wrong entry? Prefer Edit, or reverse safely.</span>
                      <button
                        type="button"
                        onClick={() => setShowReversePanel(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reverse Transaction
                      </button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-800">Reverse Transaction #{viewTx.id}</span>
                        <button type="button" onClick={() => setShowReversePanel(false)} className="text-xs text-rose-600 hover:underline">Cancel</button>
                      </div>

                      {isOldRecord && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <b>Past-date record ({viewTx.date}):</b> Reversing this will recalculate Cash Book balances from {viewTx.date} onward.
                          </span>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-semibold text-rose-900 mb-1">Reason *</label>
                        <select
                          value={reverseReason}
                          onChange={(e) => setReverseReason(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-medium text-slate-800"
                        >
                          {REVERSE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-rose-900 mb-1">Note (Optional)</label>
                        <input
                          type="text"
                          placeholder="Short explanation..."
                          value={reverseNote}
                          onChange={(e) => setReverseNote(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-xs text-slate-800"
                        />
                      </div>

                      {isOldRecord && (
                        <div>
                          <label className="block text-[11px] font-semibold text-rose-900 mb-1">
                            Type <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-200">CONFIRM</span> to unlock *
                          </label>
                          <input
                            type="text"
                            placeholder="Type CONFIRM"
                            value={reverseConfirmText}
                            onChange={(e) => setReverseConfirmText(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-xs font-mono font-bold text-rose-700"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!reverseUnlocked || reverseBusy}
                        onClick={handleConfirmReverse}
                        className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                      >
                        {reverseBusy ? 'Reversing...' : 'Confirm Reverse'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Safe Restore Confirmation Modal (Used by BOTH Undo Banner & Show Reversed Restore) */}
      {restoreTarget && (() => {
        const isOldRecord = restoreTarget.date < today;
        const restoreUnlocked = !isOldRecord || restoreConfirmText.trim().toUpperCase() === 'CONFIRM';
        const badge = formatTypeLabel(restoreTarget.sub_type, restoreTarget.tx_type);
        return (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" onClick={() => setRestoreTarget(null)}>
            <div className="bg-white rounded-2xl border border-[#eef0f6] max-w-md w-full p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between border-b border-[#f1f3f9] pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Confirm Restore Transaction</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Double-check details before bringing this entry back</p>
                </div>
                <button type="button" onClick={() => setRestoreTarget(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#f8f9fc] border border-[#eceef5] p-3.5 grid grid-cols-2 gap-y-1.5 text-xs tabular-nums">
                <div className="text-slate-400">Transaction</div><div className="font-bold text-slate-800">#{restoreTarget.id} · {badge.label}</div>
                <div className="text-slate-400">Date</div><div className="font-semibold text-slate-800">{restoreTarget.date}</div>
                <div className="text-slate-400">Wallet</div><div className="font-semibold text-slate-800">{restoreTarget.account_name}</div>
                <div className="text-slate-400">Amount</div><div className="font-bold text-slate-900">৳ {Number(restoreTarget.amount || 0).toFixed(2)}</div>
                {restoreTarget.customer_name && <><div className="text-slate-400">Customer</div><div className="font-semibold text-slate-800">{restoreTarget.customer_name}</div></>}
              </div>

              <p className="text-xs text-slate-600">
                Restoring marks this transaction <b>completed</b> again, removes its reversal audit entry, and re-syncs your Wallet &amp; Cash balances.
              </p>

              {isOldRecord && (
                <div className="space-y-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[11px] text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <b>Old Record ({restoreTarget.date}):</b> Restoring a past-date transaction will change Cash Book balances from {restoreTarget.date} onward.
                    </span>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                      Type <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-300">CONFIRM</span> to proceed *
                    </label>
                    <input
                      type="text"
                      placeholder="Type CONFIRM"
                      value={restoreConfirmText}
                      onChange={(e) => setRestoreConfirmText(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-mono font-bold text-amber-950"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
                <button
                  type="button"
                  onClick={() => setRestoreTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!restoreUnlocked || restoreBusy}
                  onClick={handleConfirmRestore}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {restoreBusy ? 'Restoring...' : 'Confirm Restore'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
