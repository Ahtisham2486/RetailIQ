import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';

const links = [['/', 'Dashboard'], ['/products', 'Products'], ['/sales', 'Sales import'],
  ['/inventory', 'Inventory'], ['/purchasing', 'Purchasing'], ['/forecast', 'Forecast'], ['/assistant', 'Assistant'], ['/video', 'Video analytics']];

export default function Layout() {
  const { user, logout } = useAuth();
  const health = useApi('/health/details');
  const onLogout = async () => {
    try {
      await logout();
    } catch (error) {
      window.alert(`Your session could not be cleared on the server: ${error.message}`);
    }
  };

  return (
    <>
      <header className="topbar">
        <Link className="app-brand" to="/">
          <span className="brand-mark">R</span>
          <span><strong>Retialiq</strong><small>STORE INTELLIGENCE</small></span>
        </Link>
        <nav aria-label="Main navigation">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>
          ))}
        </nav>
        <div className="topbar-tools">
          <span
            className={`system-status ${health.error || health.data?.status === 'down' ? 'offline' : ''}`}
            title={health.error || `API ${health.data?.status || 'unknown'} · database ${health.data?.database || 'unknown'} · ML ${health.data?.ml?.status || 'unknown'}`}
          >
            <i /> {health.loading ? 'CHECKING' : health.error ? 'API OFFLINE' : health.data?.status === 'ok' ? 'ALL SERVICES READY' : 'DEGRADED'}
          </span>
          <span className="user-chip">
            <span className="user-avatar">{user?.name?.charAt(0)?.toUpperCase() || 'R'}</span>
            <span>{user.name}<small>STORE OWNER</small></span>
          </span>
          <button className="logout-button" onClick={onLogout}>Log out <span aria-hidden="true">↗</span></button>
        </div>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}
