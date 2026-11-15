let csrfToken = null;

export const setCsrfToken = (token) => {
  csrfToken = token || null;
  localStorage.removeItem('retailiq_token');
};

async function csrfChallenge() {
  const response = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || !json.data?.csrfToken) {
    throw new Error(json?.message || 'Unable to establish a secure session');
  }
  csrfToken = json.data.csrfToken;
  return csrfToken;
}

// Returns the whole JSON ({ success, data, page, total ...}).
export async function apiRaw(path, { method = 'GET', body } = {}) {
  const verb = method.toUpperCase();
  const headers = {};
  const formData = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !formData) headers['Content-Type'] = 'application/json';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(verb)) {
    headers['X-CSRF-Token'] = csrfToken || await csrfChallenge();
  }

  const res = await fetch(`/api${path}`, {
    method: verb,
    headers,
    credentials: 'same-origin',
    body: body === undefined || formData ? body : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.success) {
    const error = new Error(json?.message || 'Request failed');
    error.status = res.status;
    error.code = json?.code;
    throw error;
  }
  return json;
}

export const api = async (path, options) => (await apiRaw(path, options)).data;
