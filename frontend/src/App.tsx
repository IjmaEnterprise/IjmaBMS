import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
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
  const { user, loading } = useAuth();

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
        {/* Duplicate Day-Book redirected cleanly to the unified Cash & Credit Book */}
        <Route path="/daybook" element={<Navigate to="/cash" replace />} />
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
