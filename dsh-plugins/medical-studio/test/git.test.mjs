import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runGitAction } from '../lib/git-run.mjs';
import {
  GIT_ACTIONS,
  normalizeRelativePath,
  parseStatus,
  validateBranchName,
  validateCommitMessage,
  validateCommitPath,
  validateCommitPaths,
  validatePrBody,
  validatePrTitle,
} from '../lib/git-policy.mjs';
import { cleanDirectory, fileBackedSubprocess, makeGitRepo, permissiveSandbox, runDirect } from './process-harness.mjs';

const baseConfig = { audit: { enabled: false } };

function action(root, args) {
  return runGitAction({
    action: args.action,
    root,
    args,
    subprocess: fileBackedSubprocess(),
    sandbox: permissiveSandbox(),
    agentId: 'test-agent',
    config: baseConfig,
  });
}

function writeFile(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

function fakeHandle(stdout, exitCode = 0, stderr = '') {
  return {
    collected: {
      stdout: { readFrom: () => ({ text: stdout, nextOffset: 0, lossy: false }) },
      stderr: { readFrom: () => ({ text: stderr, nextOffset: 0, lossy: false }) },
    },
    done: Promise.resolve({ exitCode, signal: null }),
    terminate() {},
    waitForExit: async () => true,
  };
}

test('policy: conventional message, hub branch, scoped paths', () => {
  assert.equal(validateCommitMessage('feat(hub): add dashboard').ok, true);
  assert.equal(validateCommitMessage('add stuff').code, 'GIT_MESSAGE_FORMAT');
  assert.equal(validateCommitMessage('fix: ' + 'x'.repeat(120)).code, 'GIT_MESSAGE_FORMAT');

  assert.equal(validateBranchName('medical-hub/corpus-triage').ok, true);
  assert.equal(validateBranchName('main').code, 'GIT_BRANCH_PROTECTED');
  assert.equal(validateBranchName('feature/x', { requireHubPattern: true }).code, 'GIT_BRANCH_NOT_HUB');
  assert.equal(validateBranchName('../evil').code, 'GIT_BRANCH_INVALID');
  assert.equal(validateBranchName('-flag').code, 'GIT_BRANCH_INVALID');

  assert.equal(normalizeRelativePath('src/lib/a.ts'), 'src/lib/a.ts');
  assert.equal(normalizeRelativePath('../outside'), null);
  assert.equal(normalizeRelativePath('src\\lib\\a.ts'), 'src/lib/a.ts');
  assert.equal(normalizeRelativePath('src/*.ts'), null);
  assert.equal(normalizeRelativePath('/etc/passwd'), null);

  assert.equal(validatePrTitle('Hub: dashboard et triage').ok, true);
  assert.equal(validatePrTitle('no').code, 'GIT_PR_TITLE_INVALID');
  assert.equal(validatePrBody('x'.repeat(4001)).code, 'GIT_PR_BODY_TOO_LONG');
});

test('policy: only public/nosographie is added to the commit scope, never another public path', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-policy-'));
  try {
    const allowed = [
      'public/nosographie/CREDITS.md',
      'public/nosographie/neurologie.jpg',
      'public/nosographie/avis/photo.webp',
      'src/routes/nosographie.tsx',
      'tests/example.test.ts',
    ];
    for (const file of allowed) {
      const result = validateCommitPath(file, root);
      assert.equal(result.ok, true, file + ' must be allowed');
      assert.equal(result.path, file);
    }

    // Backslashes are normalized first, then checked against the same prefixes.
    assert.equal(validateCommitPath('public\\nosographie\\CREDITS.md', root).ok, true);

    const refused = {
      'public/index.html': 'GIT_PATH_OUTSIDE_SCOPE',
      'public/images/logo.png': 'GIT_PATH_OUTSIDE_SCOPE',
      'public/nosographie-malicious/file.txt': 'GIT_PATH_OUTSIDE_SCOPE',
      'public/nosographie-assets/file.png': 'GIT_PATH_OUTSIDE_SCOPE',
      'public/nosographieX/file.png': 'GIT_PATH_OUTSIDE_SCOPE',
      'public/../src/secrets.txt': 'GIT_PATH_INVALID',
      'public/./nosographie/CREDITS.md': 'GIT_PATH_INVALID',
      'public/nosographie/../../src/a.ts': 'GIT_PATH_INVALID',
      '../outside/file.txt': 'GIT_PATH_INVALID',
      '/etc/passwd': 'GIT_PATH_INVALID',
      'C:/Windows/win.ini': 'GIT_PATH_INVALID',
    };
    for (const [file, code] of Object.entries(refused)) {
      const result = validateCommitPath(file, root);
      assert.equal(result.ok, false, file + ' must be refused');
      assert.equal(result.code, code, file + ' => ' + result.code);
    }

    // A directory is never a commit path, even under an allowed prefix.
    fs.mkdirSync(path.join(root, 'public/nosographie'), { recursive: true });
    assert.equal(validateCommitPath('public/nosographie', root).code, 'GIT_PATH_IS_DIRECTORY');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('policy: commit paths validate the whole list before staging', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-policy-'));
  try {
    const ok = validateCommitPaths(
      ['public/nosographie/CREDITS.md', 'public/nosographie/neurologie.jpg', 'src/routes/nosographie.tsx'],
      root,
    );
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.paths, ['public/nosographie/CREDITS.md', 'public/nosographie/neurologie.jpg', 'src/routes/nosographie.tsx']);

    // One refused path rejects the whole list (no partial commit).
    const mixed = validateCommitPaths(['public/nosographie/CREDITS.md', 'public/images/logo.png'], root);
    assert.equal(mixed.ok, false);
    assert.equal(mixed.code, 'GIT_PATH_OUTSIDE_SCOPE');

    const traversal = validateCommitPaths(['public/nosographie/CREDITS.md', 'public/../src/secrets.txt'], root);
    assert.equal(traversal.ok, false);
    assert.equal(traversal.code, 'GIT_PATH_INVALID');

    assert.equal(validateCommitPaths([], root).code, 'GIT_PATHS_REQUIRED');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('policy: a symbolic link under an allowed prefix is refused', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-policy-'));
  try {
    fs.mkdirSync(path.join(root, 'public/nosographie'), { recursive: true });
    fs.writeFileSync(path.join(root, 'target.txt'), 'x', 'utf8');
    try {
      fs.symlinkSync(path.join(root, 'target.txt'), path.join(root, 'public/nosographie/link.md'), 'file');
    } catch (error) {
      t.skip('symbolic links unavailable on this platform: ' + (error && error.code));
      return;
    }
    const result = validateCommitPath('public/nosographie/link.md', root);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'GIT_PATH_SYMLINK');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('policy: parseStatus reads branch, upstream, and dirty files', () => {
  const parsed = parseStatus('## main...origin/main [ahead 2, behind 1]\u0000 M src/a.ts\u0000?? docs/new.md\u0000');
  assert.equal(parsed.branch, 'main');
  assert.equal(parsed.upstream, 'origin/main');
  assert.equal(parsed.ahead, 2);
  assert.equal(parsed.behind, 1);
  assert.deepEqual(parsed.files.map(file => file.path), ['src/a.ts', 'docs/new.md']);
});

test('git status and diff inspect the real repository', async () => {
  const root = makeGitRepo();
  try {
    writeFile(root, 'src/a.ts', 'export const a = 2\n');
    const status = await action(root, { action: 'status' });
    assert.equal(status.branch, 'main');
    assert.equal(status.clean, false);
    assert.equal(status.files.some(file => file.path === 'src/a.ts'), true);

    const diff = await action(root, { action: 'diff', paths: ['src/a.ts'] });
    assert.match(diff.stat, /src\/a\.ts/);
    assert.match(diff.patch, /export const a = 2/);

    const log = await action(root, { action: 'log', limit: 1 });
    assert.equal(log.commits.length, 1);
    assert.match(log.commits[0].subject, /chore: initial/);
  } finally {
    cleanDirectory(root);
  }
});

test('commit refuses main and paths outside the allowed scope', async () => {
  const root = makeGitRepo();
  try {
    await assert.rejects(action(root, { action: 'commit', message: 'feat: a', paths: ['src/a.ts'] }), /GIT_BRANCH_PROTECTED/);
    await action(root, { action: 'branch', name: 'medical-hub/scope' });
    writeFile(root, 'public/evil.mjs', 'process.exit(0)\n');
    await assert.rejects(action(root, { action: 'commit', message: 'chore: evil', paths: ['public/evil.mjs'] }), /GIT_PATH_OUTSIDE_SCOPE/);
  } finally {
    cleanDirectory(root);
  }
});

test('commit creates a medical-hub branch commit and refuses secrets', async () => {
  const root = makeGitRepo();
  try {
    const branch = await action(root, { action: 'branch', name: 'medical-hub/test' });
    assert.equal(branch.branch, 'medical-hub/test');
    assert.equal(branch.created, true);

    writeFile(root, 'src/a.ts', 'export const a = 3\n');
    const commit = await action(root, { action: 'commit', message: 'feat(hub): update a', paths: ['src/a.ts'] });
    assert.equal(commit.status, 'committed');
    assert.match(commit.hash, /^[a-f0-9]{40}$/);
    assert.deepEqual(commit.files, ['src/a.ts']);

    writeFile(root, 'src/leak.ts', 'const key = "-----BEGIN RSA PRIVATE KEY-----"\n');
    await assert.rejects(action(root, { action: 'commit', message: 'feat: leak', paths: ['src/leak.ts'] }), /GIT_DIFF_SECRET/);
    const after = await action(root, { action: 'status' });
    assert.equal(after.files.some(file => file.path === 'src/leak.ts'), true, 'a refused secret stays unstaged');
  } finally {
    cleanDirectory(root);
  }
});

test('commit accepts the removal of a privileged key name but still refuses an assigned value', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/env-name' });

    // A variable NAME is not secret material: adding it must be committable.
    writeFile(root, 'src/env.ts', 'export const key = env("SUPABASE_SERVICE_ROLE_KEY");\n');
    const added = await action(root, { action: 'commit', message: 'feat(hub): read the service key name', paths: ['src/env.ts'] });
    assert.equal(added.status, 'committed');

    // Removing the line puts the name on a "-" line of the diff: the very act
    // of removing the reference used to be refused. It must commit.
    writeFile(root, 'src/env.ts', 'export const key = env("PUBLIC_KEY");\n');
    const removed = await action(root, { action: 'commit', message: 'fix(hub): drop the service key name', paths: ['src/env.ts'] });
    assert.equal(removed.status, 'committed');

    // An assigned value is still a credential and still blocks.
    writeFile(root, 'src/leak.ts', 'SUPABASE_SERVICE_ROLE_KEY=' + 'e'.repeat(32) + '\n');
    await assert.rejects(action(root, { action: 'commit', message: 'feat: leak', paths: ['src/leak.ts'] }), /GIT_DIFF_SECRET/);
  } finally {
    cleanDirectory(root);
  }
});

test('the contract tests and package.json are committable, and revert restores a committed change', async () => {
  const root = makeGitRepo();
  try {
    assert.equal(GIT_ACTIONS.includes('revert'), true);
    assert.equal(validateCommitPaths(['scripts/auth-runtime.test.mjs', 'package.json'], root).ok, true);

    await action(root, { action: 'branch', name: 'medical-hub/revert' });
    writeFile(root, 'src/a.ts', 'export const a = 1\n');
    await action(root, { action: 'commit', message: 'feat(hub): a one', paths: ['src/a.ts'] });
    writeFile(root, 'src/a.ts', 'export const a = 2\n');
    const second = await action(root, { action: 'commit', message: 'feat(hub): a two', paths: ['src/a.ts'] });
    assert.equal(second.status, 'committed');

    const reverted = await action(root, { action: 'revert', commit: second.hash });
    assert.equal(reverted.status, 'reverted');
    assert.equal(fs.readFileSync(path.join(root, 'src/a.ts'), 'utf8').replace(/\r\n/g, '\n'), 'export const a = 1\n');
  } finally {
    cleanDirectory(root);
  }
});

test('unstage clears only the declared paths and keeps the working tree', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/unstage' });
    writeFile(root, 'src/a.ts', 'export const a = 21\n');
    writeFile(root, 'src/b.ts', 'export const b = 22\n');
    runDirect('git', ['add', 'src/a.ts', 'src/b.ts'], root);

    const result = await action(root, { action: 'unstage', paths: ['src/a.ts'] });
    assert.equal(result.status, 'unstaged');
    assert.deepEqual(result.paths, ['src/a.ts']);
    assert.deepEqual(result.stillStaged, []);

    const staged = runDirect('git', ['diff', '--cached', '--name-only'], root).stdout.trim();
    assert.equal(staged, 'src/b.ts');
    assert.equal(fs.existsSync(path.join(root, 'src/a.ts')), true, 'the working tree file is preserved');
  } finally {
    cleanDirectory(root);
  }
});

test('a content commit accepts a partial sandbox only when explicitly allowed', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/partial' });
    writeFile(root, 'private/content/pathologies/x.json', '{"title":"X"}\n');
    writeFile(root, 'scripts/content-quality-check.mjs', 'process.exit(0)\n');
    writeFile(root, 'scripts/content-images-check.mjs', 'process.exit(0)\n');

    const partial = { async confine(argv) { return { argv: [...argv], enforcement: 'partial' }; } };
    const run = config => runGitAction({
      action: 'commit',
      root,
      args: { message: 'fix(content): partial sandbox', paths: ['private/content/pathologies/x.json'] },
      subprocess: fileBackedSubprocess(),
      sandbox: partial,
      agentId: 'test',
      config,
    });

    await assert.rejects(run({ audit: { enabled: false } }), /GIT_SANDBOX_PARTIAL/);

    const committed = await run({ audit: { enabled: false }, allowPartialSandbox: true });
    assert.equal(committed.status, 'committed');
    assert.equal(committed.contentCheck.status, 'PASS');
    assert.match(String(committed.contentCheck.sandboxWarning), /Partial sandbox/);
  } finally {
    cleanDirectory(root);
  }
});

test('a refused commit names the stray staged files and the unstage remedy', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/stray' });
    writeFile(root, 'src/a.ts', 'export const a = 31\n');
    writeFile(root, 'src/b.ts', 'export const b = 32\n');
    runDirect('git', ['add', 'src/b.ts'], root);
    await assert.rejects(
      action(root, { action: 'commit', message: 'feat: stray', paths: ['src/a.ts'] }),
      /GIT_STAGED_OUTSIDE_PATHS.*medical_git unstage/,
    );
  } finally {
    cleanDirectory(root);
  }
});


test('a content commit runs the corpus lint and refuses a FAIL', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/content' });
    writeFile(root, 'private/content/pathologies/x.json', '{"title":"X"}\n');
    fs.writeFileSync(path.join(root, 'scripts', 'content-images-check.mjs'), 'process.exit(0)\n', 'utf8');
    fs.writeFileSync(path.join(root, 'scripts', 'content-quality-check.mjs'), 'process.exit(1)\n', 'utf8');
    await assert.rejects(
      action(root, { action: 'commit', message: 'fix(content): ajouter x', paths: ['private/content/pathologies/x.json'] }),
      /GIT_CONTENT_CHECK_FAILED/,
    );

    fs.writeFileSync(path.join(root, 'scripts', 'content-quality-check.mjs'), 'process.exit(0)\n', 'utf8');
    const commit = await action(root, { action: 'commit', message: 'fix(content): ajouter x', paths: ['private/content/pathologies/x.json'] });
    assert.equal(commit.status, 'committed');
    assert.equal(commit.contentCheck.status, 'PASS');
  } finally {
    cleanDirectory(root);
  }
});

test('a content commit refuses a fiche whose image licence is not publishable', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/images' });
    writeFile(root, 'private/content/signes/x.json', '{"images":[]}\n');
    writeFile(root, 'scripts/content-quality-check.mjs', 'process.exit(0)\n');
    writeFile(root, 'scripts/content-images-check.mjs', 'console.log("FAIL licence"); process.exit(1)\n');

    await assert.rejects(
      action(root, { action: 'commit', message: 'fix(content): bad image', paths: ['private/content/signes/x.json'] }),
      /GIT_IMAGE_LICENSE_BLOCKED/,
    );
    const after = await action(root, { action: 'status' });
    assert.equal(
      after.files.some(file => file.path === 'private/content/signes/x.json'),
      true,
      'a refused image commit unstages the fiche',
    );
  } finally {
    cleanDirectory(root);
  }
});

test('checks reads required CI checks and falls back to every check', async () => {
  const root = makeGitRepo();
  try {
    const real = fileBackedSubprocess();
    let required = [{ name: 'Build prod', state: 'SUCCESS', bucket: 'pass', workflow: 'CI', link: 'https://example.invalid/1' }];
    let all = [...required, { name: 'Vercel', state: 'FAILURE', bucket: 'fail', workflow: '', link: 'https://example.invalid/2' }];
    let requiredEmpty = false;
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv[0] === 'gh') {
          const isRequired = spec.argv.includes('--required');
          const payload = requiredEmpty && isRequired ? [] : isRequired ? required : all;
          return fakeHandle(JSON.stringify(payload));
        }
        return real.spawn(spec);
      },
    };
    const run = () => runGitAction({
      action: 'checks', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
    });

    const green = await run();
    assert.equal(green.status, 'green');
    assert.equal(green.mode, 'required');
    assert.equal(green.summary.pass, 1);
    assert.equal(green.summary.total, 1);

    required = [{ name: 'Suite de tests', state: 'FAILURE', bucket: 'fail', workflow: 'CI', link: '' }];
    all = [...required, { name: 'Vercel', state: 'FAILURE', bucket: 'fail', workflow: '', link: '' }];
    const red = await run();
    assert.equal(red.status, 'red');
    assert.equal(red.summary.fail, 1);

    requiredEmpty = true;
    const fallback = await run();
    assert.equal(fallback.mode, 'all');
    assert.equal(fallback.status, 'red');
    assert.equal(fallback.summary.total, 2);
  } finally {
    cleanDirectory(root);
  }
});

test('branch starts from origin/main by default, not a stale HEAD', async () => {
  const root = makeGitRepo();
  try {
    const first = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    writeFile(root, 'src/a.ts', 'export const a = 9\n');
    runDirect('git', ['add', 'src/a.ts'], root);
    runDirect('git', ['commit', '-q', '-m', 'feat: second'], root);
    runDirect('git', ['update-ref', 'refs/remotes/origin/main', first], root);

    const result = await action(root, { action: 'branch', name: 'medical-hub/fresh' });
    assert.equal(result.base, 'origin/main');
    assert.equal(runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim(), first);
    assert.equal(runDirect('git', ['log', '-1', '--format=%s'], root).stdout.trim(), 'chore: initial');
  } finally {
    cleanDirectory(root);
  }
});

test('sync fast-forwards main from origin/main', async () => {
  const root = makeGitRepo();
  try {
    const head = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    runDirect('git', ['update-ref', 'refs/remotes/origin/main', head], root);
    const real = fileBackedSubprocess();
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv.includes('fetch')) return fakeHandle('');
        return real.spawn(spec);
      },
    };
    const result = await runGitAction({
      action: 'sync', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
    });
    assert.equal(result.status, 'up-to-date');
    assert.equal(result.base, 'origin/main');
    assert.equal(result.auth, 'configured');
  } finally {
    cleanDirectory(root);
  }
});

test('merge accepts only a clean, green, explicit merge', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/merge' });
    writeFile(root, 'src/a.ts', 'export const a = 11\n');
    await action(root, { action: 'commit', message: 'feat(hub): merge me', paths: ['src/a.ts'] });
    const head = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    runDirect('git', ['config', 'remote.origin.url', 'https://example.invalid/repo.git'], root);
    runDirect('git', ['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], root);
    runDirect('git', ['update-ref', 'refs/remotes/origin/medical-hub/merge', 'HEAD'], root);
    runDirect('git', ['config', 'branch.medical-hub/merge.remote', 'origin'], root);
    runDirect('git', ['config', 'branch.medical-hub/merge.merge', 'refs/heads/medical-hub/merge'], root);

    const real = fileBackedSubprocess();
    let checks = [{ name: 'Build prod', bucket: 'pass' }];
    let viewHead = head;
    const ghCalls = [];
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv[0] === 'gh') {
          ghCalls.push(spec.argv);
          if (spec.argv.includes('view')) {
            return fakeHandle(JSON.stringify({
              number: 9,
              state: 'OPEN',
              mergeable: 'MERGEABLE',
              headRefOid: viewHead,
              baseRefName: 'main',
              url: 'https://github.com/TOKYO203/grok-medical-app/pull/9',
            }));
          }
          if (spec.argv.includes('checks')) return fakeHandle(JSON.stringify(checks));
          if (spec.argv.includes('merge')) return fakeHandle('');
          return fakeHandle('{}');
        }
        return real.spawn(spec);
      },
    };
    const run = () => runGitAction({
      action: 'merge', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
    });

    const merged = await run();
    assert.equal(merged.status, 'merged');
    assert.equal(merged.number, 9);
    assert.equal(merged.head, head);
    assert.equal(merged.checks.pass, 1);
    const mergeCall = ghCalls.find(argv => argv.includes('merge'));
    assert.ok(mergeCall);
    assert.equal(mergeCall.includes('--match-head-commit'), true);
    assert.equal(mergeCall.includes(head), true);
    assert.equal(mergeCall.includes('--delete-branch'), false);

    checks = [{ name: 'Build prod', bucket: 'fail' }];
    await assert.rejects(run(), /GIT_MERGE_CHECKS_NOT_GREEN/);

    checks = [{ name: 'Build prod', bucket: 'pass' }];
    viewHead = 'deadbeef';
    await assert.rejects(run(), /GIT_MERGE_HEAD_MISMATCH/);
    viewHead = head;

    writeFile(root, 'src/a.ts', 'export const a = 12\n');
    await assert.rejects(run(), /GIT_MERGE_DIRTY/);
  } finally {
    cleanDirectory(root);
  }
});

test('git accepts a partial sandbox only when explicitly allowed', async () => {
  const root = makeGitRepo();
  try {
    const partial = { async confine(argv) { return { argv: [...argv], enforcement: 'partial' }; } };
    const run = config => runGitAction({
      action: 'status', root, args: {}, subprocess: fileBackedSubprocess(), sandbox: partial, agentId: 'test', config,
    });
    await assert.rejects(run({ audit: { enabled: false } }), /GIT_SANDBOX_PARTIAL/);
    const allowed = await run({ audit: { enabled: false }, allowPartialSandbox: true });
    assert.equal(allowed.branch, 'main');
  } finally {
    cleanDirectory(root);
  }
});

test('push only a medical-hub branch to the configured remote', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/push' });
    writeFile(root, 'src/a.ts', 'export const a = 4\n');
    await action(root, { action: 'commit', message: 'feat(hub): push me', paths: ['src/a.ts'] });

    // Local-path push spawns Git's shell transport, which the Windows sandbox
    // blocks (signal pipe EPERM). The transport is therefore stubbed; the tool
    // logic under test is the argv it builds and the policy it enforces.
    const real = fileBackedSubprocess();
    const pushed = [];
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv.includes('push')) {
          pushed.push(spec.argv);
          return fakeHandle('');
        }
        return real.spawn(spec);
      },
    };
    const result = await runGitAction({
      action: 'push', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
    });
    assert.equal(result.status, 'pushed');
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0].includes('push'), true);
    assert.equal(pushed[0].includes('--set-upstream'), true);
    assert.equal(pushed[0].includes('origin'), true);
    assert.equal(pushed[0].includes('medical-hub/push'), true);
    assert.equal(pushed[0].some(arg => arg.startsWith('--force')), false);

    // The same tool refuses main and a non-Hub branch before any transport.
    runDirect('git', ['switch', '-q', 'main'], root);
    await assert.rejects(action(root, { action: 'push' }), /GIT_BRANCH_PROTECTED/);
    runDirect('git', ['switch', '-q', '-c', 'feature/no-hub'], root);
    await assert.rejects(action(root, { action: 'push' }), /GIT_BRANCH_NOT_HUB/);
  } finally {
    cleanDirectory(root);
  }
});

test('push falls back to a one-shot gh token header when the helper fails', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/auth' });
    writeFile(root, 'src/a.ts', 'export const a = 7\n');
    await action(root, { action: 'commit', message: 'feat(hub): auth fallback', paths: ['src/a.ts'] });

    const calls = [];
    const real = fileBackedSubprocess();
    // Built at runtime so the fixture never looks like a live GitHub token to a
    // secret scanner.
    const token = 'gho_' + 'a1'.repeat(18);
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv.includes('push')) {
          calls.push(spec.argv);
          return calls.length === 1
            ? fakeHandle('', 128, 'fatal: could not read Username for https://github.com')
            : fakeHandle('', 0);
        }
        if (spec.argv[0] === 'gh' && spec.argv.includes('token')) return fakeHandle(token + '\n');
        return real.spawn(spec);
      },
    };
    const result = await runGitAction({
      action: 'push', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
    });
    assert.equal(result.status, 'pushed');
    assert.equal(result.auth, 'gh-token');
    assert.equal(calls.length, 2);
    const retry = calls[1];
    assert.equal(retry.includes('http.sslBackend=openssl'), true);
    const header = retry.find(arg => arg.startsWith('http.extraHeader=Authorization: Basic '));
    assert.ok(header);
    assert.equal(header.includes(token), false, 'the raw token never appears in argv');
    assert.equal(header.includes(Buffer.from('x-access-token:' + token).toString('base64')), true);
  } finally {
    cleanDirectory(root);
  }
});

test('a pull request is refused before the branch is pushed', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/no-push' });
    writeFile(root, 'src/a.ts', 'export const a = 5\n');
    await action(root, { action: 'commit', message: 'feat(hub): no push', paths: ['src/a.ts'] });
    await assert.rejects(
      action(root, { action: 'pr', title: 'Hub: no push yet' }),
      /GIT_PR_NOT_PUSHED/,
    );
  } finally {
    cleanDirectory(root);
  }
});

test('a pull request is created through gh with a bounded argv', async () => {
  const root = makeGitRepo();
  try {
    await action(root, { action: 'branch', name: 'medical-hub/pr' });
    writeFile(root, 'src/a.ts', 'export const a = 6\n');
    await action(root, { action: 'commit', message: 'feat(hub): open pr', paths: ['src/a.ts'] });
    runDirect('git', ['config', 'remote.origin.url', 'https://example.invalid/repo.git'], root);
    runDirect('git', ['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], root);
    runDirect('git', ['update-ref', 'refs/remotes/origin/medical-hub/pr', 'HEAD'], root);
    runDirect('git', ['config', 'branch.medical-hub/pr.remote', 'origin'], root);
    runDirect('git', ['config', 'branch.medical-hub/pr.merge', 'refs/heads/medical-hub/pr'], root);

    const ghCalls = [];
    const real = fileBackedSubprocess();
    const stubbed = {
      async resolveExecutable(command) { return command; },
      spawn(spec) {
        if (spec.argv[0] === 'gh') {
          ghCalls.push(spec.argv);
          if (spec.argv.includes('create')) return fakeHandle('https://github.com/TOKYO203/grok-medical-app/pull/42\n');
          return fakeHandle('[]');
        }
        return real.spawn(spec);
      },
    };
    const result = await runGitAction({
      action: 'pr',
      root,
      args: { title: 'Hub: ouvrir une PR', body: 'Diagnostic et preuves.' },
      subprocess: stubbed,
      sandbox: permissiveSandbox(),
      agentId: 'test',
      config: baseConfig,
    });
    assert.equal(result.status, 'created');
    assert.equal(result.number, 42);
    assert.match(result.url, /\/pull\/42$/);
    assert.equal(ghCalls.length, 2);
    assert.deepEqual(ghCalls[1].slice(0, 4), ['gh', 'pr', 'create', '--base']);
    assert.equal(ghCalls[1].includes('main'), true);
    assert.equal(ghCalls[1].some(arg => arg.startsWith('--force')), false);
  } finally {
    cleanDirectory(root);
  }
});

/**
 * Banc d'essai `update` : le transport réseau est bloqué par le sandbox Windows
 * (signal pipe EPERM, cf. tests push/sync), donc `fetch` et `push` sont simulés
 * tandis que la fusion git réelle s'exécute sur le dépôt temporaire.
 */
function updateRig(root) {
  const real = fileBackedSubprocess();
  const pushes = [];
  const stubbed = {
    async resolveExecutable(command) { return command; },
    spawn(spec) {
      if (spec.argv[0] === 'git' && spec.argv.includes('fetch')) return fakeHandle('');
      if (spec.argv[0] === 'git' && spec.argv.includes('push')) {
        pushes.push(spec.argv);
        return fakeHandle('pushed');
      }
      return real.spawn(spec);
    },
  };
  const run = () => runGitAction({
    action: 'update', root, args: {}, subprocess: stubbed, sandbox: permissiveSandbox(), agentId: 'test', config: baseConfig,
  });
  return { run, pushes };
}

test('medical_git update merges origin/main into the hub branch and pushes it', async () => {
  const root = makeGitRepo();
  const initial = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
  try {
    // main avance d'un commit, la branche hub part de l'ancien main et a son propre commit.
    writeFile(root, 'src/c.ts', 'export const c = 3\n');
    runDirect('git', ['add', 'src/c.ts'], root);
    runDirect('git', ['commit', '-q', '-m', 'feat: main avance'], root);
    const mainHead = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    runDirect('git', ['switch', '-q', '-c', 'medical-hub/update-test', initial], root);
    writeFile(root, 'src/b.ts', 'export const b = 2\n');
    runDirect('git', ['add', 'src/b.ts'], root);
    runDirect('git', ['commit', '-q', '-m', 'feat: branche'], root);
    runDirect('git', ['update-ref', 'refs/remotes/origin/main', mainHead], root);

    const rig = updateRig(root);
    const result = await rig.run();
    assert.equal(result.status, 'updated');
    assert.equal(result.behind, 0);
    assert.equal(runDirect('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], root).status, 0, 'origin/main fusionné dans HEAD');
    assert.equal(runDirect('git', ['merge-base', '--is-ancestor', initial, 'HEAD'], root).status, 0, 'la base commune reste ancêtre');
    assert.equal(rig.pushes.length, 1, 'un push de la branche');
    assert.deepEqual(rig.pushes[0].slice(-3), ['push', 'origin', 'medical-hub/update-test']);
    assert.equal(rig.pushes[0].some(arg => arg === '--force' || arg === '-f'), false, 'jamais de force push');
    assert.equal(result.after, runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim());
  } finally {
    cleanDirectory(root);
  }
});

test('medical_git update refuses main, a non-hub branch, and a dirty tree', async () => {
  const root = makeGitRepo();
  try {
    await assert.rejects(action(root, { action: 'update' }), /GIT_BRANCH_NOT_HUB|GIT_BRANCH_PROTECTED/);
    runDirect('git', ['switch', '-q', '-c', 'feature/not-hub'], root);
    await assert.rejects(action(root, { action: 'update' }), /GIT_BRANCH_NOT_HUB/);
    runDirect('git', ['switch', '-q', '-c', 'medical-hub/update-dirty'], root);
    writeFile(root, 'src/d.ts', 'export const d = 4\n');
    await assert.rejects(action(root, { action: 'update' }), /GIT_UPDATE_DIRTY/);
  } finally {
    cleanDirectory(root);
  }
});

test('medical_git update aborts the merge on conflict and pushes nothing', async () => {
  const root = makeGitRepo();
  const initial = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
  try {
    // main modifie src/a.ts ; la branche hub modifie le même fichier autrement.
    writeFile(root, 'src/a.ts', 'export const a = "main"\n');
    runDirect('git', ['commit', '-q', '-am', 'feat: main modifie a'], root);
    const mainHead = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    runDirect('git', ['switch', '-q', '-c', 'medical-hub/update-conflict', initial], root);
    writeFile(root, 'src/a.ts', 'export const a = "branche"\n');
    runDirect('git', ['commit', '-q', '-am', 'feat: branche modifie a'], root);
    const before = runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim();
    runDirect('git', ['update-ref', 'refs/remotes/origin/main', mainHead], root);

    const rig = updateRig(root);
    await assert.rejects(rig.run(), /GIT_UPDATE_CONFLICT/);
    assert.equal(rig.pushes.length, 0, 'aucun push en cas de conflit');
    assert.equal(runDirect('git', ['status', '--porcelain'], root).stdout.trim(), '', 'arbre propre après abandon');
    assert.equal(runDirect('git', ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'], root).status, 1, 'aucun MERGE_HEAD résiduel');
    assert.equal(runDirect('git', ['rev-parse', 'HEAD'], root).stdout.trim(), before, 'HEAD inchangé');
  } finally {
    cleanDirectory(root);
  }
});
