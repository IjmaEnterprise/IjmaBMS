import { useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Users,
  Receipt,
  Smartphone,
  RotateCcw,
  Landmark,
  BookOpen,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Languages,
  Search,
  Plus,
  Zap,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '../AuthContext';
import type { BoolPermKey } from '../lib/permissions';

interface NavItem {
  to: string;
  label: string;
  keywords: string;
  icon: typeof LayoutDashboard;
  perm: BoolPermKey;
  badge?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, can, logout, toggleLang } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bms_privacy_mode') === '1';
    } catch {
      return false;
    }
  });

  const togglePrivacy = () => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('bms_privacy_mode', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const navGroups = useMemo<NavGroup[]>(() => {
    const groups: NavGroup[] = [
      {
        label: 'General',
        items: [
          { to: '/', label: t('dashboard'), keywords: 'home dashboard overview kpi', icon: LayoutDashboard, perm: 'page_dashboard' },
          { to: '/sales', label: t('sales'), keywords: 'sale memo invoice cash counter nogod draft quote', icon: ShoppingCart, perm: 'page_sales', badge: can('tab_sales_counter') ? 'Counter' : undefined },
          { to: '/purchases', label: t('purchases'), keywords: 'purchase buy stock supplier memo', icon: Truck, perm: 'page_purchases' },
          { to: '/returns', label: 'Returns', keywords: 'return refund exchange credit note', icon: RotateCcw, perm: 'page_returns' },
          { to: '/mobile-services', label: 'Flexiload & MFS', keywords: 'mobile recharge bkash nagad rocket gp bl sim card', icon: Smartphone, perm: 'page_mobile' },
        ],
      },
      {
        label: 'Inventory & Khata',
        items: [
          { to: '/products', label: t('products'), keywords: 'product stock item variant wire coil goj low stock', icon: Package, perm: 'page_products' },
          { to: '/customers', label: t('customers'), keywords: 'customer supplier khata due payment collect electrician technician mistri referrer motorcycle', icon: Users, perm: 'page_customers' },
        ],
      },
      {
        label: 'Accounts',
        items: [
          { to: '/cash', label: t('cashBook'), keywords: 'cash book credit daybook profit loss pnl ledger', icon: BookOpen, perm: 'page_cash', badge: can('view_profit') ? 'P&L' : undefined },
          { to: '/expenses', label: 'Expenses & Assets', keywords: 'expense cost rent salary staff bill fixed asset', icon: Receipt, perm: 'page_expenses' },
          { to: '/balance-sheet', label: 'Capital & Balance', keywords: 'capital balance sheet liability member deposit loan', icon: Landmark, perm: 'page_capital' },
          { to: '/reports', label: t('reports'), keywords: 'report analytics monthly yearly product ledger', icon: BarChart3, perm: 'page_reports' },
        ],
      },
      {
        label: 'System',
        items: [
          { to: '/settings', label: t('settings'), keywords: 'settings backup restore sql users accounts lock', icon: Settings, perm: 'page_settings' },
        ],
      },
    ];

    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => user && can(it.perm)),
      }))
      .filter((g) => g.items.length > 0);
  }, [t, user, can]);

  const flatItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  const jumpMatches = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    if (!q) return flatItems.slice(0, 6);
    return flatItems.filter(
      (it) => it.label.toLowerCase().includes(q) || it.keywords.toLowerCase().includes(q)
    );
  }, [flatItems, jumpQuery]);

  const initials = (user?.name || 'AD')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const canAccounts = user?.role === 'admin' || user?.role === 'accounts';

  return (
    <div className="min-h-screen flex bg-[#f5f6fa]">
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-30 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Crisp White Sidebar (SalesPilot Style) */}
      <aside
        className={`fixed lg:sticky top-0 inset-y-0 left-0 z-40 h-screen w-[244px] bg-white border-r border-[#eceef5] flex flex-col px-3.5 py-4 transition-transform duration-200 print:hidden ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-2 pb-5">
          <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              style={{ background: 'conic-gradient(from 40deg, #6366f1 0deg 265deg, #e0e7ff 265deg 360deg)' }}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white" />
            </span>
            <span className="font-extrabold text-[16px] tracking-tight text-slate-900">
              {t('appName')}
            </span>
          </Link>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto space-y-4 pr-0.5">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all ${
                        active
                          ? 'bg-indigo-500 text-white font-semibold shadow-md shadow-indigo-500/25'
                          : 'text-slate-500 font-medium hover:bg-[#f4f5fb] hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                            active ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-600'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="pt-3 mt-3 border-t border-[#f1f3f9]">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#f4f5f9] hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-[#eceef5] hover:border-rose-200 text-[13px] font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean White Sticky Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-md border-b border-[#eceef5] px-4 md:px-7 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              className="lg:hidden p-2 -ml-1.5 rounded-xl text-slate-600 hover:bg-slate-100"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Quick Jump / Search */}
            <div className="relative w-full max-w-xs hidden sm:block">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] focus-within:border-indigo-300 focus-within:bg-white transition-colors">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={jumpQuery}
                  onFocus={() => setJumpOpen(true)}
                  onBlur={() => setTimeout(() => setJumpOpen(false), 160)}
                  onChange={(e) => {
                    setJumpQuery(e.target.value);
                    setJumpOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && jumpMatches[0]) {
                      navigate(jumpMatches[0].to);
                      setJumpQuery('');
                      setJumpOpen(false);
                    }
                  }}
                  placeholder="Quick jump (Sales, Cash Book, Stock...)"
                  className="w-full bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              {jumpOpen && jumpMatches.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-[#eceef5] shadow-lg py-1.5 z-50">
                  {jumpMatches.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.to}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          navigate(m.to);
                          setJumpQuery('');
                          setJumpOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        <Icon className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-medium">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Quick Actions & Profile */}
          <div className="flex items-center gap-2 shrink-0">
            {can('page_sales') && can('tab_sales_memo') && (
              <Link
                to="/sales"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sale</span>
              </Link>
            )}
            {can('page_sales') && can('tab_sales_counter') && (
              <Link
                to="/sales?tab=counter"
                className="hidden md:inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70 text-xs font-semibold transition-colors"
                title="Quick Walk-in Cash Counter (নগদ)"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>নগদ</span>
              </Link>
            )}
            {can('page_expenses') && (
              <Link
                to="/expenses"
                className="hidden md:inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-[#eceef5] text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Expense</span>
              </Link>
            )}

            <button
              type="button"
              onClick={togglePrivacy}
              className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                privacyMode
                  ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                  : 'bg-[#f8f9fc] border-[#eceef5] text-slate-600 hover:bg-slate-100'
              }`}
              title={privacyMode ? 'Show sensitive amounts' : 'Hide Cash & Profit amounts (Privacy Mode)'}
            >
              {privacyMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-slate-400" />}
              <span className="hidden xl:inline">{privacyMode ? 'Hidden' : 'Hide'}</span>
            </button>

            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[#f8f9fc] hover:bg-slate-100 border border-[#eceef5] text-xs font-semibold text-slate-600 transition-colors"
              title="Switch Language"
            >
              <Languages className="w-3.5 h-3.5 text-slate-400" />
              <span>{i18n.language === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            <div className="hidden sm:flex items-center gap-2.5 pl-2 ml-1 border-l border-[#eceef5]">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                {initials}
              </div>
              <div className="leading-tight">
                <div className="text-[10px] text-slate-400">{t('welcome')}</div>
                <div className="text-xs font-bold text-slate-800">{user?.name}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-7 overflow-y-auto">
          <div className="max-w-[1360px] mx-auto">
            <Outlet context={{ privacyMode }} />
          </div>
        </main>
      </div>
    </div>
  );
}
