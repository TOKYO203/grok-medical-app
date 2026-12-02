import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { checkPreview, validatePreviewPath, validatePreviewPort } from '../lib/preview-check.mjs';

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
