import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('OpenAPI contract contains core public and protected routes', async () => {
  const spec = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'));
  assert.equal(spec.openapi, '3.0.3');
  for (const path of [
    '/health', '/auth/login', '/auth/register', '/dashboard', '/products', '/forecasts/generate',
    '/billing/checkout', '/billing/invoices', '/billing/invoices/{id}', '/billing/invoices/{id}/void',
  ]) {
    assert.ok(spec.paths[path], `Missing OpenAPI path ${path}`);
  }
  assert.ok(spec.paths['/billing/checkout'].post.parameters.some((parameter) => parameter.name === 'Idempotency-Key'));
  assert.deepEqual(spec.components.schemas.CheckoutRequest.properties.items.items.properties.taxRate.enum, [0, 5, 12, 18, 28]);
});
