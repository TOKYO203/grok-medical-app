import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { isInside, isSecretPath, resolveExistingFile, resolveNewFile } from '../lib/paths.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

test('isInside confines descendants and rejects traversal', () => {
  const root = path.resolve('/repo');
  assert.equal(isInside(root, path.join(root, 'docs', 'a.md')), true);
  assert.equal(isInside(root, root), true);
  assert.equal(isInside(root, path.join(root, '..', 'outside')), false);
  assert.equal(isInside(root, path.resolve('/etc/passwd')), false);
});

test('secret paths are rejected before any read', () => {
  assert.equal(isSecretPath('.env'), true);
  assert.equal(isSecretPath('config/.env.local'), true);
  assert.equal(isSecretPath('keys/id_rsa'), true);
  assert.equal(isSecretPath('cert/server.pem'), true);
  assert.equal(isSecretPath('.git/config'), true);
  assert.equal(isSecretPath('docs/README.md'), false);
});

test('existing-file resolution rejects traversal and symlinks', () => {
  const root = makeRepo();
  try {
    const inside = resolveExistingFile(root, 'docs/README.md');
    assert.equal(inside, path.join(root, 'docs', 'README.md'));
    assert.throws(() => resolveExistingFile(root, '../outside.md'), /escapes|must be/);
    assert.throws(() => resolveExistingFile(root, 'docs/missing.md'), /does not exist/);
  } finally {
    cleanRepo(root);
  }
});

test('new-file resolution keeps the target inside the repository', () => {
  const root = makeRepo();
  try {
    const target = resolveNewFile(root, 'private/content/pathologies/new.json');
    assert.equal(target, path.join(root, 'private/content/pathologies/new.json'));
    assert.throws(() => resolveNewFile(root, '../outside.json'), /escapes/);
  } finally {
    cleanRepo(root);
  }
});
