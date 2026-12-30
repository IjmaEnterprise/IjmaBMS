import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { firstAllowedRoute } from './lib/permissions';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SettingsPage from './pages/SettingsPage';
import ProductsPage from './pages/ProductsPage';
import CustomersPage from './pages/CustomersPage';
import ExpensesPage from './pages/ExpensesPage';
import MobileServicesPage from './pages/MobileServicesPage';
import ReturnsPage from './pages/ReturnsPage';
import BalanceSheetPage from './pages/BalanceSheetPage';
import ReportsPage from './pages/ReportsPage';
import PurchasesPage from './pages/PurchasesPage';
import SalesPage from './pages/SalesPage';
import CashBookPage from './pages/CashBookPage';

function AppRoutes() {
  const { user, loading, can } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f6fa] text-slate-500 text-sm">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const fallback = firstAllowedRoute(user);

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={can('page_dashboard') ? <DashboardPage /> : <Navigate to={fallback} replace />} />
        <Route path="/products" element={can('page_products') ? <ProductsPage /> : <Navigate to={fallback} replace />} />
        <Route path="/sales" element={can('page_sales') ? <SalesPage /> : <Navigate to={fallback} replace />} />
        <Route path="/purchases" element={can('page_purchases') ? <PurchasesPage /> : <Navigate to={fallback} replace />} />
        <Route path="/customers" element={can('page_customers') ? <CustomersPage /> : <Navigate to={fallback} replace />} />
        <Route path="/expenses" element={can('page_expenses') ? <ExpensesPage /> : <Navigate to={fallback} replace />} />
        <Route path="/mobile-services" element={can('page_mobile') ? <MobileServicesPage /> : <Navigate to={fallback} replace />} />
        <Route path="/daybook" element={<Navigate to={can('page_cash') ? '/cash' : fallback} replace />} />
        <Route path="/returns" element={can('page_returns') ? <ReturnsPage /> : <Navigate to={fallback} replace />} />
        <Route path="/balance-sheet" element={can('page_capital') ? <BalanceSheetPage /> : <Navigate to={fallback} replace />} />
        <Route path="/cash" element={can('page_cash') ? <CashBookPage /> : <Navigate to={fallback} replace />} />
        <Route path="/reports" element={can('page_reports') ? <ReportsPage /> : <Navigate to={fallback} replace />} />
        <Route path="/settings" element={can('page_settings') ? <SettingsPage /> : <Navigate to={fallback} replace />} />
        <Route path="*" element={<Navigate to={fallback} replace />} />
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
