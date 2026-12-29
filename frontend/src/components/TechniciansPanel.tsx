import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Wrench,
  TrendingUp,
  Award,
  ShoppingBag,
  Edit2,
  Trash2,
  Eye,
  Upload,
  CreditCard,
  Phone,
  MapPin,
  X,
  Calendar,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { compressImageFile } from '../lib/imageCompress';

export interface ReferrerRow {
  id: number;
  name: string;
  type: string;
  phone: string;
  address: string;
  id_type: string;
  id_number: string;
  photo_data: string;
  id_photo_data?: string;
  has_id_photo: boolean;
  note: string;
  is_active: number;
  created_at: string;
  memo_count: number;
  total_sales: number;
  total_paid: number;
  total_due: number;
  total_profit?: number;
  margin_pct?: number;
  last_sale_date: string | null;
}

interface ReferrerSummary {
  total_referrers: number;
  referred_memos: number;
  referred_sales: number;
  referred_profit?: number;
  shop_total_sales: number;
  referred_share_pct: number;
  top_referrer: {
    id: number;
    name: string;
    type: string;
    total_sales: number;
    total_profit?: number;
    memo_count: number;
  } | null;
  unlinked_past_count: number;
}

interface ReferrerMemoRow {
  id: number;
  memo_no: string;
  date: string;
  customer_name: string;
  net_total: number;
  total_paid: number;
  bill_due: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  total_profit?: number;
}

interface ReferrerDetail {
  referrer: ReferrerRow;
  memos: ReferrerMemoRow[];
  stats: {
    memo_count: number;
    total_sales: number;
    total_paid: number;
    total_due: number;
    total_profit?: number;
    margin_pct?: number;
  };
}

const PRESET_TYPES = [
  'Electrician',
  'Motorcycle Technician',
  'Plumber',
  'Contractor',
  'Mason / Mistri',
  'Shop Partner',
  'Other',
];

const ID_TYPES = ['NID', 'Driving License', 'Birth Reg', 'Trade Card', 'Other'];

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

const fmt0 = (n: number) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmt2 = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TechniciansPanel({ privacyMode = false }: { privacyMode?: boolean }) {
  const { user } = useAuth();
  const canSeeProfit = user?.role !== 'sales';
  const isAdmin = user?.role === 'admin';

  const today = new Date().toISOString().slice(0, 10);
  const [rangePreset, setRangePreset] = useState<'all' | 'month' | 'last_month' | 'custom'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [items, setItems] = useState<ReferrerRow[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [summary, setSummary] = useState<ReferrerSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState<'sales' | 'profit' | 'memos' | 'name'>('sales');
  const [notice, setNotice] = useState('');

  // Add/Edit Modal
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'Electrician',
    phone: '',
    address: '',
    id_type: 'NID',
    id_number: '',
    photo_data: '',
    id_photo_data: '',
    note: '',
  });
  const photoInputRef = useRef<HTMLInputElement>(null);
  const idPhotoInputRef = useRef<HTMLInputElement>(null);

  // Detail Drawer Modal
  const [detail, setDetail] = useState<ReferrerDetail | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const mask0 = (n: number, prefix = '৳ ') => (privacyMode ? '৳ •••••' : `${prefix}${fmt0(n)}`);
  const mask2 = (n: number, prefix = '৳ ') => (privacyMode ? '৳ •••••' : `${prefix}${fmt2(n)}`);

  const load = async (f = from, t = to) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
      const res = await api<{ items: ReferrerRow[]; types: string[]; summary: ReferrerSummary }>(
        `/api/referrers${qs.toString() ? `?${qs.toString()}` : ''}`
      );
      setItems(res.items || []);
      setTypes(res.types || []);
      setSummary(res.summary || null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(from, to);
  }, [from, to]);

  const applyPreset = (p: 'all' | 'month' | 'last_month' | 'custom') => {
    setRangePreset(p);
    if (p === 'custom') {
      if (!from) setFrom(today.slice(0, 7) + '-01');
      if (!to) setTo(today);
      return;
    }
    if (p === 'all') {
      setFrom('');
      setTo('');
      return;
    }
    if (p === 'month') {
      setFrom(today.slice(0, 7) + '-01');
      setTo(today);
      return;
    }
    const now = new Date();
    const firstPrev = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
    const lastPrev = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0));
    setFrom(firstPrev.toISOString().slice(0, 10));
    setTo(lastPrev.toISOString().slice(0, 10));
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({
      name: '',
      type: 'Electrician',
      phone: '',
      address: '',
      id_type: 'NID',
      id_number: '',
      photo_data: '',
      id_photo_data: '',
      note: '',
    });
    setShowForm(true);
  };

  const openEdit = async (r: ReferrerRow) => {
    setEditingId(r.id);
    // Load full record (including id_photo_data) before editing
    const full = await api<ReferrerDetail>(`/api/referrers/${r.id}`).catch(() => null);
    const src = full?.referrer || r;
    setForm({
      name: src.name || '',
      type: src.type || 'Electrician',
      phone: src.phone || '',
      address: src.address || '',
      id_type: src.id_type || 'NID',
      id_number: src.id_number || '',
      photo_data: src.photo_data || '',
      id_photo_data: src.id_photo_data || '',
      note: src.note || '',
    });
    setShowForm(true);
  };

  const openDetail = async (r: ReferrerRow) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const res = await api<ReferrerDetail>(
      `/api/referrers/${r.id}${qs.toString() ? `?${qs.toString()}` : ''}`
    );
    setDetail(res);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'photo_data' | 'id_photo_data') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const maxDim = field === 'photo_data' ? 240 : 720;
      const compressed = await compressImageFile(file, maxDim, 0.78);
      setForm((prev) => ({ ...prev, [field]: compressed }));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to process photo');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await api(`/api/referrers/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        setNotice(`Updated "${form.name.trim()}"`);
      } else {
        await api('/api/referrers', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setNotice(`Saved "${form.name.trim()}" (${form.type})`);
      }
      setShowForm(false);
      setTimeout(() => setNotice(''), 4000);
      load(from, to);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to save technician');
    } finally {
      setSaving(false);
    }
  };

  const handleImportPast = async () => {
    try {
      const res = await api<{ created: number; linked_sales: number }>('/api/referrers/import-past', {
        method: 'POST',
      });
      setNotice(`Imported ${res.created} technician(s) & linked ${res.linked_sales} past sales memo(s)!`);
      setTimeout(() => setNotice(''), 5000);
      load(from, to);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((r) => {
        if (typeFilter && r.type !== typeFilter) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.type.toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.address || '').toLowerCase().includes(q) ||
          (r.id_number || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'profit') return Number(b.total_profit || 0) - Number(a.total_profit || 0);
        if (sortBy === 'memos') return b.memo_count - a.memo_count;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return b.total_sales - a.total_sales;
      });
  }, [items, search, typeFilter, sortBy]);

  return (
    <div className="space-y-5">
      {/* Top Action & Date Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#eceef5] p-1">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'month', label: 'This Month' },
                { id: 'last_month', label: 'Last Month' },
                { id: 'custom', label: 'Range' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  rangePreset === p.id ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {p.id === 'custom' && <Calendar className="w-3 h-3" />}
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-indigo-200">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Electrician / Technician
        </button>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-600 hover:text-emerald-900">✕</button>
        </div>
      )}

      {/* 1-Click Import Banner for Existing Text References in Past Sales */}
      {(summary?.unlinked_past_count ?? 0) > 0 && canSeeProfit && (
        <div className="px-4 py-3 rounded-2xl bg-indigo-50/80 border border-indigo-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-indigo-900">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              Found <b>{summary!.unlinked_past_count}</b> past sales reference{summary!.unlinked_past_count > 1 ? 's' : ''} entered earlier as text. Import them into profiles to see their historical sales &amp; profit automatically!
            </span>
          </div>
          <button
            type="button"
            onClick={handleImportPast}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition"
          >
            Import &amp; Link Past References
          </button>
        </div>
      )}

      {/* 4 Crisp KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Registered Technicians</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {summary?.total_referrers ?? items.length}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Referred Sales</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              ৳ {fmt0(summary?.referred_sales ?? 0)}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              {summary?.referred_memos ?? 0} memos · <span className="text-indigo-600 font-semibold">{summary?.referred_share_pct ?? 0}% of shop</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">Profit From Referrals</div>
            <div className="text-2xl font-extrabold text-emerald-600 tabular-nums mt-0.5">
              {canSeeProfit ? mask0(summary?.referred_profit ?? 0, '+৳ ') : '—'}
            </div>
            <div className="text-[11px] text-slate-400">Exact FIFO sales profit</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Top Referrer</div>
            <div className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
              {summary?.top_referrer ? summary.top_referrer.name : 'No sales yet'}
            </div>
            {summary?.top_referrer && (
              <div className="text-[11px] text-slate-400 tabular-nums truncate">
                ৳ {fmt0(summary.top_referrer.total_sales)}
                {canSeeProfit && !privacyMode && summary.top_referrer.total_profit !== undefined
                  ? ` · +৳${fmt0(summary.top_referrer.total_profit)} profit`
                  : ''}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Directory Table Card */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#f1f3f9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[200px] max-w-xs flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, NID, address..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-400"
              />
            </div>

            <div className="inline-flex flex-wrap rounded-xl bg-[#f4f5fb] p-0.5">
              <button
                type="button"
                onClick={() => setTypeFilter('')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  !typeFilter ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All ({items.length})
              </button>
              {types.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setTypeFilter(tp)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    typeFilter === tp ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-1.5 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-semibold text-slate-600"
          >
            <option value="sales">Sort: Highest Sales</option>
            {canSeeProfit && <option value="profit">Sort: Highest Profit</option>}
            <option value="memos">Sort: Most Memos</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-white border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3">Technician / Referrer</th>
                <th className="px-3 py-3">Phone &amp; Address</th>
                <th className="px-3 py-3">ID Details</th>
                <th className="px-3 py-3 text-right">Memos</th>
                <th className="px-3 py-3 text-right">Referred Sales</th>
                {canSeeProfit && <th className="px-3 py-3 text-right">Profit Made</th>}
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-[#f8f9fc] transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {r.photo_data ? (
                        <img
                          src={r.photo_data}
                          alt={r.name}
                          className="w-10 h-10 rounded-full object-cover border border-[#eceef5] shrink-0 cursor-pointer"
                          onClick={() => openDetail(r)}
                        />
                      ) : (
                        <div
                          onClick={() => openDetail(r)}
                          className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 font-extrabold text-sm flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          {r.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openDetail(r)}
                          className="font-bold text-slate-900 hover:text-indigo-600 text-left truncate block"
                        >
                          {r.name}
                        </button>
                        <span className="inline-block mt-0.5 px-2 py-0.2 rounded-md bg-indigo-50 text-indigo-600 text-[10.5px] font-semibold">
                          {r.type}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <div className="text-slate-700 font-medium">{r.phone || '—'}</div>
                    {r.address && <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{r.address}</div>}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {r.id_number ? (
                      <div>
                        <span className="text-[10.5px] font-bold text-slate-400 uppercase">{r.id_type}: </span>
                        <span className="font-mono text-slate-700">{r.id_number}</span>
                        {r.has_id_photo && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-600 text-[10px] font-semibold">
                            ID Photo ✓
                          </span>
                        )}
                      </div>
                    ) : r.has_id_photo ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 text-[10.5px] font-semibold">
                        ID Photo ✓
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-700">{r.memo_count}</td>
                  <td className="px-3 py-3 text-right">
                    <div className="font-extrabold text-slate-900">৳ {fmt2(r.total_sales)}</div>
                    {r.last_sale_date && <div className="text-[10.5px] text-slate-400">Last: {r.last_sale_date}</div>}
                  </td>
                  {canSeeProfit && (
                    <td className="px-3 py-3 text-right">
                      <div className="font-bold text-emerald-600">
                        {mask2(Number(r.total_profit || 0), '+৳ ')}
                      </div>
                      {!privacyMode && r.total_sales > 0 && (
                        <div className="text-[10.5px] text-slate-400">{r.margin_pct ?? 0}% margin</div>
                      )}
                    </td>
                  )}
                  <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => openDetail(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#f4f5fb] hover:bg-indigo-500 hover:text-white text-slate-700 text-xs font-semibold transition"
                      title="View Profile & Referred Sales"
                    >
                      <Eye className="w-3.5 h-3.5" /> Sales
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition"
                      title="Edit"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete technician "${r.name}"? Their past sales memos will remain safe.`)) return;
                          await api(`/api/referrers/${r.id}`, { method: 'DELETE' });
                          load(from, to);
                        }}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={canSeeProfit ? 7 : 6} className="px-5 py-10 text-center text-xs text-slate-400">
                    No electricians or technicians registered yet. Click <b>+ Add Electrician / Technician</b> above to get started!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Technician Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {editingId ? 'Edit Technician / Referrer' : 'Add Electrician / Technician'}
                </h3>
                <p className="text-xs text-slate-400">Store photo, phone, address, and ID details</p>
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Photo + Name + Type */}
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div className="flex flex-col items-center gap-2 shrink-0">
                <div
                  onClick={() => photoInputRef.current?.click()}
                  className="w-24 h-24 rounded-2xl border-2 border-dashed border-indigo-200 bg-[#f8f9fc] hover:border-indigo-400 flex flex-col items-center justify-center cursor-pointer overflow-hidden transition"
                >
                  {form.photo_data ? (
                    <img src={form.photo_data} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-indigo-500 mb-1" />
                      <span className="text-[10.5px] font-semibold text-slate-500">Add Photo</span>
                    </>
                  )}
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePhotoUpload(e, 'photo_data')}
                />
                {form.photo_data && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, photo_data: '' })}
                    className="text-[11px] font-semibold text-rose-500 hover:underline"
                  >
                    Remove photo
                  </button>
                )}
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. আশরাফুল ইসলাম মরল"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Technician Type *</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {PRESET_TYPES.map((tp) => (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => setForm({ ...form, type: tp })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                          form.type === tp
                            ? 'bg-indigo-500 text-white'
                            : 'bg-[#f4f5fb] text-slate-600 hover:bg-indigo-50 hover:text-indigo-600'
                        }`}
                      >
                        {tp}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Or type custom role (e.g. AC Technician)..."
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Contact & Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phone Number</label>
                <input
                  type="text"
                  placeholder="01XXXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Address / Area</label>
                <input
                  type="text"
                  placeholder="Village / Bazar / Workshop"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            {/* ID Details + Optional ID Card Photo */}
            <div className="rounded-2xl border border-[#eef0f6] bg-[#fafbfe] p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <CreditCard className="w-3.5 h-3.5 text-indigo-500" /> ID Details (NID / Driving License)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">ID Type</label>
                  <select
                    value={form.id_type}
                    onChange={(e) => setForm({ ...form, id_type: e.target.value })}
                    className={inputCls}
                  >
                    {ID_TYPES.map((it) => (
                      <option key={it} value={it}>{it}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">ID Number</label>
                  <input
                    type="text"
                    placeholder="Enter NID / License number..."
                    value={form.id_number}
                    onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => idPhotoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-[#eceef5] hover:border-indigo-200 text-xs font-semibold text-indigo-600 transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {form.id_photo_data ? 'Change ID Photo' : 'Upload ID Card Photo (Optional)'}
                </button>
                <input
                  ref={idPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePhotoUpload(e, 'id_photo_data')}
                />
                {form.id_photo_data && (
                  <div className="flex items-center gap-2">
                    <img
                      src={form.id_photo_data}
                      alt="ID preview"
                      className="h-10 rounded-lg border border-[#eceef5] object-cover cursor-pointer"
                      onClick={() => setZoomImg(form.id_photo_data)}
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, id_photo_data: '' })}
                      className="text-[11px] font-semibold text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Notes</label>
              <input
                type="text"
                placeholder="Skill notes, workshop name, regular route..."
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className={inputCls}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f3f9]">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Technician'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Profile & Referred Sales Modal */}
      {detail && (
        <div
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#eef0f6] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#f1f3f9] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {detail.referrer.photo_data ? (
                  <img
                    src={detail.referrer.photo_data}
                    alt={detail.referrer.name}
                    onClick={() => setZoomImg(detail.referrer.photo_data)}
                    className="w-14 h-14 rounded-2xl object-cover border border-[#eceef5] cursor-pointer shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 font-extrabold text-xl flex items-center justify-center shrink-0">
                    {detail.referrer.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-extrabold text-slate-900 text-base truncate">{detail.referrer.name}</h3>
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 text-[11px] font-semibold">
                      {detail.referrer.type}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                    {detail.referrer.phone && (
                      <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {detail.referrer.phone}</span>
                    )}
                    {detail.referrer.address && (
                      <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {detail.referrer.address}</span>
                    )}
                    {detail.referrer.id_number && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <CreditCard className="w-3 h-3" /> {detail.referrer.id_type}: {detail.referrer.id_number}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Performance Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5">
                  <div className="text-[11px] text-slate-400 font-medium">Referred Memos</div>
                  <div className="text-lg font-extrabold text-slate-900 mt-0.5">{detail.stats.memo_count}</div>
                </div>
                <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5">
                  <div className="text-[11px] text-slate-400 font-medium">Total Sales</div>
                  <div className="text-lg font-extrabold text-indigo-600 mt-0.5">৳ {fmt2(detail.stats.total_sales)}</div>
                </div>
                <div className="rounded-xl bg-[#f8f9fc] border border-[#eef0f6] p-3.5">
                  <div className="text-[11px] text-slate-400 font-medium">Collected / Due</div>
                  <div className="text-sm font-bold text-slate-800 mt-1">
                    ৳ {fmt0(detail.stats.total_paid)}
                    {detail.stats.total_due > 0 && (
                      <span className="text-rose-500 ml-1.5">(Due ৳{fmt0(detail.stats.total_due)})</span>
                    )}
                  </div>
                </div>
                {canSeeProfit && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3.5">
                    <div className="text-[11px] text-emerald-700 font-semibold">Profit Earned</div>
                    <div className="text-lg font-extrabold text-emerald-700 mt-0.5">
                      {mask2(Number(detail.stats.total_profit || 0), '+৳ ')}
                    </div>
                    {!privacyMode && detail.stats.margin_pct !== undefined && (
                      <div className="text-[10.5px] text-emerald-600">{detail.stats.margin_pct}% avg margin</div>
                    )}
                  </div>
                )}
              </div>

              {/* Optional ID Photo Preview */}
              {detail.referrer.id_photo_data && (
                <div className="rounded-xl border border-[#eef0f6] bg-[#fafbfe] p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-700">{detail.referrer.id_type} Card Copy</div>
                    <div className="text-[11px] text-slate-400">{detail.referrer.id_number || 'Click image to enlarge'}</div>
                  </div>
                  <img
                    src={detail.referrer.id_photo_data}
                    alt="ID Card"
                    onClick={() => setZoomImg(detail.referrer.id_photo_data || null)}
                    className="h-14 rounded-lg border border-[#eceef5] object-cover cursor-pointer hover:opacity-90"
                  />
                </div>
              )}

              {/* Referred Sales List */}
              <div className="border border-[#eef0f6] rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fc] border-b border-[#f1f3f9] text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>Referred Sales Memos ({detail.memos.length})</span>
                  {from || to ? <span className="text-slate-400 font-normal">{from || '...'} → {to || '...'}</span> : null}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left tabular-nums">
                    <thead className="bg-white border-b border-[#f1f3f9] text-[10.5px] font-semibold text-slate-400 uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Memo</th>
                        <th className="px-3 py-2.5">Customer</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5 text-right">Bill Total</th>
                        {canSeeProfit && <th className="px-4 py-2.5 text-right">Profit</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f6fa]">
                      {detail.memos.map((m) => (
                        <tr key={m.id} className="hover:bg-[#f8f9fc]">
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{m.date}</td>
                          <td className="px-3 py-2.5 font-mono font-bold text-indigo-600">#{m.memo_no}</td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{m.customer_name}</td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold capitalize ${
                                m.payment_status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-600'
                                  : m.payment_status === 'partial'
                                  ? 'bg-amber-50 text-amber-600'
                                  : 'bg-rose-50 text-rose-600'
                              }`}
                            >
                              {m.payment_status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-slate-900">৳ {fmt2(m.net_total)}</td>
                          {canSeeProfit && (
                            <td className="px-4 py-2.5 text-right font-bold text-emerald-600">
                              {mask2(Number(m.total_profit || 0), '+৳ ')}
                            </td>
                          )}
                        </tr>
                      ))}
                      {detail.memos.length === 0 && (
                        <tr>
                          <td colSpan={canSeeProfit ? 6 : 5} className="px-4 py-8 text-center text-slate-400">
                            No referred sales in this date range yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Zoom Modal */}
      {zoomImg && (
        <div
          className="fixed inset-0 bg-slate-950/80 z-[60] flex items-center justify-center p-4"
          onClick={() => setZoomImg(null)}
        >
          <img src={zoomImg} alt="Preview" className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl" />
        </div>
      )}
    </div>
  );
}
