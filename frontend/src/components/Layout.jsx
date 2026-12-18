import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';

const links = [
  ['/', 'Dashboard', '01'], ['/products', 'Products', '02'], ['/pos', 'POS', '03'],
  ['/invoices', 'Invoices', '04'], ['/sales', 'Sales', '05'], ['/inventory', 'Inventory', '06'],
  ['/purchasing', 'Purchasing', '07'], ['/forecast', 'Forecast', '08'],
  ['/assistant', 'Assistant', '09'], ['/video', 'Video analytics', '10'],
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const health = useApi('/health/details');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const filteredCommands = useMemo(() => links.filter(([, label]) =>
    label.toLowerCase().includes(commandQuery.trim().toLowerCase())
  ), [commandQuery]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (event.key === 'Escape') setCommandOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openCommand = (to) => {
    setCommandOpen(false);
    setCommandQuery('');
    navigate(to);
  };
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
          <span><strong>RetailIQ</strong><small>STORE INTELLIGENCE</small></span>
        </Link>
        <nav aria-label="Main navigation">
          {links.map(([to, label, code]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              <small>{code}</small>{label}
            </NavLink>
          ))}
        </nav>
        <div className="topbar-tools">
          <button className="command-trigger" onClick={() => setCommandOpen(true)} aria-label="Open command menu">
            <span>Jump</span><kbd>Ctrl K</kbd>
          </button>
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
      {commandOpen && (
        <div className="command-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCommandOpen(false);
        }}>
          <section className="command-palette" role="dialog" aria-modal="true" aria-label="Workspace command menu">
            <div className="command-search">
              <span>⌘</span>
              <input autoFocus value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} placeholder="Jump to a workspace…" />
              <kbd>ESC</kbd>
            </div>
            <div className="command-results">
              {filteredCommands.map(([to, label, code]) => (
                <button key={to} onClick={() => openCommand(to)}>
                  <small>{code}</small><span>{label}</span><b>↗</b>
                </button>
              ))}
              {filteredCommands.length === 0 && <p>No workspace matches “{commandQuery}”.</p>}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
