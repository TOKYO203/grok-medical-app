import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildGuard } from '../lib/guard-core.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

function makeDevRepo() {
  const root = makeRepo();
  for (const relative of ['src', 'tests', 'server', 'src/lib/ecg', 'src/lib/auth', 'src/content/data', 'src/content/calculators']) {
    fs.mkdirSync(path.join(root, relative), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'src/app.ts'), 'export const ok = true\n', 'utf8');
  fs.writeFileSync(path.join(root, 'tests/app.test.ts'), 'export const ok = true\n', 'utf8');
  return root;
}

function exec(name, args = {}) {
  return { name, arguments: args };
}

test('dev guard allows code reads, code/test writes, and fixed typecheck only', () => {
  const root = makeDevRepo();
  try {
    const guard = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(guard.decide(exec('read', { file_path: 'src/app.ts' })), undefined);
    assert.equal(guard.decide(exec('grep', { path: 'src' })), undefined);
    assert.equal(guard.decide(exec('write', { file_path: 'src/app.ts', content: 'x' })), undefined);
    assert.equal(guard.decide(exec('write', { file_path: 'tests/app.test.ts', content: 'x' })), undefined);
    assert.equal(guard.decide(exec('edit', { file_path: 'tests/app.test.ts', old_string: 'x', new_string: 'y' })), undefined);
    assert.equal(guard.decide(exec('write', { file_path: 'tests/fixture.json', content: '{}' })), undefined);
    assert.equal(guard.decide(exec('medical_dev_run', { command: 'typecheck' })), undefined);
  } finally {
    cleanRepo(root);
  }
});

test('dev guard denies secrets, private data, protected modules, and non-code writes', () => {
  const root = makeDevRepo();
  try {
    const guard = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(guard.decide(exec('read', { file_path: '.env' })).info.code, 'PATH_SECRET');
    assert.equal(guard.decide(exec('read', { file_path: 'private/content/pathologies/paludisme.json' })).info.code, 'READ_DENIED_PATH');
    assert.equal(guard.decide(exec('grep', { path: 'private/content' })).info.code, 'READ_DENIED_PATH');
    assert.equal(guard.decide(exec('write', { file_path: 'private/content/pathologies/x.json', content: '{}' })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('write', { file_path: 'docs/x.md', content: 'x' })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('write', { file_path: 'dsh-plugins/medical-studio/x.js', content: 'x' })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('write', { file_path: 'package.json', content: '{}' })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('write', { file_path: 'server/x.ts', content: 'x' })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('write', { file_path: 'src/app.css', content: 'x' })).info.code, 'WRITE_EXTENSION');
    assert.equal(guard.decide(exec('write', { file_path: 'src/lib/ecg/x.ts', content: 'x' })).info.code, 'WRITE_PROTECTED_PATH');
    assert.equal(guard.decide(exec('write', { file_path: 'src/lib/auth/x.ts', content: 'x' })).info.code, 'WRITE_PROTECTED_PATH');
    assert.equal(guard.decide(exec('write', { file_path: 'src/content/data/x.json', content: '{}' })).info.code, 'WRITE_PROTECTED_PATH');
    assert.equal(guard.decide(exec('write', { file_path: 'src/content/calculators/x.ts', content: 'x' })).info.code, 'WRITE_PROTECTED_PATH');
  } finally {
    cleanRepo(root);
  }
});

test('dev guard allows an actual allowed write and blocks a protected write', () => {
  const root = makeDevRepo();
  try {
    const guard = buildGuard({ mode: 'dev', allowedRoot: root });
    const target = path.join(root, 'tests/app.test.ts');
    assert.equal(guard.decide(exec('write', { file_path: 'tests/app.test.ts', content: 'changed by test' })), undefined);
    fs.writeFileSync(target, 'changed by test', 'utf8');
    assert.equal(fs.readFileSync(target, 'utf8'), 'changed by test');

    assert.equal(guard.decide(exec('write', { file_path: 'src/lib/ecg/x.ts', content: 'x' })).info.code, 'WRITE_PROTECTED_PATH');
    assert.equal(fs.existsSync(path.join(root, 'src/lib/ecg/x.ts')), false);
  } finally {
    cleanRepo(root);
  }
});

test('dev guard denies shell, test execution, medical, and delegation tools', () => {
  const root = makeDevRepo();
  try {
    const guard = buildGuard({ mode: 'dev', allowedRoot: root });
    for (const name of ['pwsh', 'bash', 'terminal', 'npm', 'node', 'medical_apply_fiche', 'medical_delegate', 'subagent', 'workflow', 'plugin_manager']) {
      assert.equal(guard.decide(exec(name, {})).info.code, 'TOOL_NOT_ALLOWED', name);
    }
    assert.equal(guard.decide(exec('medical_dev_run', { command: 'test' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');
    assert.equal(guard.decide(exec('medical_dev_run', { command: 'node --test' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');
    assert.equal(guard.decide(exec('web_fetch', { url: 'https://example.com' })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});
