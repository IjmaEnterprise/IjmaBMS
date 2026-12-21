import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, ShoppingCart, Users, FileText, AlertTriangle, Plus, Smartphone, BookOpen, BarChart3, Landmark, Eye, EyeOff, SlidersHorizontal } from 'lucide-react';
import { api } from '../api';

interface DashboardStats {
  total_items: number;
  total_stock_value: number;
  low_stock_count: number;
  customer_due: number;
  supplier_due: number;
  current_cash: number;
}

interface DaybookSummary {
  accounts: { id: number; name: string; type: string; opening_balance: number }[];
  cards_by_operator?: Record<string, { qty: number; face_value: number; cost_value: number }>;
  days: { date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }[];
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [daybook, setDaybook] = useState<DaybookSummary | null>(null);
  const [showSeries, setShowSeries] = useState({ sales: true, purchases: true, profit: true });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showWalletConfig, setShowWalletConfig] = useState(false);
  const [hideZeroWallets, setHideZeroWallets] = useState(true);
  const [hiddenWallets, setHiddenWallets] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem('dash_hidden_wallets') || '[]'); } catch { return []; }
  });

  const toggleWallet = (id: number) => {
    setHiddenWallets((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('dash_hidden_wallets', JSON.stringify(next));
      return next;
    });
  };
  const [ledgerDate, setLedgerDate] = useState(new Date().toISOString().slice(0, 10));
  const [tLedger, setTLedger] = useState<{
    dr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    cr: Array<{ date: string; voucher: string; particulars: string; amount: number }>;
    total_dr: number;
    total_cr: number;
    is_balanced: boolean;
  } | null>(null);
  const [soldItems, setSoldItems] = useState<Array<{
    memo_no: string; customer_name: string; product_name: string; variant_name: string;
    qty: number; unit: string; rate: number; amount: number; profit: number; payment_mode: string;
  }>>([]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const d10 = new Date();
  d10.setDate(d10.getDate() - 9);
  const [chartFrom, setChartFrom] = useState(d10.toISOString().slice(0, 10));
  const [chartTo, setChartTo] = useState(todayStr);

  useEffect(() => {
    api<DashboardStats>('/api/dashboard').then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    api<DaybookSummary>(`/api/dashboard/daybook?from=${chartFrom}&to=${chartTo}`).then(setDaybook).catch(() => {});
  }, [chartFrom, chartTo]);

  useEffect(() => {
    api<typeof tLedger>(`/api/accounting/t-ledger?from=${ledgerDate}&to=${ledgerDate}`).then(setTLedger).catch(() => {});
    api<{ days: Array<{ sold_items: typeof soldItems }> }>(`/api/dashboard/daily-board?from=${ledgerDate}&to=${ledgerDate}`)
      .then((res) => setSoldItems(res.days?.[0]?.sold_items || []))
      .catch(() => setSoldItems([]));
  }, [ledgerDate]);

  const todaySales = daybook?.days?.find((d) => d.date === todayStr)?.sales_total ?? 0;

  const cards = [
    { label: 'Current Cash', value: `৳ ${(stats?.current_cash ?? 0).toLocaleString()}`, sub: 'Cash & Bank position', icon: Wallet, color: 'text-emerald-600 bg-emerald-50' },
    { label: "Today's Sales", value: `৳ ${todaySales.toLocaleString()}`, sub: 'Today gross sales', icon: ShoppingCart, color: 'text-blue-600 bg-blue-50' },
    { label: 'Customer Due', value: `৳ ${(stats?.customer_due ?? 0).toLocaleString()}`, sub: 'Total receivable', icon: Users, color: 'text-amber-600 bg-amber-50' },
    { label: 'Supplier Due', value: `৳ ${(stats?.supplier_due ?? 0).toLocaleString()}`, sub: 'Total payable', icon: FileText, color: 'text-rose-600 bg-rose-50' },
  ];

  const dayMap = new Map((daybook?.days || []).map((d) => [d.date, d]));
  const chartDays: Array<{ date: string; sales_total: number; purchases_total: number; sales_profit?: number; mfs_profit?: number }> = [];
  {
    const start = new Date(chartFrom + 'T00:00:00');
    const end = new Date(chartTo + 'T00:00:00');
    for (let dt = new Date(start), count = 0; dt <= end && count < 31; dt.setDate(dt.getDate() + 1), count++) {
      const key = dt.toISOString().slice(0, 10);
      chartDays.push(dayMap.get(key) || { date: key, sales_total: 0, purchases_total: 0, sales_profit: 0, mfs_profit: 0 });
    }
  }
  const maxVal = Math.max(
    1,
    ...chartDays.map((d) => Math.max(d.sales_total, d.purchases_total, (d.sales_profit || 0) + (d.mfs_profit || 0)))
  );
  const accounts = daybook?.accounts || [];

  const getWalletBrand = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('bkash')) return { iconBg: 'bg-pink-50 border-pink-200 text-pink-600', short: 'bK', badgeBg: 'bg-pink-600 text-white', label: 'bKash' };
    if (n.includes('nagad')) return { iconBg: 'bg-orange-50 border-orange-200 text-orange-600', short: 'Ng', badgeBg: 'bg-orange-500 text-white', label: 'Nagad' };
    if (n.includes('rocket')) return { iconBg: 'bg-purple-50 border-purple-200 text-purple-600', short: 'Rk', badgeBg: 'bg-purple-600 text-white', label: 'Rocket' };
    if (n.includes('gp')) return { iconBg: 'bg-sky-50 border-sky-200 text-sky-600', short: 'GP', badgeBg: 'bg-sky-600 text-white', label: 'GP' };
    if (n.includes('bl')) return { iconBg: 'bg-amber-50 border-amber-200 text-amber-600', short: 'BL', badgeBg: 'bg-amber-500 text-white', label: 'BL' };
    if (n.includes('robi')) return { iconBg: 'bg-rose-50 border-rose-200 text-rose-600', short: 'Rb', badgeBg: 'bg-rose-600 text-white', label: 'Robi' };
    if (n.includes('circle')) return { iconBg: 'bg-indigo-50 border-indigo-200 text-indigo-600', short: 'Cr', badgeBg: 'bg-indigo-600 text-white', label: 'Circle' };
    if (n.includes('teletalk')) return { iconBg: 'bg-emerald-50 border-emerald-200 text-emerald-600', short: 'TT', badgeBg: 'bg-emerald-600 text-white', label: 'Teletalk' };
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500">Home / Dashboard</p>
        </div>
        {(stats?.low_stock_count ?? 0) > 0 && (
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> {stats?.low_stock_count} Low Stock
          </Link>
        )}
      </div>

      {/* 4 Minimal KPI Cards (Vertical Stack matching mockup) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${card.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">{card.label}</div>
                <div className="text-2xl font-bold text-slate-900 mt-0.5">{card.value}</div>
                <div className="text-[11px] text-slate-400 mt-1">{card.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: 2 Balanced Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Smooth Area Chart (Sales, Purchases, Profit) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Sales, Purchases &amp; Profit</h2>
              <div className="flex items-center gap-1.5 mt-1">
                <input type="date" value={chartFrom} onChange={(e) => setChartFrom(e.target.value)} className="px-2 py-0.5 rounded border border-slate-200 text-[11px] text-slate-600" />
                <span className="text-[11px] text-slate-400">to</span>
                <input type="date" value={chartTo} onChange={(e) => setChartTo(e.target.value)} className="px-2 py-0.5 rounded border border-slate-200 text-[11px] text-slate-600" />
              </div>
              <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                Sales: <span className="font-semibold text-indigo-600">৳ {chartDays.reduce((s, d) => s + d.sales_total, 0).toLocaleString()}</span>
                {' · '}
                Purchases: <span className="font-semibold text-purple-600">৳ {chartDays.reduce((s, d) => s + d.purchases_total, 0).toLocaleString()}</span>
                {' · '}
                Profit: <span className="font-semibold text-emerald-600">৳ {chartDays.reduce((s, d) => s + (d.sales_profit || 0) + (d.mfs_profit || 0), 0).toLocaleString()}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'sales' as const, label: 'Sales', dot: 'bg-indigo-500' },
                { key: 'purchases' as const, label: 'Purchases', dot: 'bg-purple-400' },
                { key: 'profit' as const, label: 'Profit', dot: 'bg-emerald-500' },
              ].map((s) => {
                const active = showSeries[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setShowSeries((p) => ({ ...p, [s.key]: !p[s.key] }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium border transition ${active ? 'bg-white border-slate-200 text-slate-700' : 'bg-slate-50 border-slate-100 text-slate-400 opacity-60'}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                    {s.label}
                    {active ? <Eye className="w-3 h-3 text-slate-400" /> : <EyeOff className="w-3 h-3 text-slate-400" />}
                  </button>
                );
              })}
            </div>
          </div>
          {chartDays.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No data yet.</div>
          ) : (() => {
            const W = 500, H = 180, PAD_X = 12, PAD_Y = 16;
            const pts = (vals: number[]) => {
              const n = vals.length;
              return vals.map((v, i) => ({
                x: n === 1 ? W / 2 : PAD_X + (i / (n - 1)) * (W - PAD_X * 2),
                y: H - PAD_Y - (Math.max(0, v) / maxVal) * (H - PAD_Y * 2),
              }));
            };
            const smoothPath = (p: { x: number; y: number }[]) => {
              if (p.length === 0) return '';
              if (p.length === 1) return `M ${p[0].x} ${p[0].y}`;
              let d = `M ${p[0].x} ${p[0].y}`;
              for (let i = 0; i < p.length - 1; i++) {
                const cx = (p[i].x + p[i + 1].x) / 2;
                d += ` C ${cx} ${p[i].y}, ${cx} ${p[i + 1].y}, ${p[i + 1].x} ${p[i + 1].y}`;
              }
              return d;
            };
            const areaPath = (p: { x: number; y: number }[]) => {
              if (p.length === 0) return '';
              return `${smoothPath(p)} L ${p[p.length - 1].x} ${H - PAD_Y} L ${p[0].x} ${H - PAD_Y} Z`;
            };
            const salesPts = pts(chartDays.map((d) => d.sales_total));
            const purPts = pts(chartDays.map((d) => d.purchases_total));
            const profPts = pts(chartDays.map((d) => (d.sales_profit || 0) + (d.mfs_profit || 0)));

            return (
              <div className="relative space-y-1" onMouseLeave={() => setHoverIdx(null)}>
                {hoverIdx !== null && chartDays[hoverIdx] && (
                  <div className="absolute top-0 right-2 z-20 bg-slate-900/95 text-white rounded-lg px-3 py-2 text-[11px] shadow-lg pointer-events-none space-y-0.5 tabular-nums">
                    <div className="font-bold text-slate-200 border-b border-slate-700 pb-0.5 mb-1">{chartDays[hoverIdx].date}</div>
                    {showSeries.sales && <div className="flex justify-between gap-4"><span className="text-indigo-300">Sales:</span><span className="font-semibold">৳ {chartDays[hoverIdx].sales_total.toLocaleString()}</span></div>}
                    {showSeries.purchases && <div className="flex justify-between gap-4"><span className="text-purple-300">Purchases:</span><span className="font-semibold">৳ {chartDays[hoverIdx].purchases_total.toLocaleString()}</span></div>}
                    {showSeries.profit && <div className="flex justify-between gap-4"><span className="text-emerald-300">Profit:</span><span className="font-semibold">৳ {((chartDays[hoverIdx].sales_profit || 0) + (chartDays[hoverIdx].mfs_profit || 0)).toLocaleString()}</span></div>}
                  </div>
                )}
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48 overflow-visible">
                  <defs>
                    <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" /><stop offset="100%" stopColor="#6366f1" stopOpacity="0" /></linearGradient>
                    <linearGradient id="gPur" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c084fc" stopOpacity="0.25" /><stop offset="100%" stopColor="#c084fc" stopOpacity="0" /></linearGradient>
                    <linearGradient id="gProf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity="0.25" /><stop offset="100%" stopColor="#10b981" stopOpacity="0" /></linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75].map((r) => (
                    <line key={r} x1={PAD_X} y1={PAD_Y + r * (H - PAD_Y * 2)} x2={W - PAD_X} y2={PAD_Y + r * (H - PAD_Y * 2)} stroke="#e2e8f0" strokeDasharray="4 4" strokeWidth="1" />
                  ))}
                  {showSeries.purchases && (<><path d={areaPath(purPts)} fill="url(#gPur)" /><path d={smoothPath(purPts)} fill="none" stroke="#c084fc" strokeWidth="2.5" /></>)}
                  {showSeries.sales && (<><path d={areaPath(salesPts)} fill="url(#gSales)" /><path d={smoothPath(salesPts)} fill="none" stroke="#6366f1" strokeWidth="2.5" /></>)}
                  {showSeries.profit && (<><path d={areaPath(profPts)} fill="url(#gProf)" /><path d={smoothPath(profPts)} fill="none" stroke="#10b981" strokeWidth="2.5" /></>)}
                  {hoverIdx !== null && (
                    <>
                      <line x1={salesPts[hoverIdx].x} y1={PAD_Y} x2={salesPts[hoverIdx].x} y2={H - PAD_Y} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
                      {showSeries.sales && <circle cx={salesPts[hoverIdx].x} cy={salesPts[hoverIdx].y} r="4" fill="#6366f1" stroke="#fff" strokeWidth="1.5" />}
                      {showSeries.purchases && <circle cx={purPts[hoverIdx].x} cy={purPts[hoverIdx].y} r="4" fill="#c084fc" stroke="#fff" strokeWidth="1.5" />}
                      {showSeries.profit && <circle cx={profPts[hoverIdx].x} cy={profPts[hoverIdx].y} r="4" fill="#10b981" stroke="#fff" strokeWidth="1.5" />}
                    </>
                  )}
                  {chartDays.map((_, i) => {
                    const colW = (W - PAD_X * 2) / chartDays.length;
                    return (
                      <rect
                        key={i}
                        x={PAD_X + i * colW}
                        y={0}
                        width={colW}
                        height={H}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(i)}
                      />
                    );
                  })}
                </svg>
                <div className="flex justify-between px-2 text-[10px] text-slate-400 tabular-nums">
                  {chartDays.map((d) => <span key={d.date}>{d.date.slice(5)}</span>)}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Right: Live Wallet Balances (2-Column Card Grid) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Live Wallet Balances</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHideZeroWallets((v) => !v)}
                className="text-[11px] px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium"
              >
                {hideZeroWallets ? 'Show 0' : 'Hide 0'}
              </button>
              <button
                type="button"
                onClick={() => setShowWalletConfig((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium"
              >
                <SlidersHorizontal className="w-3 h-3" /> Select
              </button>
            </div>
          </div>

          {showWalletConfig && (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap gap-2">
              {accounts.map((a) => (
                <label key={a.id} className="inline-flex items-center gap-1.5 text-[11px] bg-white px-2 py-1 rounded border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!hiddenWallets.includes(a.id)}
                    onChange={() => toggleWallet(a.id)}
                  />
                  <span>{a.name}</span>
                </label>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {accounts
              .filter((a) => {
                if (hiddenWallets.includes(a.id)) return false;
                const bal = a.id === 1 && stats ? stats.current_cash : Number(a.opening_balance || 0);
                const opKey = a.name.split(' ')[0].toUpperCase();
                const opCard = daybook?.cards_by_operator?.[opKey];
                if (hideZeroWallets && bal === 0 && !(opCard && opCard.qty > 0)) return false;
                return true;
              })
              .map((a) => {
                const bal = a.id === 1 && stats ? stats.current_cash : Number(a.opening_balance || 0);
                const opKey = a.name.split(' ')[0].toUpperCase();
                const opCard = daybook?.cards_by_operator?.[opKey];
                const brand = getWalletBrand(a.name);
                const Icon = a.type === 'bank' ? Landmark : a.type === 'mfs' ? Smartphone : Wallet;
                return (
                  <div key={a.id} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2 bg-slate-50/40">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {brand ? (
                        <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 text-[11px] font-extrabold ${brand.iconBg}`}>
                          {brand.short}
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-600">
                          <Icon className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500 truncate">{a.name}</div>
                        <div className="text-sm font-bold text-slate-900">৳ {bal.toLocaleString()}</div>
                      </div>
                    </div>
                    {brand && (
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold shrink-0 ${brand.badgeBg}`}>{brand.label}</span>
                    )}
                    {opCard && opCard.qty > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium shrink-0">
                        Card: ৳{opCard.face_value.toFixed(0)}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Daily T-Account Cash Book (Dr. Left | Cr. Right) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Daily Cash Book (T-Account)</h2>
            <p className="text-xs text-slate-500">Receipts (Dr.) on Left • Payments (Cr.) on Right</p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <input
              type="date"
              value={ledgerDate}
              onChange={(e) => setLedgerDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
            />
            <Link
              to="/reports"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Full Ledger →
            </Link>
          </div>
        </div>
        {tLedger && (
          <div className="border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2">
              {/* LEFT: Dr. */}
              <div className="border-b lg:border-b-0 lg:border-r border-slate-300 flex flex-col justify-between">
                <div>
                  <div className="bg-emerald-50/80 px-4 py-2.5 text-xs font-bold text-emerald-900 border-b border-slate-300 flex items-center justify-between">
                    <span>Dr. — Receipts (Money In)</span>
                    <span className="text-[11px] font-medium text-emerald-700">{ledgerDate}</span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr className="divide-x divide-slate-200">
                        <th className="px-3 py-2 text-left w-16">Date</th>
                        <th className="px-3 py-2 text-left">Particulars</th>
                        <th className="px-3 py-2 text-left w-20">Vr.</th>
                        <th className="px-3 py-2 text-right w-28">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tLedger.dr.map((r, i) => {
                        const isOpen = r.voucher === 'OPEN';
                        return (
                          <tr key={i} className={`divide-x divide-slate-200 ${isOpen ? 'bg-emerald-50/30 font-semibold' : 'even:bg-slate-50/40'} hover:bg-slate-50`}>
                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap tabular-nums">{r.date.slice(5)}</td>
                            <td className="px-3 py-2 text-slate-800">To {r.particulars}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono text-[11px]">{r.voucher}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                              {r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="bg-emerald-50/80 border-t-2 border-slate-300 px-4 py-2.5 flex justify-between text-xs font-bold text-emerald-900 tabular-nums">
                  <span>Total Dr.</span>
                  <span>৳ {tLedger.total_dr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {/* RIGHT: Cr. */}
              <div className="flex flex-col justify-between">
                <div>
                  <div className="bg-rose-50/80 px-4 py-2.5 text-xs font-bold text-rose-900 border-b border-slate-300 flex items-center justify-between">
                    <span>Cr. — Payments (Money Out)</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${tLedger.is_balanced ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {tLedger.is_balanced ? '✔ Balanced' : '⚠ Unbalanced'}
                    </span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr className="divide-x divide-slate-200">
                        <th className="px-3 py-2 text-left w-16">Date</th>
                        <th className="px-3 py-2 text-left">Particulars</th>
                        <th className="px-3 py-2 text-left w-20">Vr.</th>
                        <th className="px-3 py-2 text-right w-28">Amount (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tLedger.cr.map((r, i) => {
                        const isClose = r.voucher === 'CLOSE';
                        return (
                          <tr key={i} className={`divide-x divide-slate-200 ${isClose ? 'bg-slate-100/80 font-bold' : 'even:bg-slate-50/40'} hover:bg-slate-50`}>
                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap tabular-nums">{r.date.slice(5)}</td>
                            <td className="px-3 py-2 text-slate-800">By {r.particulars}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono text-[11px]">{r.voucher}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                              {r.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="bg-rose-50/80 border-t-2 border-slate-300 px-4 py-2.5 flex justify-between text-xs font-bold text-rose-900 tabular-nums">
                  <span>Total Cr.</span>
                  <span>৳ {tLedger.total_cr.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Products Sold on Selected Date */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Products Sold ({ledgerDate})</h2>
            <p className="text-[11px] text-slate-400">{soldItems.length} items sold</p>
          </div>
        </div>
        <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 sticky top-0">
              <tr className="divide-x divide-slate-200">
                <th className="px-3 py-2 text-left">Memo</th>
                <th className="px-3 py-2 text-left">Customer</th>
                <th className="px-3 py-2 text-left">Product</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Rate (৳)</th>
                <th className="px-3 py-2 text-right">Amount (৳)</th>
                <th className="px-3 py-2 text-right">Profit (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {soldItems.map((it, idx) => (
                <tr key={idx} className="divide-x divide-slate-200 even:bg-slate-50/40 hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono text-[11px]">
                    {it.memo_no} {it.payment_mode === 'Due' && <span className="ml-1 text-[10px] px-1 rounded bg-amber-100 text-amber-800">Due</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{it.customer_name}</td>
                  <td className="px-3 py-2 font-medium text-slate-900">{it.product_name} <span className="text-slate-400">{it.variant_name}</span></td>
                  <td className="px-3 py-2 text-right tabular-nums">{it.qty} {it.unit}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{Number(it.rate).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{Number(it.amount).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-600 tabular-nums">{Number(it.profit).toFixed(2)}</td>
                </tr>
              ))}
              {soldItems.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No products sold on {ledgerDate}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Quick Actions Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Link to="/sales" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
          <Plus className="w-4 h-4" /> New Sale
        </Link>
        <Link to="/purchases" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">
          <Plus className="w-4 h-4" /> New Purchase
        </Link>
        <Link to="/mobile-services" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <Smartphone className="w-4 h-4" /> Flexiload &amp; MFS
        </Link>
        <Link to="/daybook" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <BookOpen className="w-4 h-4" /> Daybook
        </Link>
        <Link to="/reports" className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50">
          <BarChart3 className="w-4 h-4" /> Reports &amp; Ledger
        </Link>
      </div>
    </div>
  );
}
