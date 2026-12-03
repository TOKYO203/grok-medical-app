import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runTestFiles, validateTestPath, validateTestPaths } from '../lib/test-run.mjs';
import { cleanDirectory, fileBackedSubprocess, permissiveSandbox } from './process-harness.mjs';

function makeTestRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-test-run-'));
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'pass.test.mjs'), "import test from 'node:test';\ntest('ok', () => {});\n", 'utf8');
  fs.writeFileSync(path.join(root, 'src', 'fail.test.mjs'), "import test from 'node:test';\ntest('ko', () => { throw new Error('boom'); });\n", 'utf8');
  fs.writeFileSync(path.join(root, 'scripts', 'business-model.test.mjs'), "import test from 'node:test';\ntest('ok', () => {});\n", 'utf8');
  return root;
}

test('test paths must be explicit files under src, tests or scripts', () => {
  const root = makeTestRepo();
  try {
    assert.equal(validateTestPath('src/pass.test.mjs', root).ok, true);
    assert.equal(validateTestPath('tests/pass.test.mjs', root).code, 'TEST_PATH_MISSING');
    assert.equal(validateTestPath('scripts/business-model.test.mjs', root).ok, true);
    assert.equal(validateTestPath('docs/pass.test.mjs', root).code, 'TEST_PATH_OUTSIDE_SCOPE');
    assert.equal(validateTestPath('src/pass.mjs', root).code, 'TEST_PATH_NOT_TEST');
    assert.equal(validateTestPath('../pass.test.mjs', root).code, 'TEST_PATH_INVALID');
    assert.equal(validateTestPaths([], root).code, 'TEST_PATHS_REQUIRED');
    assert.equal(validateTestPaths(Array.from({ length: 11 }, (_, i) => 'src/' + i + '.test.mjs'), root).code, 'TEST_PATHS_TOO_MANY');
  } finally {
    cleanDirectory(root);
  }
});

test('scoped tests run through the sandbox and report PASS or FAIL', async () => {
  const root = makeTestRepo();
  try {
    const pass = await runTestFiles({
      paths: ['src/pass.test.mjs'],
      root,
      subprocess: fileBackedSubprocess(),
      sandbox: permissiveSandbox(),
      agentId: 'test-agent',
      config: { audit: { enabled: false } },
    });
    assert.equal(pass.status, 'PASS');
    assert.equal(pass.exitCode, 0);
    assert.deepEqual(pass.files, ['src/pass.test.mjs']);

    const fail = await runTestFiles({
      paths: ['src/fail.test.mjs'],
      root,
      subprocess: fileBackedSubprocess(),
      sandbox: permissiveSandbox(),
      agentId: 'test-agent',
      config: { audit: { enabled: false } },
    });
    assert.equal(fail.status, 'FAIL');
    assert.notEqual(fail.exitCode, 0);
    assert.match(fail.stdout + fail.stderr, /boom/);
  } finally {
    cleanDirectory(root);
  }
});

test('scoped tests accept a partial sandbox only when explicitly allowed', async () => {
  const root = makeTestRepo();
  try {
    const partial = { async confine(argv) { return { argv: [...argv], enforcement: 'partial' }; } };
    const result = await runTestFiles({
      paths: ['src/pass.test.mjs'],
      root,
      subprocess: fileBackedSubprocess(),
      sandbox: partial,
      agentId: 'test-agent',
      config: { allowPartialSandbox: true, audit: { enabled: false } },
    });
    assert.equal(result.status, 'PASS');
    assert.equal(result.sandbox.enforcement, 'partial');
    assert.match(result.sandboxWarning, /Partial sandbox enforcement accepted/);

    await assert.rejects(
      runTestFiles({
        paths: ['src/pass.test.mjs'],
        root,
        subprocess: fileBackedSubprocess(),
        sandbox: partial,
        agentId: 'test-agent',
        config: { audit: { enabled: false } },
      }),
      /TEST_SANDBOX_PARTIAL/,
    );
  } finally {
    cleanDirectory(root);
  }
});

test('scoped tests fail closed without a sandbox', async () => {
  const root = makeTestRepo();
  try {
    await assert.rejects(
      runTestFiles({
        paths: ['src/pass.test.mjs'],
        root,
        subprocess: fileBackedSubprocess(),
        sandbox: undefined,
        agentId: 'test-agent',
        config: { audit: { enabled: false } },
      }),
      /TEST_SANDBOX_UNAVAILABLE/,
    );
  } finally {
    cleanDirectory(root);
  }
});
