import { createContext, useContext, useEffect, useState } from 'react';
import { api, setCsrfToken } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onSessionExpired = () => {
      setCsrfToken(null);
      setUser(null);
    };
    window.addEventListener('retailiq:session-expired', onSessionExpired);
    api('/auth/me')
      .then((data) => {
        setUser(data);
        setCsrfToken(data.csrfToken);
      })
      .catch(() => setCsrfToken(null))
      .finally(() => setLoading(false));
    return () => window.removeEventListener('retailiq:session-expired', onSessionExpired);
  }, []);

  const login = async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setCsrfToken(data.csrfToken);
    setUser(data.user);
  };

  const register = async (name, email, password) => {
    await api('/auth/register', { method: 'POST', body: { name, email, password } });
    await login(email, password);
  };

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
