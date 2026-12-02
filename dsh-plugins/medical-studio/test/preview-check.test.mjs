import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkPreview, validatePreviewPath, validatePreviewPort } from '../lib/preview-check.mjs';
import { capturePreview, validateViewport } from '../lib/preview-screenshot.mjs';

function startServer(handler) {
  return new Promise(resolve => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('preview paths and ports are validated', () => {
  assert.equal(validatePreviewPath('/pathologie/eclampsie?vue=fiche'), '/pathologie/eclampsie?vue=fiche');
  assert.equal(validatePreviewPath(''), '/');
  assert.throws(() => validatePreviewPath('pathologie'), /PREVIEW_PATH_INVALID/);
  assert.throws(() => validatePreviewPath('/a/../b'), /PREVIEW_PATH_INVALID/);
  assert.throws(() => validatePreviewPath('//evil'), /PREVIEW_PATH_INVALID/);
  assert.equal(validatePreviewPort(8081), 8081);
  assert.equal(validatePreviewPort(undefined), 8080);
  assert.throws(() => validatePreviewPort(0), /PREVIEW_PORT_INVALID/);
  assert.throws(() => validatePreviewPort(70000), /PREVIEW_PORT_INVALID/);
});

test('screenshot viewports are validated', () => {
  assert.equal(validateViewport(undefined), 'desktop');
  assert.equal(validateViewport('desktop'), 'desktop');
  assert.equal(validateViewport('mobile'), 'mobile');
  assert.throws(() => validateViewport('tablet'), /PREVIEW_VIEWPORT_INVALID/);
});

test('capturePreview writes a screenshot and reports console errors', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-preview-shot-'));
  const callbacks = new Map();
  const page = {
    on(event, callback) { callbacks.set(event, callback); },
    async goto() {},
    async waitForTimeout() {},
    async title() { return 'Éclampsie — Optimus'; },
    locator() { return { innerText: async () => 'Fiche éclampsie' }; },
    async screenshot({ path: target }) { fs.writeFileSync(target, 'png'); },
  };
  const browser = { async newPage() { return page; }, async close() {} };
  const chromium = { async launch() { return browser; } };
  try {
    const shot = await capturePreview({ port: 8080, path: '/pathologie/eclampsie', viewport: 'mobile', root, chromium });
    assert.ok(fs.existsSync(shot.path));
    assert.equal(shot.viewport, 'mobile');
    assert.equal(shot.title, 'Éclampsie — Optimus');
    assert.deepEqual(shot.consoleErrors, []);
    assert.deepEqual(shot.pageErrors, []);
    assert.match(shot.note, /anonymous headless/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('checkPreview reports status, title, and expected text', async () => {
  const server = await startServer((request, response) => {
    if (request.url.startsWith('/pathologie/eclampsie')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><head><title>Éclampsie — Optimus</title></head><body><h1>Fiche éclampsie</h1><p>Sulfate de magnésium</p></body></html>');
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });
  const port = server.address().port;
  try {
    const found = await checkPreview({ port, path: '/pathologie/eclampsie?vue=fiche', expect: 'éclampsie' });
    assert.equal(found.status, 200);
    assert.equal(found.ok, true);
    assert.match(found.title, /Éclampsie/);
    assert.equal(found.expectFound, true);
    assert.match(found.snippet, /Sulfate de magnésium/);
    assert.match(found.note, /no screenshot/);

    const missing = await checkPreview({ port, path: '/missing', expect: 'éclampsie' });
    assert.equal(missing.status, 404);
    assert.equal(missing.ok, false);
    assert.equal(missing.expectFound, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
