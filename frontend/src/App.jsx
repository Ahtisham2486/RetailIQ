import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Layout from './components/Layout.jsx';
const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Products = lazy(() => import('./pages/Products.jsx'));
const Sales = lazy(() => import('./pages/Sales.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const Forecast = lazy(() => import('./pages/Forecast.jsx'));
const Assistant = lazy(() => import('./pages/Assistant.jsx'));
const VideoAnalytics = lazy(() => import('./pages/VideoAnalytics.jsx'));
const Operations = lazy(() => import('./pages/Operations.jsx'));
const Pos = lazy(() => import('./pages/Pos.jsx'));
const Invoices = lazy(() => import('./pages/Invoices.jsx'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail.jsx'));

export default function App() {
  return (
    <Suspense fallback={<main className="page"><p className="muted">Loading workspace…</p></main>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/products" element={<Products />} />
            <Route path="/pos" element={<Pos />} />
            <Route path="/invoices" element={<Invoices />} />
            <Route path="/invoices/:id" element={<InvoiceDetail />} />
            <Route path="/sales" element={<Sales />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/purchasing" element={<Operations />} />
            <Route path="/forecast" element={<Forecast />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/video" element={<VideoAnalytics />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
