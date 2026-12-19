import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { testDatabaseUri } from '../testDatabase.js';

process.env.JWT_SECRET ||= 'retailiq-auth-integration-test-secret';
const { default: app } = await import('../app.js');

function cookieHeader(response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0]).join('; ');
}

test('registration, login, owner isolation, and logout use protected sessions', {
  skip: !testDatabaseUri,
}, async () => {
  const suffix = randomUUID();
  const ownerIds = [];
  let server;
  const previousAppOrigin = process.env.APP_ORIGIN;

  await mongoose.connect(testDatabaseUri);
  try {
    await Promise.all([User.init(), Product.init()]);
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      instance.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    process.env.APP_ORIGIN = base;

    const challenge = async () => {
      const response = await fetch(`${base}/api/auth/csrf`);
      assert.equal(response.status, 200);
      return { token: (await response.json()).data.csrfToken, cookies: cookieHeader(response) };
    };
    const post = async (path, body, session) => fetch(`${base}/api${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
        Cookie: session.cookies,
        'X-CSRF-Token': session.token,
      },
      body: JSON.stringify(body),
    });
    const register = async (email, name) => {
      const csrf = await challenge();
      const response = await post('/auth/register', {
        name, email, password: `Integration-${suffix}-Password!`,
      }, csrf);
      assert.equal(response.status, 201);
      return (await response.json()).data;
    };
    const login = async (email) => {
      const csrf = await challenge();
      const response = await post('/auth/login', {
        email, password: `Integration-${suffix}-Password!`,
      }, csrf);
      assert.equal(response.status, 200);
      const body = await response.json();
      return { user: body.data.user, token: body.data.csrfToken, cookies: cookieHeader(response) };
    };

    const owner = await register(`owner-${suffix}@retailiq.local`, 'Primary Store');
    ownerIds.push(owner.id);
    const otherOwner = await register(`other-${suffix}@retailiq.local`, 'Other Store');
    ownerIds.push(otherOwner.id);

    const ownerSession = await login(owner.email.toUpperCase());
    const me = await fetch(`${base}/api/auth/me`, { headers: { Cookie: ownerSession.cookies } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).data.email, owner.email);

    const productResponse = await post('/products', {
      name: 'Owner-only product', sku: `AUTH-${suffix.slice(0, 8)}`, price: 12,
    }, ownerSession);
    assert.equal(productResponse.status, 201);
    const product = (await productResponse.json()).data;

    const otherSession = await login(otherOwner.email);
    const otherProducts = await fetch(`${base}/api/products?limit=100`, {
      headers: { Cookie: otherSession.cookies },
    });
    assert.equal(otherProducts.status, 200);
    assert.equal((await otherProducts.json()).data.length, 0);
    const foreignProduct = await fetch(`${base}/api/products/${product._id}`, {
      headers: { Cookie: otherSession.cookies },
    });
    assert.equal(foreignProduct.status, 404);
    assert.equal((await foreignProduct.json()).code, 'PRODUCT_NOT_FOUND');

    const logout = await post('/auth/logout', {}, ownerSession);
    assert.equal(logout.status, 200);
    assert.match(logout.headers.getSetCookie().join(';'), /accessToken=;/);
    const afterLogout = await fetch(`${base}/api/auth/me`, {
      headers: { Cookie: `csrfToken=${ownerSession.token}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (ownerIds.length) {
      await Promise.all([
        Product.deleteMany({ owner: { $in: ownerIds } }),
        User.deleteMany({ _id: { $in: ownerIds } }),
      ]);
    }
    await mongoose.disconnect();
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
  }
});
