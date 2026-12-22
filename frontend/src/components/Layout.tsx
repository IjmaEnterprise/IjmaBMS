import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Languages,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../AuthContext';

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, logout, toggleLang } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  const navItems = [
    { to: '/', label: t('dashboard'), icon: LayoutDashboard, roles: ['admin', 'sales', 'accounts'] },
    { to: '/products', label: t('products'), icon: Package, roles: ['admin', 'sales', 'accounts'] },
    { to: '/sales', label: t('sales'), icon: ShoppingCart, roles: ['admin', 'sales', 'accounts'] },
    { to: '/purchases', label: t('purchases'), icon: Truck, roles: ['admin', 'accounts'] },
    { to: '/customers', label: t('customers'), icon: Users, roles: ['admin', 'sales', 'accounts'] },
    { to: '/expenses', label: 'Expenses & Assets', icon: Wallet, roles: ['admin', 'accounts'] },
    { to: '/mobile-services', label: 'Flexiload & MFS', icon: Wallet, roles: ['admin', 'sales', 'accounts'] },
    { to: '/daybook', label: 'Day-Book', icon: BarChart3, roles: ['admin', 'accounts'] },
    { to: '/returns', label: 'Returns', icon: ShoppingCart, roles: ['admin', 'sales', 'accounts'] },
    { to: '/balance-sheet', label: 'Capital & Balance', icon: BarChart3, roles: ['admin', 'accounts'] },
    { to: '/cash', label: t('cashBook'), icon: BookOpen, roles: ['admin', 'accounts'] },
    { to: '/reports', label: t('reports'), icon: BarChart3, roles: ['admin', 'accounts'] },
    { to: '/settings', label: t('settings'), icon: Settings, roles: ['admin'] },
  ].filter((item) => user && item.roles.includes(user.role));

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-20 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-30 w-64 bg-slate-900 text-slate-100 flex flex-col transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
          <span className="font-bold text-lg tracking-tight text-amber-400">{t('appName')}</span>
          <button className="lg:hidden text-slate-400" onClick={() => setOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 text-xs text-slate-400">
          <div className="font-medium text-slate-200">{user?.name}</div>
          <div className="capitalize">{t('role')}: {user?.role}</div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
          <button
            className="lg:hidden p-2 -ml-2 text-slate-600"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden lg:block text-sm text-slate-500">
            {t('welcome')}, <span className="font-medium text-slate-800">{user?.name}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleLang}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Languages className="w-4 h-4" />
              {i18n.language === 'en' ? 'বাংলা' : 'English'}
            </button>

            <button
              onClick={logout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">{t('logout')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
