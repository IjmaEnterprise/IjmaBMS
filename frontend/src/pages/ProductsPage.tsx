import { useEffect, useRef, useState } from 'react';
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
  sale_price: number;
  stock_qty: number;
  reorder_qty: number;
  main_category_en: string;
  sub_category_id: number;
  sub_category_en: string;
  brand_id: number | null;
  brand_en: string | null;
  discount_group_id: number | null;
  discount_group_name: string | null;
  discount_pct: number | null;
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
  display_qty_delta?: number;
  display_unit?: string;
  display_unit_cost?: number;
}

const inputCls =
  'w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 transition';

export default function ProductsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const fileRef = useRef<HTMLInputElement>(null);

  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in' | 'low' | 'out'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'stock_desc'>('name');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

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
  const [historyFor, setHistoryFor] = useState<VariantRow | null>(null);
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [importMsg, setImportMsg] = useState('');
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

  const load = () => {
    api<{ items: VariantRow[] }>('/api/catalog/variants').then((r) => setVariants(r.items));
    api<{ items: Option[] }>('/api/catalog/main-categories').then((r) => setMainCats(r.items));
    api<{ items: Option[] }>('/api/catalog/sub-categories').then((r) => setSubCats(r.items));
    api<{ items: Option[] }>('/api/catalog/brands').then((r) => setBrands(r.items));
    api<{ items: Option[] }>('/api/catalog/discount-groups').then((r) => setGroups(r.items));
    api<{ settings: Record<string, string> }>('/api/settings')
      .then((r) => {
        if (r.settings?.cable_goj_per_coil) setGojPerCoil(Number(r.settings.cable_goj_per_coil));
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const openHistory = async (v: VariantRow) => {
    setHistoryFor(v);
    const res = await api<{ items: StockMove[] }>(`/api/catalog/variants/${v.id}/history`);
    setMoves(res.items);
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
    await api('/api/catalog/products', {
      method: 'POST',
      body: JSON.stringify({
        sub_category_id: Number(form.sub_category_id),
        brand_id: form.brand_id ? Number(form.brand_id) : null,
        discount_group_id: form.discount_group_id ? Number(form.discount_group_id) : null,
        name_en: form.name_en,
        base_unit: form.unit,
        variants: [
          {
            name_en: form.variant_en,
            sku: form.sku,
            unit: form.unit,
            cost_wac: Number(form.cost_wac),
            sale_price: Number(form.sale_price),
            stock_qty: Number(form.stock_qty),
            reorder_qty: Number(form.reorder_qty),
          },
        ],
      }),
    });
    setShowAdd(false);
    load();
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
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
        stock_qty: Number(editing.stock_qty),
        reorder_qty: Number(editing.reorder_qty),
      }),
    });
    setEditing(null);
    load();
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

  const exportCsv = () => {
    const header = 'product,variant,sku,category,brand,unit,cost_wac,sale_price,stock_qty,reorder_qty\n';
    const body = variants
      .map((v) =>
        [
          v.product_en,
          v.variant_en,
          v.sku,
          v.sub_category_en,
          v.brand_en || '',
          v.unit,
          v.cost_wac ?? 0,
          v.sale_price,
          v.stock_qty,
          v.reorder_qty,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products_export.csv';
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

  const lowCount = variants.filter((v) => v.stock_qty > 0 && v.stock_qty <= v.reorder_qty).length;
  const outCount = variants.filter((v) => v.stock_qty <= 0).length;
  const totalValue = variants.reduce((s, v) => s + Math.max(0, v.stock_qty) * (v.cost_wac || 0), 0);

  const filtered = variants
    .filter((v) => {
      const matchSearch =
        v.product_en.toLowerCase().includes(search.toLowerCase()) ||
        v.variant_en.toLowerCase().includes(search.toLowerCase()) ||
        (v.sku || '').toLowerCase().includes(search.toLowerCase());
      const matchCat = !catFilter || v.sub_category_en === catFilter;
      const matchStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'out'
          ? v.stock_qty <= 0
          : statusFilter === 'low'
          ? v.stock_qty > 0 && v.stock_qty <= v.reorder_qty
          : v.stock_qty > v.reorder_qty;
      return matchSearch && matchCat && matchStatus;
    })
    .sort((a, b) => {
      if (sortBy === 'stock_asc') return a.stock_qty - b.stock_qty;
      if (sortBy === 'stock_desc') return b.stock_qty - a.stock_qty;
      return a.product_en.localeCompare(b.product_en);
    });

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
                    onClick={() => { setShowCsvMenu(false); exportCsv(); }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8f9fc] flex items-center gap-2 text-slate-700 font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-500" /> Export Products CSV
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
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">{variants.length}</div>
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
              ৳ {Math.round(totalValue).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {importMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
          {importMsg}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#eef0f6] shadow-[0_2px_10px_rgba(15,23,42,0.025)] p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search product name, variant, SKU..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-400"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
        >
          <option value="">All Categories</option>
          {subCats.map((s) => (
            <option key={s.id} value={s.name_en}>{s.name_en}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value as 'all' | 'in' | 'low' | 'out'); setPage(1); }}
          className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="in">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'name' | 'stock_asc' | 'stock_desc')}
          className="px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs font-medium text-slate-700"
        >
          <option value="name">Name (A - Z)</option>
          <option value="stock_asc">Stock (Low - High)</option>
          <option value="stock_desc">Stock (High - Low)</option>
        </select>
        {(search || catFilter || statusFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCatFilter('');
              setStatusFilter('all');
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-xs font-semibold text-indigo-600 transition"
          >
            Reset
          </button>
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
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">SKU / Code</label>
            <input type="text" placeholder="e.g. LED-7W" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputCls} />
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
            <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20">
              Save Product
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
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cost / WAC (৳)</label>
              <input type="number" step="0.01" value={editing.cost_wac ?? 0} onChange={(e) => setEditing({ ...editing, cost_wac: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sale Price (৳)</label>
              <input type="number" step="0.01" value={editing.sale_price} onChange={(e) => setEditing({ ...editing, sale_price: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">SKU / Code</label>
              <input type="text" value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Stock Qty</label>
              <input type="number" step="0.01" value={editing.stock_qty} onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Low Stock Alert Qty</label>
              <input type="number" step="0.01" value={editing.reorder_qty} onChange={(e) => setEditing({ ...editing, reorder_qty: Number(e.target.value) })} className={inputCls} />
            </div>
            <div className="sm:col-span-3 flex justify-end items-center gap-2 pt-3 border-t border-[#f1f3f9]">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold shadow-sm shadow-indigo-500/20">
                Save Changes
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
                <th className="px-3 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
              {filtered.slice((page - 1) * perPage, page * perPage).map((v, idx) => {
                const status =
                  v.stock_qty <= 0
                    ? { label: 'Out of Stock', cls: 'bg-rose-50 text-rose-600' }
                    : v.stock_qty <= v.reorder_qty
                    ? { label: 'Low Stock', cls: 'bg-amber-50 text-amber-600' }
                    : { label: 'In Stock', cls: 'bg-emerald-50 text-emerald-600' };
                return (
                  <tr key={v.id} className="hover:bg-[#f8f9fc] transition-colors">
                    <td className="px-5 py-3 text-slate-400 text-xs">{(page - 1) * perPage + idx + 1}</td>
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
                    {isAdmin && <td className="px-3 py-3 text-right text-slate-600">৳ {(v.cost_wac ?? 0).toFixed(2)}</td>}
                    <td className="px-3 py-3 text-right font-semibold text-slate-800">৳ {v.sale_price.toFixed(2)}</td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900" title={isCoilUnit(v.unit) ? `${v.stock_qty} Coil` : undefined}>
                      {formatStockQty(v.stock_qty, v.unit, gojPerCoil)}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${status.cls}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openHistory(v)}
                        title="Stock Movement History"
                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setEditing(v)}
                          title="Edit"
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-xs text-slate-400">
                    No products found.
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
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span>
              Showing {filtered.length === 0 ? 0 : (page - 1) * perPage + 1}–{Math.min(page * perPage, filtered.length)} of {filtered.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-[#f8f9fc] font-semibold"
            >
              Prev
            </button>
            <span className="px-2 font-semibold text-slate-700 tabular-nums">
              {page} / {Math.max(1, Math.ceil(filtered.length / perPage))}
            </span>
            <button
              type="button"
              disabled={page >= Math.ceil(filtered.length / perPage)}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 rounded-lg border border-[#eceef5] bg-white disabled:opacity-40 hover:bg-[#f8f9fc] font-semibold"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Stock Movement History Modal */}
      {historyFor && (
        <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-[#eef0f6] p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#f1f3f9] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Stock History — {historyFor.product_en} ({historyFor.variant_en})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  Current Stock: {formatStockQty(historyFor.stock_qty, historyFor.unit, gojPerCoil)}
                  {isCoilUnit(historyFor.unit) ? ` (${Number(historyFor.stock_qty).toFixed(4)} Coil)` : ` ${historyFor.unit}`}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryFor(null)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 border border-[#eef0f6] rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#f8f9fc] border-b border-[#f1f3f9] text-[11px] font-semibold text-slate-400 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Unit Cost</th>
                    <th className="px-3 py-2.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f6fa] tabular-nums">
                  {moves.map((m) => {
                    const qtyVal = m.display_qty_delta !== undefined ? m.display_qty_delta : m.qty_delta;
                    const unitLbl = m.display_unit ? ` ${m.display_unit}` : '';
                    const costVal = m.display_unit_cost !== undefined ? m.display_unit_cost : m.unit_cost;
                    return (
                      <tr key={m.id}>
                        <td className="px-3 py-2 text-slate-500">{m.date}</td>
                        <td className="px-3 py-2 uppercase font-semibold text-slate-700">{m.type}</td>
                        <td className={`px-3 py-2 text-right font-bold ${qtyVal >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                          {qtyVal >= 0 ? `+${qtyVal}` : qtyVal}{unitLbl}
                        </td>
                        <td className="px-3 py-2 text-right">৳ {Number(costVal || 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-slate-500">{m.note}</td>
                      </tr>
                    );
                  })}
                  {moves.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-slate-400">No stock movements yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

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
