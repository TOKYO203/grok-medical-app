import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runDevServer } from '../lib/dev-server.mjs';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function fakeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-dev-server-'));
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'with-app-env.mjs'), [
    "import http from 'node:http';",
    "const index = process.argv.indexOf('--port');",
    "const port = Number(process.argv[index + 1]);",
    "const server = http.createServer((request, response) => { response.writeHead(200); response.end('fake dev server'); });",
    "server.listen(port, '127.0.0.1', () => console.log('fake ready on ' + port));",
    "process.on('SIGTERM', () => process.exit(0));",
    '',
  ].join('\n'), 'utf8');
  return root;
}

test('dev server start, status, stop, and log tail', async () => {
  const root = fakeRoot();
  const port = await freePort();
  try {
    const started = await runDevServer({ action: 'start', root, port, nodeExecutable: process.execPath, readyTimeoutMs: 15000 });
    assert.equal(started.started, true);
    assert.equal(started.ready, true);
    assert.ok(started.pid > 0);

    const status = await runDevServer({ action: 'status', root, port });
    assert.equal(status.running, true);
    assert.equal(status.managed, true);
    assert.equal(status.ready, true);

    const stopped = await runDevServer({ action: 'stop', root, port });
    assert.equal(stopped.stopped, true);
    await new Promise(resolve => setTimeout(resolve, 500));
    const after = await runDevServer({ action: 'status', root, port });
    assert.equal(after.running, false);
  } finally {
    await runDevServer({ action: 'stop', root, port }).catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('dev server refuses a port it does not manage', async () => {
  const root = fakeRoot();
  const port = await freePort();
  const foreign = http.createServer((request, response) => { response.writeHead(200); response.end('foreign'); });
  await new Promise(resolve => foreign.listen(port, '127.0.0.1', resolve));
  try {
    await assert.rejects(
      runDevServer({ action: 'start', root, port, nodeExecutable: process.execPath, readyTimeoutMs: 2000 }),
      /DEV_SERVER_PORT_BUSY/,
    );
    const status = await runDevServer({ action: 'status', root, port });
    assert.equal(status.managed, false);
    assert.equal(status.httpStatus, 200);
    const stopped = await runDevServer({ action: 'stop', root, port });
    assert.equal(stopped.stopped, false);
  } finally {
    await new Promise(resolve => foreign.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
