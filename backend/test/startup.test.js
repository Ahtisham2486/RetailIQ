import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const backendDirectory = dirname(fileURLToPath(new URL('../server.js', import.meta.url)));

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

test('HTTP health stays available while an initial MongoDB connection is retried', async () => {
  const port = await unusedPort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDirectory,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      JWT_SECRET: 'startup-test-secret',
      MONGO_URI: 'mongodb://127.0.0.1:1/retailiq_test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });

  try {
    const deadline = Date.now() + 15000;
    let response;
    while (Date.now() < deadline && !output.includes('MongoDB connection failed; retrying')) {
      if (child.exitCode !== null) break;
      try {
        response = await fetch(`http://127.0.0.1:${port}/api/health`);
      } catch {
        response = null;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    assert.ok(response, `Server did not start listening. Output: ${output}`);
    assert.equal(response.status, 200);
    assert.equal(child.exitCode, null, 'Server exited while retrying the database connection');
    assert.match(output, /MongoDB connection failed; retrying/);
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await exited;
    }
  }
});
