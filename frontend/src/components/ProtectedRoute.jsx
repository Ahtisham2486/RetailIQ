import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

// Wraps pages that need a logged-in user.
export default function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="center">Loading...</p>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
