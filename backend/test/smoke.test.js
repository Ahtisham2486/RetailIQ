// Tests that need NO database: they stop before any query runs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { errorHandler } from '../middleware/errorHandler.js';

process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'production';
const { default: app } = await import('../app.js');
const { requireCsrf } = await import('../middleware/auth.js');

let server, base;
before(() => new Promise((resolve) => {
  server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; resolve(); });
}));
after(() => server.close());

const call = async (path, options = {}) => {
  const res = await fetch(base + path, { headers: { 'Content-Type': 'application/json' }, ...options });
  return { status: res.status, body: await res.json() };
};
const post = async (path, data) => {
  const challenge = await fetch(base + '/api/auth/csrf');
  const { data: { csrfToken } } = await challenge.json();
  const cookie = challenge.headers.get('set-cookie').split(';')[0];
  return call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(data),
  });
};

test('health returns 200', async () => {
  assert.equal(app.get('trust proxy'), 1);
  const r = await call('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
});
test('database connection errors return a retryable service-unavailable response', () => {
  const previousError = console.error;
  console.error = () => {};
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  try {
    errorHandler(
      { name: 'MongooseError', message: 'Operation products.find() buffering timed out after 10000ms' },
      { requestId: 'test-request', method: 'GET', path: '/api/products' },
      response,
      () => {},
    );
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.code, 'DATABASE_UNAVAILABLE');
  } finally {
    console.error = previousError;
  }
});
test('CSRF challenge is random and set as a protected cookie', async () => {
  const first = await fetch(base + '/api/auth/csrf');
  const second = await fetch(base + '/api/auth/csrf');
  const token = (await first.json()).data.csrfToken;
  assert.equal(first.status, 200);
  assert.notEqual(token, (await second.json()).data.csrfToken);
  assert.match(first.headers.get('set-cookie'), /HttpOnly/);
  assert.match(first.headers.get('set-cookie'), /SameSite=Lax/);
  if (process.env.NODE_ENV === 'production') {
    assert.doesNotMatch(first.headers.get('set-cookie'), /Secure/);
  }
});
test('authenticated CSRF cannot be replaced with an unrelated challenge', () => {
  const req = {
    method: 'POST',
    authCsrf: 'session-csrf',
    headers: { cookie: 'csrfToken=unrelated-csrf', 'x-csrf-token': 'unrelated-csrf' },
    get: () => null,
  };
  assert.throws(
    () => requireCsrf(req, {}, () => {}),
    (error) => error.code === 'CSRF_INVALID'
  );
});
test('Google provider status is public and reports disabled until fully configured', async () => {
  const previous = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']
    .map((key) => [key, process.env[key]]);
  process.env.GOOGLE_CLIENT_ID = '';
  process.env.GOOGLE_CLIENT_SECRET = '';
  process.env.GOOGLE_REDIRECT_URI = '';
  try {
    const response = await fetch(base + '/api/auth/providers');
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { google: false });
    const start = await fetch(base + '/api/auth/google', { redirect: 'manual' });
    assert.equal(start.status, 503);
    assert.equal((await start.json()).code, 'OAUTH_NOT_CONFIGURED');
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test('Google OAuth start issues state cookie and builds the authorization-code URL', async () => {
  const previous = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']
    .map((key) => [key, process.env[key]]);
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  process.env.GOOGLE_REDIRECT_URI = 'http://localhost/callback';
  try {
    const response = await fetch(base + '/api/auth/google', { redirect: 'manual' });
    assert.equal(response.status, 302);
    const authorization = new URL(response.headers.get('location'));
    assert.equal(authorization.origin, 'https://accounts.google.com');
    assert.equal(authorization.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
    assert.equal(authorization.searchParams.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
    assert.equal(authorization.searchParams.get('response_type'), 'code');
    assert.match(authorization.searchParams.get('scope'), /openid/);
    assert.equal(authorization.searchParams.get('state').length, 64);
    assert.match(response.headers.get('set-cookie'), /HttpOnly/);
    assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);
    assert.match(response.headers.get('set-cookie'), /Path=\/api\/auth\/google/);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test('Google OAuth callback rejects a missing state before contacting Google', async () => {
  const response = await fetch(base + '/api/auth/google/callback?code=unused&state=invalid', {
    redirect: 'manual',
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/login?oauth=invalid_state');
});
test('login requires a matching CSRF cookie and request header', async () => {
  const r = await call('/api/auth/login', { method: 'POST', body: '{}' });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'CSRF_INVALID');
});
test('state-changing requests reject cross-origin submissions', async () => {
  const r = await call('/api/auth/login', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', Host: 'localhost' },
    body: '{}',
  });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'CSRF_INVALID');
});
test('same-origin requests work with an explicit external port', async () => {
  const challenge = await fetch(base + '/api/auth/csrf');
  const { data: { csrfToken } } = await challenge.json();
  const cookie = challenge.headers.get('set-cookie').split(';')[0];
  const r = await call('/api/auth/login', {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'X-CSRF-Token': csrfToken,
      Origin: base,
      Host: new URL(base).host,
    },
    body: '{}',
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'VALIDATION_ERROR');
});
test('local Vite origin is allowed in development when APP_ORIGIN is unset', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousAppOrigin = process.env.APP_ORIGIN;
  process.env.NODE_ENV = 'development';
  delete process.env.APP_ORIGIN;
  try {
    const challenge = await fetch(base + '/api/auth/csrf');
    const { data: { csrfToken } } = await challenge.json();
    const cookie = challenge.headers.get('set-cookie').split(';')[0];
    const r = await call('/api/auth/register', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
        Origin: 'http://localhost:5173',
        Host: new URL(base).host,
      },
      body: '{}',
    });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'VALIDATION_ERROR');
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
  }
});
test('same-origin requests honor the configured public origin behind a proxy', async () => {
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = 'https://store.example, https://koshurproject.onrender.com';
  try {
    const challenge = await fetch(base + '/api/auth/csrf');
    const { data: { csrfToken } } = await challenge.json();
    const cookie = challenge.headers.get('set-cookie').split(';')[0];
    for (const origin of ['https://store.example', 'https://koshurproject.onrender.com']) {
      const r = await call('/api/auth/login', {
        method: 'POST',
        headers: {
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
          Origin: origin,
          Host: 'api.example',
          'X-Forwarded-Proto': 'https',
        },
        body: '{}',
      });
      assert.equal(r.status, 400);
      assert.equal(r.body.code, 'VALIDATION_ERROR');
    }
  } finally {
    if (previous === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previous;
  }
});
test('API errors are logged with safe request details, not request bodies', async () => {
  const previousAppOrigin = process.env.APP_ORIGIN;
  const previousWarn = console.warn;
  const logs = [];
  process.env.APP_ORIGIN = 'http://localhost:5173';
  console.warn = (...args) => logs.push(args.join(' '));
  try {
    const r = await call('/api/auth/register', {
      method: 'POST',
      headers: { Origin: 'https://attacker.example' },
      body: JSON.stringify({ password: 'must-not-appear-in-logs' }),
    });
    assert.equal(r.status, 403);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /CSRF_INVALID/);
    assert.match(logs[0], /\/api\/auth\/register/);
    assert.match(logs[0], /https:\/\/attacker\.example/);
    assert.doesNotMatch(logs[0], /must-not-appear-in-logs/);
  } finally {
    console.warn = previousWarn;
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
  }
});
test('unknown route outside the API returns a real 404', async () => {
  const r = await call('/nothing');
  assert.equal(r.status, 404);
  assert.equal(r.body.code, 'ROUTE_NOT_FOUND');
});
test('all private API endpoints reject unauthenticated requests', async () => {
  const routes = [
    ['GET', '/api/products'],
    ['GET', '/api/products/export.csv'],
    ['GET', '/api/products/000000000000000000000001'],
    ['POST', '/api/products/import'],
    ['POST', '/api/products'],
    ['PUT', '/api/products/000000000000000000000001'],
    ['DELETE', '/api/products/000000000000000000000001'],
    ['GET', '/api/sales'],
    ['GET', '/api/sales/imports'],
    ['POST', '/api/sales/import/preview'],
    ['POST', '/api/sales/import'],
    ['POST', '/api/sales/imports/000000000000000000000001/undo'],
    ['GET', '/api/inventory/risks'],
    ['GET', '/api/inventory/slow-moving'],
    ['GET', '/api/inventory/movements'],
    ['POST', '/api/inventory/adjustments'],
    ['GET', '/api/forecasts'],
    ['GET', '/api/forecasts/evaluation'],
    ['GET', '/api/forecasts/000000000000000000000001'],
    ['POST', '/api/forecasts/generate'],
    ['GET', '/api/video'],
    ['POST', '/api/video/upload'],
    ['POST', '/api/video/live'],
    ['GET', '/api/video/live/12345678-1234-1234-1234-123456789abc'],
    ['POST', '/api/video/live/12345678-1234-1234-1234-123456789abc/stop'],
    ['GET', '/api/suppliers'],
    ['POST', '/api/suppliers'],
    ['PUT', '/api/suppliers/000000000000000000000001'],
    ['DELETE', '/api/suppliers/000000000000000000000001'],
    ['GET', '/api/purchase-orders'],
    ['POST', '/api/purchase-orders'],
    ['POST', '/api/purchase-orders/000000000000000000000001/order'],
    ['POST', '/api/purchase-orders/000000000000000000000001/receive'],
    ['POST', '/api/purchase-orders/000000000000000000000001/cancel'],
    ['GET', '/api/dashboard'],
    ['POST', '/api/billing/checkout'],
    ['GET', '/api/billing/invoices'],
    ['GET', '/api/billing/invoices/000000000000000000000001'],
    ['POST', '/api/billing/invoices/000000000000000000000001/void'],
    ['POST', '/api/assistant/chat'],
  ];

  for (const [method, path] of routes) {
    const body = ['POST', 'PUT', 'PATCH'].includes(method) ? '{}' : undefined;
    const r = await call(path, { method, body });
    assert.equal(r.status, 401, `${method} ${path}`);
    assert.equal(r.body.code, 'UNAUTHORIZED', `${method} ${path}`);
  }
  const logout = await call('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.status, 401);
  assert.equal(logout.body.code, 'UNAUTHORIZED');
});
test('oversized JSON body is rejected with 413', async () => {
  const r = await post('/api/auth/login', { email: 'a@b.com', password: 'x'.repeat(200000) });
  assert.equal(r.status, 413);
  assert.equal(r.body.code, 'PAYLOAD_TOO_LARGE');
});
test('broken JSON returns 400 INVALID_JSON', async () => {
  const r = await call('/api/auth/login', { method: 'POST', body: '{bad' });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'INVALID_JSON');
});
test('register without fields returns 400', async () => {
  const r = await post('/api/auth/register', {});
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'VALIDATION_ERROR');
});
test('register with short password returns 400', async () => {
  const r = await post('/api/auth/register', { name: 'A', email: 'a@b.com', password: 'abc' });
  assert.equal(r.status, 400);
});
test('register rejects object passwords (NoSQL injection attempt)', async () => {
  const r = await post('/api/auth/register', { name: 'A', email: 'a@b.com', password: { $ne: null } });
  assert.equal(r.status, 400);
});
test('login without fields returns 400', async () => {
  const r = await post('/api/auth/login', {});
  assert.equal(r.status, 400);
});
test('/me without token returns 401', async () => {
  const r = await call('/api/auth/me');
  assert.equal(r.status, 401);
  assert.equal(r.body.code, 'UNAUTHORIZED');
});
test('/me with garbage token returns 401', async () => {
  const r = await call('/api/auth/me', { headers: { Authorization: 'Bearer abc.def.ghi' } });
  assert.equal(r.status, 401);
});
