import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';

const oauthMessages = {
  invalid_state: 'Google sign-in expired or could not be verified. Please try again.',
  cancelled: 'Google sign-in was cancelled.',
  failed: 'Google sign-in could not be completed. Try again or use your email and password.',
};

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const oauthResult = searchParams.get('oauth');
    if (oauthResult && oauthMessages[oauthResult]) setError(oauthMessages[oauthResult]);
    if (window.sessionStorage.getItem('retailiq_session_expired') === 'true') {
      window.sessionStorage.removeItem('retailiq_session_expired');
      setError('Your session expired. Sign in again to continue.');
    }
  }, [searchParams]);

  if (user) return <Navigate to="/" replace />;

  const onChange = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link className="auth-brand" to="/"><span className="brand-mark">R</span><span>RETIAL<span>IQ</span></span></Link>
        <div className="auth-story-content">
          <span className="eyebrow">RETAIL OPERATIONS / INTELLIGENCE PLATFORM</span>
          <h1>See the signal.<br />Move with confidence.</h1>
          <p>Unify sales, inventory and demand forecasts in one clear operating picture.</p>
          <div className="auth-feature-list">
            <div><span>01</span><div><strong>Live business pulse</strong><small>Revenue, sell-through and inventory at a glance</small></div></div>
            <div><span>02</span><div><strong>Forecast with context</strong><small>Model-backed demand estimates and baselines</small></div></div>
            <div><span>03</span><div><strong>Operator-ready actions</strong><small>Reorder risk and store insights in one workspace</small></div></div>
          </div>
        </div>
        <div className="auth-story-footer"><span><i /> SYSTEM READY</span><span>RETAILIQ / CONSOLE 01</span></div>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <div className="auth-heading">
            <span className="eyebrow">SECURE WORKSPACE ACCESS</span>
            <h2>Welcome back</h2>
            <p>Sign in to continue to your store intelligence.</p>
          </div>
          <GoogleSignInButton />
          <div className="auth-divider"><span>OR CONTINUE WITH EMAIL</span></div>
          <button
            type="button"
            className="demo-access"
            onClick={() => setForm({ email: 'demo@retailiq.local', password: 'RetailIQ-Demo-2026!' })}
          >
            <span>Explore with demo data</span>
            <small>demo@retailiq.local</small>
          </button>
          <form onSubmit={onSubmit}>
            <label>Email address
              <input name="email" type="email" autoComplete="username" value={form.email} onChange={onChange} required />
            </label>
            <label>Password
              <span className="password-field">
                <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={onChange} required />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="auth-submit" disabled={busy}>{busy ? 'Verifying access…' : 'Sign in to RetailIQ'}<span aria-hidden="true">→</span></button>
          </form>
          <p className="auth-switch">New to RetailIQ? <Link to="/register">Create an account</Link></p>
          <p className="auth-security">Protected by HttpOnly session cookies and request verification.</p>
        </div>
      </section>
    </main>
  );
}
