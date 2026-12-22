import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from './AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SettingsPage from './pages/SettingsPage';
import ProductsPage from './pages/ProductsPage';
import CustomersPage from './pages/CustomersPage';
import ExpensesPage from './pages/ExpensesPage';
import MobileServicesPage from './pages/MobileServicesPage';
import DaybookPage from './pages/DaybookPage';
import ReturnsPage from './pages/ReturnsPage';
import BalanceSheetPage from './pages/BalanceSheetPage';
import ReportsPage from './pages/ReportsPage';
import PurchasesPage from './pages/PurchasesPage';
import SalesPage from './pages/SalesPage';
import CashBookPage from './pages/CashBookPage';

function Placeholder({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
      <h1 className="text-xl font-bold text-slate-900 mb-2">{t(titleKey)}</h1>
      <p className="text-sm text-slate-500">{t('comingSoon')}</p>
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const canAccounts = user.role === 'admin' || user.role === 'accounts';

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/purchases" element={canAccounts ? <PurchasesPage /> : <Navigate to="/" replace />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/expenses" element={canAccounts ? <ExpensesPage /> : <Navigate to="/" replace />} />
        <Route path="/mobile-services" element={<MobileServicesPage />} />
        <Route path="/daybook" element={canAccounts ? <DaybookPage /> : <Navigate to="/" replace />} />
        <Route path="/returns" element={<ReturnsPage />} />
        <Route path="/balance-sheet" element={canAccounts ? <BalanceSheetPage /> : <Navigate to="/" replace />} />
        <Route path="/cash" element={canAccounts ? <CashBookPage /> : <Navigate to="/" replace />} />
        <Route path="/reports" element={canAccounts ? <ReportsPage /> : <Navigate to="/" replace />} />
        <Route
          path="/settings"
          element={user.role === 'admin' ? <SettingsPage /> : <Navigate to="/" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
