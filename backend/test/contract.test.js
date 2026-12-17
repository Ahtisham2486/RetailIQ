import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('OpenAPI contract contains core public and protected routes', async () => {
  const spec = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'));
  assert.equal(spec.openapi, '3.0.3');
  for (const path of ['/health', '/auth/login', '/auth/register', '/dashboard', '/products', '/forecasts/generate']) {
    assert.ok(spec.paths[path], `Missing OpenAPI path ${path}`);
  }
});
