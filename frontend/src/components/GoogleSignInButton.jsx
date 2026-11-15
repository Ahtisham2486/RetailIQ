import { useEffect, useState } from 'react';

export default function GoogleSignInButton() {
  const [enabled, setEnabled] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    fetch('/api/auth/providers', { credentials: 'same-origin' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error('Provider status is unavailable');
        setEnabled(result.data.google);
      })
      .catch(() => setEnabled(false))
      .finally(() => setChecked(true));
  }, []);

  return (
    <div className="google-signin">
      <button
        className="google-button"
        type="button"
        disabled={!checked || !enabled}
        onClick={() => window.location.assign('/api/auth/google')}
      >
        <span className="google-mark" aria-hidden="true">G</span>
        {checked && enabled ? 'Continue with Google' : 'Google sign-in'}
      </button>
      {checked && !enabled && (
        <p className="small muted">Google OAuth becomes available after its credentials are configured.</p>
      )}
    </div>
  );
}
