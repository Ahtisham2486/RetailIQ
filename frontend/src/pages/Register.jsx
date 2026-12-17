import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const onChange = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await register(form.name, form.email, form.password);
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
        <Link className="auth-brand" to="/"><span className="brand-mark">R</span><span>RETAIL<span>IQ</span></span></Link>
        <div className="auth-story-content">
          <span className="eyebrow">RETAIL OPERATIONS / INTELLIGENCE PLATFORM</span>
          <h1>Your next best<br />move starts here.</h1>
          <p>Build a clearer picture of store performance with one practical, data-grounded toolkit.</p>
          <div className="auth-feature-list">
            <div><span>01</span><div><strong>Know what is moving</strong><small>Track product performance and sales trends</small></div></div>
            <div><span>02</span><div><strong>Plan before stock runs low</strong><small>Spot risk and estimate upcoming demand</small></div></div>
            <div><span>03</span><div><strong>Keep control of your data</strong><small>Your workspace is private to your account</small></div></div>
          </div>
        </div>
        <div className="auth-story-footer"><span><i /> WORKSPACE PROVISIONING</span><span>RETAILIQ / CONSOLE 01</span></div>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <div className="auth-heading">
            <span className="eyebrow">CREATE A SECURE WORKSPACE</span>
            <h2>Get started</h2>
            <p>Set up your account to start exploring RetailIQ.</p>
          </div>
          <GoogleSignInButton />
          <div className="auth-divider"><span>OR REGISTER WITH EMAIL</span></div>
          <form onSubmit={onSubmit}>
            <label>Your name
              <input name="name" autoComplete="name" value={form.name} onChange={onChange} required />
            </label>
            <label>Email address
              <input name="email" type="email" autoComplete="email" value={form.email} onChange={onChange} required />
            </label>
            <label>Password <span className="input-hint">8+ characters</span>
              <span className="password-field">
                <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={form.password} onChange={onChange} required />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="auth-submit" disabled={busy}>{busy ? 'Creating workspace…' : 'Create my account'}<span aria-hidden="true">→</span></button>
          </form>
          <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
          <p className="auth-security">Protected by HttpOnly session cookies and request verification.</p>
        </div>
      </section>
    </main>
  );
}
