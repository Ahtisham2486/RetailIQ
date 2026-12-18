let csrfToken = null;
const csrfRetryDelays = [1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000];
const retryableCsrfStatuses = new Set([502, 503, 504]);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const setCsrfToken = (token) => {
  csrfToken = token || null;
  localStorage.removeItem('retailiq_token');
};

async function csrfChallenge() {
  for (let attempt = 0; attempt <= csrfRetryDelays.length; attempt += 1) {
    let response;
    try {
      response = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (attempt === csrfRetryDelays.length) {
        throw new Error('The authentication service is taking longer than expected. Please try again.');
      }
      await wait(csrfRetryDelays[attempt]);
      continue;
    }

    const json = await response.json().catch(() => null);
    if (response.ok && json?.success && json.data?.csrfToken) {
      csrfToken = json.data.csrfToken;
      return csrfToken;
    }
    if (!retryableCsrfStatuses.has(response.status)) {
      throw new Error(json?.message || 'Unable to establish a secure session. Please try again.');
    }
    if (attempt === csrfRetryDelays.length) {
      throw new Error('The authentication service is taking longer than expected. Please try again.');
    }
    await wait(csrfRetryDelays[attempt]);
  }
}

// Returns the whole JSON ({ success, data, page, total ...}).
export async function apiRaw(path, { method = 'GET', body, headers: extraHeaders = {} } = {}) {
  const verb = method.toUpperCase();
  const headers = { ...extraHeaders };
  const formData = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !formData && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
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
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.sessionStorage.setItem('retailiq_session_expired', 'true');
      window.dispatchEvent(new Event('retailiq:session-expired'));
    }
    const error = new Error(json?.message || 'Request failed');
    error.status = res.status;
    error.code = json?.code;
    throw error;
  }
  return json;
}

export const api = async (path, options) => (await apiRaw(path, options)).data;
