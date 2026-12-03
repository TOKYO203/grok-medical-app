import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { apply } from '../dev-runner.js';
import { runDevCommand } from '../lib/dev-run.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

function makeRunnerRoot() {
  const root = makeRepo();
  fs.writeFileSync(path.join(root, 'scripts/generate-routes.mjs'), '// fixture\n', 'utf8');
  fs.writeFileSync(path.join(root, 'scripts/content-quality-check.mjs'), '// fixture\n', 'utf8');
  fs.mkdirSync(path.join(root, 'node_modules/typescript/bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'node_modules/typescript/bin/tsc'), '// fixture\n', 'utf8');
  return root;
}

function fakeSubprocess({ stdout = 'typecheck ok', stderr = '', exitCode = 0, pending = false } = {}) {
  const calls = [];
  const subprocess = {
    async resolveExecutable(name) {
      assert.equal(name, 'node');
      return process.execPath;
    },
    spawn(spec) {
      calls.push(spec);
      const handle = {
        collected: {
          stdout: { readFrom: () => ({ text: stdout, nextOffset: stdout.length, lossy: false }) },
          stderr: { readFrom: () => ({ text: stderr, nextOffset: stderr.length, lossy: false }) },
        },
        done: pending ? new Promise(() => {}) : Promise.resolve({ exitCode, signal: null }),
        terminate() {},
        waitForExit: async () => true,
      };
      return handle;
    },
  };
  return { subprocess, calls };
}

function fakeSandbox(enforcement = 'full') {
  const calls = [];
  const sandbox = {
    async confine(argv, policy, signal) {
      calls.push({ argv, policy, signal });
      return { argv: ['confined', ...argv], enforcement };
    },
  };
  return { sandbox, calls };
}

test('medical_dev_run uses a fixed argv, full sandbox, clean env, and no shell', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess, calls } = fakeSubprocess();
    const { sandbox, calls: sandboxCalls } = fakeSandbox();
    const result = await runDevCommand({
      command: 'typecheck',
      root,
      subprocess,
      sandbox,
      signal: new AbortController().signal,
      agentId: 'session-test',
      config: { timeoutMs: 5000, audit: { enabled: false } },
    });
    assert.equal(result.status, 'PASS');
    assert.equal(result.exitCode, 0);
    assert.equal(result.sandbox.mode, 'workspace-write');
    assert.equal(result.sandbox.enforcement, 'full');
    assert.equal(result.note.includes('npm test'), true);

    const policy = sandboxCalls[0].policy;
    assert.equal(policy.mode, 'workspace-write');
    assert.equal(policy.workspaceRoot, root);
    assert.equal(policy.sessionId, 'session-test');
    assert.equal(sandboxCalls.length, 2);

    assert.equal(calls.length, 2);
    const first = calls[0];
    const second = calls[1];
    assert.equal(Array.isArray(first.argv), true);
    assert.equal(first.argv[0], 'confined');
    assert.equal(first.argv.some(value => value.endsWith('scripts\\generate-routes.mjs') || value.endsWith('scripts/generate-routes.mjs')), true);
    assert.equal(Object.hasOwn(first, 'shell'), false);
    assert.equal(first.cwd, root);
    assert.equal(second.argv[0], 'confined');
    assert.equal(second.argv.some(value => value.endsWith('typescript\\bin\\tsc') || value.endsWith('typescript/bin/tsc')), true);
    assert.equal(second.argv.includes('--noEmit'), true);
    assert.equal(first.argv.some(value => value.includes('npm-cli.js')), false);
    assert.equal(second.argv.some(value => value.includes('npm-cli.js')), false);
    assert.equal(first.env.DEEPSEEK_API_KEY, undefined);
    assert.equal(first.env.OPENAI_API_KEY, undefined);
    assert.equal(first.env.LICENSE_SIGNING_PRIVATE_KEY, undefined);
    assert.equal(first.env.NODE_OPTIONS, undefined);
    assert.equal(path.isAbsolute(first.env.HOME), true);
    assert.equal(result.steps.length, 2);
    assert.deepEqual(result.steps.map(step => step.name), ['routes:generate', 'tsc']);
  } finally {
    cleanRepo(root);
  }
});

test('medical_dev_run refuses tests and arbitrary commands before any process is spawned', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess, calls } = fakeSubprocess();
    const { sandbox } = fakeSandbox();
    await assert.rejects(
      runDevCommand({ command: 'test', root, subprocess, sandbox, signal: new AbortController().signal }),
      /only accepts typecheck, content-check/,
    );
    await assert.rejects(
      runDevCommand({ command: 'node --test', root, subprocess, sandbox, signal: new AbortController().signal }),
      /only accepts typecheck, content-check/,
    );
    assert.equal(calls.length, 0);
  } finally {
    cleanRepo(root);
  }
});

test('content-check runs one fixed script and touches no generated file', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess, calls } = fakeSubprocess({ stdout: '0 erreur' });
    const { sandbox, calls: sandboxCalls } = fakeSandbox();
    const result = await runDevCommand({
      command: 'content-check',
      root,
      subprocess,
      sandbox,
      signal: new AbortController().signal,
      config: { timeoutMs: 5000, audit: { enabled: false } },
    });
    assert.equal(result.status, 'PASS');
    assert.equal(calls.length, 1);
    assert.equal(sandboxCalls.length, 1);
    assert.equal(
      calls[0].argv.some(value => value.endsWith('scripts\\content-quality-check.mjs') || value.endsWith('scripts/content-quality-check.mjs')),
      true,
    );
    assert.equal(calls[0].argv.some(value => value.includes('generate-routes')), false);
    assert.deepEqual(result.steps.map(step => step.name), ['content:check']);
    assert.equal(result.note.includes('writes nothing'), true);
  } finally {
    cleanRepo(root);
  }
});

test('partial sandbox is accepted only when explicitly allowed', async () => {
  const root = makeRunnerRoot();
  try {
    const { sandbox } = fakeSandbox('partial');
    const { subprocess } = fakeSubprocess();
    const result = await runDevCommand({
      command: 'content-check',
      root,
      subprocess,
      sandbox,
      signal: new AbortController().signal,
      config: { allowPartialSandbox: true, audit: { enabled: false } },
    });
    assert.equal(result.sandbox.enforcement, 'partial');
    assert.match(result.sandboxWarning, /Partial sandbox enforcement accepted/);
    assert.equal(result.status, 'PASS');
  } finally {
    cleanRepo(root);
  }
});

test('medical_dev_run fails closed without sandbox or with partial enforcement', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess } = fakeSubprocess();
    await assert.rejects(
      runDevCommand({ command: 'typecheck', root, subprocess, sandbox: undefined, signal: new AbortController().signal }),
      /DEV_SANDBOX_UNAVAILABLE/,
    );

    const { sandbox } = fakeSandbox('partial');
    const missing = fakeSubprocess();
    await assert.rejects(
      runDevCommand({ command: 'typecheck', root, subprocess: missing.subprocess, sandbox, signal: new AbortController().signal }),
      /DEV_SANDBOX_PARTIAL/,
    );
  } finally {
    cleanRepo(root);
  }
});

test('medical_dev_run redacts output that contains secret material', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess } = fakeSubprocess({ stdout: 'token sk-abcdefghijklmnopqrstuvwxyz' });
    const { sandbox } = fakeSandbox();
    const result = await runDevCommand({
      command: 'typecheck',
      root,
      subprocess,
      sandbox,
      signal: new AbortController().signal,
      config: { timeoutMs: 5000, audit: { enabled: false } },
    });
    assert.equal(result.secretRedacted, true);
    assert.equal(result.stdout.includes('sk-abcdefghijklmnopqrstuvwxyz'), false);
    assert.equal(result.stdout, '[REDACTED: possible secret material in command output]');
  } finally {
    cleanRepo(root);
  }
});

test('medical_dev_run times out and terminates the process', async () => {
  const root = makeRunnerRoot();
  try {
    const { subprocess } = fakeSubprocess({ pending: true });
    const { sandbox } = fakeSandbox();
    const result = await runDevCommand({
      command: 'typecheck',
      root,
      subprocess,
      sandbox,
      signal: new AbortController().signal,
      config: { timeoutMs: 50, audit: { enabled: false } },
    });
    assert.equal(result.status, 'TIMEOUT');
    assert.equal(result.timedOut, true);
  } finally {
    cleanRepo(root);
  }
});

test('dev-runner registers the fixed command tool and the scoped test tool', () => {
  const root = makeRunnerRoot();
  try {
    const definitions = [];
    const { subprocess } = fakeSubprocess();
    const { sandbox } = fakeSandbox();
    const ctx = {
      effect(callback) { callback(); },
      tools: { register(definition) { definitions.push(definition); return () => {}; } },
      get(name) {
        if (name === 'subprocess') return subprocess;
        if (name === 'sandbox') return sandbox;
        if (name === 'workingDirectory') return { defaultDirectory: root, ensure: async () => root };
        return undefined;
      },
    };
    apply(ctx, { workspaceRoot: root, audit: { enabled: false }, timeoutMs: 5000 });
    assert.equal(definitions.length, 2);
    const run = definitions.find(definition => definition.name === 'medical_dev_run');
    const tests = definitions.find(definition => definition.name === 'medical_test_run');
    assert.ok(run);
    assert.ok(tests);
    assert.deepEqual(run.parameters.properties.command.enum, ['typecheck', 'content-check', 'lint']);
    assert.equal(run.parameters.additionalProperties, false);
    assert.deepEqual(tests.parameters.required, ['paths']);
    assert.equal(tests.parameters.additionalProperties, false);
  } finally {
    cleanRepo(root);
  }
});
