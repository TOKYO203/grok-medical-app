/**
 * Bounded Git capability for the Medical Hub.
 *
 * This is not a shell: every action maps to a fixed argv shape, every argument
 * is validated by `git-policy.mjs`, every process runs through the DSH sandbox
 * with a fixed environment, and every action is audited. The Hub can finish its
 * own loop (branch -> commit -> push -> pull request) without ever reaching a
 * protected branch, a force push, or an arbitrary command.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAudit } from './audit.mjs';
import { runDevCommand } from './dev-run.mjs';
import {
  isDeclaredPath,
  parseStatus,
  splitPathList,
  validateBranchName,
  validateCommitMessage,
  validateCommitPaths,
  validatePrBody,
  validatePrTitle,
  normalizeRelativePath,
} from './git-policy.mjs';
import { normalizeRoot } from './paths.mjs';
import { scanTextForSecrets } from './security.mjs';

const MAX_CAPTURE_BYTES = 256 * 1024;
const MAX_SPILL_BYTES = 2 * 1024 * 1024;
const MAX_PATCH_CHARS = 24_000;
const DEFAULT_TIMEOUT_MS = 60_000;
const NETWORK_TIMEOUT_MS = 180_000;
const SAFE_ENV_KEYS = [
  'PATH',
  'SystemRoot',
  'SystemDrive',
  'COMSPEC',
  'PATHEXT',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
];
const NETWORK_ENV_KEYS = [
  ...SAFE_ENV_KEYS,
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'USERNAME',
  'USERDOMAIN',
  'GH_CONFIG_DIR',
  'GH_HOST',
  'GIT_ASKPASS',
  'SSH_AUTH_SOCK',
];

function resolveGitConfig(raw = {}) {
  const audit = raw.audit && typeof raw.audit === 'object' ? raw.audit : {};
  return {
    workspaceRoot: typeof raw.workspaceRoot === 'string' ? raw.workspaceRoot.trim() : '',
    audit: {
      enabled: audit.enabled !== false,
      dir: typeof audit.dir === 'string' && audit.dir.trim() !== '' ? audit.dir : '.dsh-medical-audit',
      maxBytes: Number.isSafeInteger(audit.maxBytes) && audit.maxBytes > 0 ? audit.maxBytes : 5 * 1024 * 1024,
    },
    authorName: typeof raw.authorName === 'string' && raw.authorName.trim() !== '' ? raw.authorName.trim() : 'Medical Hub',
    authorEmail: typeof raw.authorEmail === 'string' && raw.authorEmail.trim() !== '' ? raw.authorEmail.trim() : 'medical-hub@users.noreply.github.com',
    remote: typeof raw.remote === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(raw.remote) ? raw.remote : 'origin',
    baseBranch: typeof raw.baseBranch === 'string' && /^[A-Za-z0-9._/-]{1,80}$/.test(raw.baseBranch) ? raw.baseBranch : 'main',
    allowPartialSandbox: raw.allowPartialSandbox === true,
  };
}

function readCollected(reader) {
  if (!reader) return { text: '', lossy: false };
  try {
    const result = reader.readFrom(0);
    return { text: String(result.text ?? ''), lossy: result.lossy === true };
  } catch {
    return { text: '', lossy: true };
  }
}

function baseEnvironment(keys) {
  const env = {};
  for (const key of keys) {
    if (typeof process.env[key] === 'string') env[key] = process.env[key];
  }
  return env;
}

function readEnvironment(temp) {
  const env = baseEnvironment(SAFE_ENV_KEYS);
  const home = path.join(temp, 'home');
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  env.HOME = home;
  env.USERPROFILE = home;
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_OPTIONAL_LOCKS = '0';
  env.GIT_PAGER = 'cat';
  env.GH_PAGER = 'cat';
  env.NO_COLOR = '1';
  return env;
}

function networkEnvironment(temp) {
  const env = baseEnvironment(NETWORK_ENV_KEYS);
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_PAGER = 'cat';
  env.GH_PAGER = 'cat';
  env.GH_PROMPT_DISABLED = '1';
  env.NO_COLOR = '1';
  // Keep a writable temp even when the user profile is read-only.
  env.TEMP = path.join(temp, 'tmp');
  env.TMP = env.TEMP;
  fs.mkdirSync(env.TEMP, { recursive: true, mode: 0o700 });
  return env;
}

async function runProcess({ argv, cwd, env, mode, subprocess, sandbox, signal, timeoutMs, sessionId, allowPartialSandbox = false }) {
  if (!subprocess || typeof subprocess.spawn !== 'function' || typeof subprocess.resolveExecutable !== 'function') {
    throw new Error('GIT_SUBPROCESS_UNAVAILABLE: the subprocess service is required');
  }
  if (!sandbox || typeof sandbox.confine !== 'function') {
    throw new Error('GIT_SANDBOX_UNAVAILABLE: refusing to run Git without the DSH sandbox');
  }
  const policy = { mode, workspaceRoot: cwd, ...(sessionId ? { sessionId } : {}) };
  const confined = await sandbox.confine(argv, policy, signal);
  if (!Array.isArray(confined.argv) || confined.argv.length === 0) {
    throw new Error('GIT_SANDBOX_INVALID: sandbox returned no confined argv');
  }
  if (confined.enforcement !== 'full' && !(allowPartialSandbox && confined.enforcement === 'partial')) {
    throw new Error('GIT_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement (set allowPartialSandbox to accept it)');
  }

  const controller = new AbortController();
  let timedOut = false;
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();

  const started = Date.now();
  let handle;
  let outcome = null;
  let failure = null;
  try {
    handle = subprocess.spawn({
      argv: confined.argv,
      cwd,
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: MAX_CAPTURE_BYTES, spill: { maxBytes: MAX_SPILL_BYTES } },
        stderr: { maxBytes: MAX_CAPTURE_BYTES, spill: { maxBytes: MAX_SPILL_BYTES } },
      },
      graceMs: 5_000,
      signal: controller.signal,
      env,
    });
    const settled = await Promise.race([
      handle.done.then(value => ({ value })).catch(error => ({ error })),
      new Promise(resolve => {
        const guard = setTimeout(() => resolve({ stuck: true }), timeoutMs + 5_000);
        guard.unref?.();
      }),
    ]);
    if (settled.stuck === true) {
      timedOut = true;
      try { handle.terminate(); } catch { /* already gone */ }
      try { await handle.waitForExit?.(new AbortController().signal); } catch { /* ignore */ }
    } else if (settled.error) {
      failure = settled.error;
    } else {
      outcome = settled.value;
    }
  } catch (error) {
    failure = error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
  if (timedOut) {
    try { handle?.terminate?.(); } catch { /* already gone */ }
    try { await handle?.waitForExit?.(new AbortController().signal); } catch { /* ignore */ }
  }
  const stdout = readCollected(handle?.collected?.stdout);
  const stderr = readCollected(handle?.collected?.stderr);
  const exitCode = outcome && typeof outcome.exitCode === 'number' ? outcome.exitCode : null;
  const rawStdout = stdout.text;
  const rawStderr = stderr.text;
  const result = {
    exitCode,
    timedOut,
    aborted,
    durationMs: Date.now() - started,
    stdout: rawStdout,
    stderr: rawStderr,
    rawStdout,
    rawStderr,
    lossy: stdout.lossy || stderr.lossy,
    failure: failure ? (failure instanceof Error ? failure.message : String(failure)) : null,
  };
  const secrets = [
    ...scanTextForSecrets(result.stdout, 'git stdout'),
    ...scanTextForSecrets(result.stderr, 'git stderr'),
  ];
  if (secrets.length > 0) {
    result.stdout = '[REDACTED: possible secret material in Git output]';
    result.stderr = '[REDACTED: possible secret material in Git output]';
    // Display is redacted for every finding, but only an error-level finding
    // may block a commit: a warn (a variable name, an env lookup) must not
    // freeze the index.
    result.secretCodes = [...new Set(
      secrets.filter(finding => finding.severity === 'error').map(finding => finding.code),
    )];
  }
  return result;
}

function outputText(result) {
  const text = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  return text.length > 4000 ? text.slice(0, 4000) + '\n… truncated …' : text;
}

function requireSuccess(result, code) {
  if (result.timedOut) throw new Error(code + '_TIMEOUT: Git did not answer in time');
  if (result.aborted) throw new Error(code + '_ABORTED: Git execution was aborted');
  if (result.failure) throw new Error(code + '_FAILED: ' + result.failure);
  if (result.exitCode !== 0) {
    throw new Error(code + '_FAILED: ' + (outputText(result) || 'Git exited with code ' + result.exitCode));
  }
  return result;
}

async function writeAudit(root, config, payload) {
  if (!config.audit.enabled) return { ok: true, skipped: true };
  try {
    const audit = createAudit(root, config.audit);
    await audit.append(payload);
    return { ok: true, file: path.relative(root, audit.file).split(path.sep).join('/') };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Read the gh keyring token for a one-shot HTTP header. It never enters the
 * output, the audit, or the repository configuration. Returns null when gh is
 * missing, unauthenticated, or when the value does not look like a token.
 */
async function ghToken({ repo, subprocess, sandbox, signal, env, sessionId, allowPartialSandbox = false }) {
  try {
    const gh = await subprocess.resolveExecutable('gh', undefined, signal);
    const result = await runProcess({
      argv: [gh, 'auth', 'token'],
      cwd: repo,
      env,
      mode: 'read-only',
      subprocess,
      sandbox,
      signal,
      timeoutMs: 20_000,
      sessionId,
      allowPartialSandbox,
    });
    if (result.exitCode !== 0 || result.lossy) return null;
    const token = String(result.rawStdout ?? '').trim();
    return /^[A-Za-z0-9_-]{20,400}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

/**
 * Run one validated Git action.
 *
 * @param {object} options
 * @param {'status'|'diff'|'log'|'branch'|'commit'|'push'|'pr'} options.action
 * @param {string} options.root
 * @param {object} options.args
 * @param {object} options.subprocess
 * @param {object} options.sandbox
 * @param {AbortSignal} [options.signal]
 * @param {string} [options.agentId]
 * @param {object} [options.config]
 */
export async function runGitAction({ action, root, args = {}, subprocess, sandbox, signal, agentId, config: rawConfig = {} }) {
  const config = resolveGitConfig(rawConfig);
  const repo = normalizeRoot(root);
  const git = await subprocess.resolveExecutable('git', undefined, signal);
  const sessionId = agentId;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-medical-git-'));
  const readEnv = readEnvironment(temp);
  const netEnv = networkEnvironment(temp);
  const baseAudit = { tool: 'medical_git', action, actor: agentId ?? null };

  const run = (gitArgs, { mode, env, timeoutMs = DEFAULT_TIMEOUT_MS }) => runProcess({
    argv: [git, ...gitArgs],
    cwd: repo,
    env,
    mode,
    subprocess,
    sandbox,
    signal,
    timeoutMs,
    sessionId,
    allowPartialSandbox: config.allowPartialSandbox,
  });

  try {
    if (action === 'status') {
      const result = requireSuccess(await run(
        ['--no-pager', '-c', 'core.quotepath=false', 'status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all'],
        { mode: 'read-only', env: readEnv },
      ), 'GIT_STATUS');
      const parsed = parseStatus(result.stdout);
      const audit = await writeAudit(repo, config, {
        ...baseAudit,
        branch: parsed.branch,
        files: parsed.files.length,
        dirty: parsed.files.length > 0,
      });
      return {
        action,
        ...parsed,
        clean: parsed.files.length === 0,
        audit,
      };
    }

    if (action === 'diff') {
      const staged = args.staged === true;
      const paths = [];
      if (args.paths !== undefined) {
        if (!Array.isArray(args.paths) || args.paths.length > 50) {
          throw new Error('GIT_PATHS_INVALID: paths must be an array of at most 50 relative paths');
        }
        for (const value of args.paths) {
          const relative = normalizeRelativePath(value);
          if (relative === null) throw new Error('GIT_PATH_INVALID: ' + String(value));
          paths.push(relative);
        }
      }
      const base = ['--no-pager', '-c', 'core.quotepath=false', 'diff', '--no-color', ...(staged ? ['--cached'] : [])];
      const statArgs = [...base, '--stat', ...(paths.length > 0 ? ['--', ...paths] : [])];
      const patchArgs = [...base, ...(paths.length > 0 ? ['--', ...paths] : [])];
      const statResult = requireSuccess(await run(statArgs, { mode: 'read-only', env: readEnv }), 'GIT_DIFF');
      const patchResult = requireSuccess(await run(patchArgs, { mode: 'read-only', env: readEnv }), 'GIT_DIFF');
      const patch = patchResult.stdout.length > MAX_PATCH_CHARS
        ? patchResult.stdout.slice(0, MAX_PATCH_CHARS) + '\n… patch truncated …'
        : patchResult.stdout;
      const audit = await writeAudit(repo, config, {
        ...baseAudit,
        staged,
        paths: paths.length,
        truncated: patchResult.lossy || patch !== patchResult.stdout,
      });
      return {
        action,
        staged,
        paths,
        stat: statResult.stdout.trim(),
        patch,
        truncated: patchResult.lossy || patch !== patchResult.stdout,
        audit,
      };
    }

    if (action === 'log') {
      const limit = Number.isSafeInteger(args.limit) ? Math.min(Math.max(args.limit, 1), 50) : 10;
      const result = requireSuccess(await run(
        ['--no-pager', '-c', 'core.quotepath=false', 'log', '--oneline', '--no-decorate', '-n', String(limit)],
        { mode: 'read-only', env: readEnv },
      ), 'GIT_LOG');
      const commits = result.stdout.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
        const space = line.indexOf(' ');
        return { hash: line.slice(0, space), subject: line.slice(space + 1) };
      });
      const audit = await writeAudit(repo, config, { ...baseAudit, commits: commits.length });
      return { action, commits, audit };
    }

    if (action === 'checks') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_CHECKS').stdout.trim();
      if (current === 'HEAD' || current === '') throw new Error('GIT_BRANCH_DETACHED: no branch to inspect');
      const gh = await subprocess.resolveExecutable('gh', undefined, signal);
      const runGhChecks = required => runProcess({
        argv: [gh, 'pr', 'checks', ...(required ? ['--required'] : []), '--json', 'name,state,bucket,link,workflow'],
        cwd: repo,
        env: netEnv,
        mode: 'workspace-write',
        subprocess,
        sandbox,
        signal,
        timeoutMs: NETWORK_TIMEOUT_MS,
        sessionId,
        allowPartialSandbox: config.allowPartialSandbox,
      });
      const parseChecks = result => {
        const text = String(result.stdout ?? '').trim();
        if (text === '') return null;
        try {
          const value = JSON.parse(text);
          return Array.isArray(value) ? value : null;
        } catch {
          return null;
        }
      };
      let mode = 'required';
      let result = await runGhChecks(true);
      let parsed = parseChecks(result);
      if ((parsed === null || parsed.length === 0) && result.exitCode !== 0) {
        mode = 'all';
        result = await runGhChecks(false);
        parsed = parseChecks(result);
      } else if (parsed !== null && parsed.length === 0) {
        // No protection or no required checks yet: fall back to every check.
        mode = 'all';
        result = await runGhChecks(false);
        parsed = parseChecks(result);
      }
      if (parsed === null) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(result) || 'gh pr checks returned no JSON'));
      }
      const checks = parsed.slice(0, 50).map(item => ({
        name: typeof item.name === 'string' ? item.name : '',
        state: typeof item.state === 'string' ? item.state : '',
        bucket: typeof item.bucket === 'string' ? item.bucket : '',
        workflow: typeof item.workflow === 'string' ? item.workflow : '',
        link: typeof item.link === 'string' ? item.link : '',
      }));
      const summary = { pass: 0, fail: 0, pending: 0, skipping: 0, cancel: 0, total: checks.length };
      for (const check of checks) {
        if (Object.hasOwn(summary, check.bucket)) summary[check.bucket]++;
      }
      const status = summary.fail > 0 ? 'red' : summary.pending > 0 ? 'pending' : summary.total === 0 ? 'unknown' : 'green';
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, mode, status, summary });
      // The branch name alone does not tell the caller where the pull request
      // lives: return its URL with the checks.
      let pr = null;
      const prResult = await runProcess({
        argv: [gh, 'pr', 'view', '--json', 'number,url,state'],
        cwd: repo,
        env: netEnv,
        mode: 'workspace-write',
        subprocess,
        sandbox,
        signal,
        timeoutMs: NETWORK_TIMEOUT_MS,
        sessionId,
        allowPartialSandbox: config.allowPartialSandbox,
      });
      if (prResult.exitCode === 0) {
        try {
          const value = JSON.parse(String(prResult.stdout ?? '').trim());
          if (value && typeof value.url === 'string') pr = { number: value.number, url: value.url, state: value.state };
        } catch { /* URL is a convenience, never a reason to fail */ }
      }
      return {
        action,
        branch: current,
        status,
        mode,
        summary,
        checks,
        pr,
        note: mode === 'required'
          ? 'Required checks only. status=green means every required check passed.'
          : 'All checks, including non-required providers. status may be red because of a provider that is not required to merge.',
        audit,
      };
    }

    if (action === 'update') {
      // Bring a stale medical-hub/* branch up to date with origin/main the same
      // way GitHub's "Update branch" button does (merge, never rebase/force), so
      // branch protection stops refusing the pull request. The merge is aborted
      // on conflict: a half-merged tree is never left behind and nothing is pushed.
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_UPDATE').stdout.trim();
      if (current === 'HEAD' || current === '') throw new Error('GIT_BRANCH_DETACHED: refusing to update a detached HEAD');
      const checked = validateBranchName(current, { requireHubPattern: true });
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
      const dirty = requireSuccess(await run(['status', '--porcelain'], { mode: 'read-only', env: readEnv }), 'GIT_UPDATE').stdout.trim();
      if (dirty !== '') throw new Error('GIT_UPDATE_DIRTY: the working tree must be clean to update the branch');

      let authMode = 'configured';
      let fetch = await run(['fetch', '--prune', config.remote], {
        mode: 'workspace-write',
        env: netEnv,
        timeoutMs: NETWORK_TIMEOUT_MS,
      });
      if (fetch.exitCode !== 0) {
        const token = await ghToken({ repo, subprocess, sandbox, signal, env: netEnv, sessionId, allowPartialSandbox: config.allowPartialSandbox });
        if (token !== null) {
          const header = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token, 'utf8').toString('base64');
          fetch = await run([
            '-c', 'http.sslBackend=openssl',
            '-c', 'http.extraHeader=' + header,
            'fetch', '--prune', config.remote,
          ], { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
          authMode = 'gh-token';
        }
      }
      requireSuccess(fetch, 'GIT_FETCH');
      const baseRef = config.remote + '/' + config.baseBranch;
      const baseExists = await run(['rev-parse', '--verify', '--quiet', baseRef], { mode: 'read-only', env: readEnv });
      if (baseExists.exitCode !== 0) {
        throw new Error('GIT_UPDATE_BASE_MISSING: ' + baseRef + ' does not exist after fetch');
      }
      const before = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_UPDATE').stdout.trim();
      const merged = await run(['merge', '--no-edit', baseRef], { mode: 'workspace-write', env: readEnv });
      if (merged.exitCode !== 0) {
        await run(['merge', '--abort'], { mode: 'workspace-write', env: readEnv }).catch(() => {});
        throw new Error('GIT_UPDATE_CONFLICT: merging ' + baseRef + ' failed; the merge was aborted and nothing was pushed');
      }
      const after = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_UPDATE').stdout.trim();
      const counts = await run(['rev-list', '--left-right', '--count', baseRef + '...HEAD'], { mode: 'read-only', env: readEnv });
      const [behind, ahead] = counts.stdout.trim().split(/\s+/).map(Number);
      let pushResult = { stdout: '' };
      if (before !== after) {
        const pushArgs = ['push', config.remote, current];
        pushResult = await run(pushArgs, { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
        if (pushResult.exitCode !== 0) {
          const token = await ghToken({ repo, subprocess, sandbox, signal, env: netEnv, sessionId, allowPartialSandbox: config.allowPartialSandbox });
          if (token !== null) {
            const header = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token, 'utf8').toString('base64');
            pushResult = await run([
              '-c', 'http.sslBackend=openssl',
              '-c', 'http.extraHeader=' + header,
              ...pushArgs,
            ], { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
            authMode = 'gh-token';
          }
        }
        requireSuccess(pushResult, 'GIT_PUSH');
      }
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, base: baseRef, before, after, behind, ahead, auth: authMode });
      return {
        action,
        status: before === after ? 'up-to-date' : 'updated',
        branch: current,
        base: baseRef,
        before,
        after,
        behind: Number.isFinite(behind) ? behind : null,
        ahead: Number.isFinite(ahead) ? ahead : null,
        auth: authMode,
        output: outputText(pushResult),
        audit,
      };
    }

    if (action === 'sync') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_SYNC').stdout.trim();
      if (current === 'HEAD' || current === '') throw new Error('GIT_BRANCH_DETACHED: no branch to synchronise');
      const before = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_SYNC').stdout.trim();
      let authMode = 'configured';
      let fetch = await run(['fetch', '--prune', config.remote], {
        mode: 'workspace-write',
        env: netEnv,
        timeoutMs: NETWORK_TIMEOUT_MS,
      });
      if (fetch.exitCode !== 0) {
        const token = await ghToken({ repo, subprocess, sandbox, signal, env: netEnv, sessionId, allowPartialSandbox: config.allowPartialSandbox });
        if (token !== null) {
          const header = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token, 'utf8').toString('base64');
          fetch = await run([
            '-c', 'http.sslBackend=openssl',
            '-c', 'http.extraHeader=' + header,
            'fetch', '--prune', config.remote,
          ], { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
          authMode = 'gh-token';
        }
      }
      requireSuccess(fetch, 'GIT_FETCH');
      const baseRef = config.remote + '/' + config.baseBranch;
      const baseExists = await run(['rev-parse', '--verify', '--quiet', baseRef], { mode: 'read-only', env: readEnv });
      if (baseExists.exitCode !== 0) {
        throw new Error('GIT_SYNC_BASE_MISSING: ' + baseRef + ' does not exist after fetch');
      }

      if (current === config.baseBranch) {
        const merge = await run(['merge', '--ff-only', baseRef], { mode: 'workspace-write', env: readEnv });
        if (merge.exitCode !== 0) {
          const counts = await run(['rev-list', '--left-right', '--count', baseRef + '...HEAD'], { mode: 'read-only', env: readEnv });
          const [behind, ahead] = counts.stdout.trim().split(/\s+/).map(Number);
          const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, status: 'diverged', ahead, behind, auth: authMode });
          return {
            action,
            status: 'diverged',
            branch: current,
            base: baseRef,
            ahead: Number.isFinite(ahead) ? ahead : null,
            behind: Number.isFinite(behind) ? behind : null,
            note: 'main has local commits and cannot fast-forward. Do not rebase or force; ask the founder, or create a medical-hub/* branch and deliver there.',
            audit,
          };
        }
        const after = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_SYNC').stdout.trim();
        const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, status: before === after ? 'up-to-date' : 'fast-forwarded', before, after, auth: authMode });
        return {
          action,
          status: before === after ? 'up-to-date' : 'fast-forwarded',
          branch: current,
          base: baseRef,
          before,
          after,
          auth: authMode,
          audit,
        };
      }

      const counts = await run(['rev-list', '--left-right', '--count', baseRef + '...HEAD'], { mode: 'read-only', env: readEnv });
      const [behind, ahead] = counts.stdout.trim().split(/\s+/).map(Number);
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, status: 'branch', ahead, behind });
      return {
        action,
        status: 'branch',
        branch: current,
        base: baseRef,
        ahead: Number.isFinite(ahead) ? ahead : null,
        behind: Number.isFinite(behind) ? behind : null,
        note: 'Fetched. This branch is not main; create a medical-hub/* branch from ' + baseRef + ' or keep working here.',
        audit,
      };
    }

    if (action === 'branch') {
      // The schema exposes `name` for this action and `branch` for push/pr, but
      // clients have sent either key: accept both so the branch action never
      // fails with a misleading "branch is required".
      const requestedName = typeof args.name === 'string' && args.name.trim() !== '' ? args.name : args.branch;
      const checked = validateBranchName(requestedName, { requireHubPattern: true });
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
      const fromInput = typeof args.from === 'string' && args.from.trim() !== ''
        ? args.from.trim()
        : config.remote + '/' + config.baseBranch;
      if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(fromInput) || fromInput.includes('..') || fromInput.includes('@{') || fromInput.endsWith('/') || fromInput.endsWith('.lock')) {
        throw new Error('GIT_REF_INVALID: from must be a branch or remote-tracking ref');
      }
      const fromExists = await run(['rev-parse', '--verify', '--quiet', fromInput], { mode: 'read-only', env: readEnv });
      const base = fromExists.exitCode === 0 ? fromInput : 'HEAD';
      const exists = await run(['rev-parse', '--verify', '--quiet', 'refs/heads/' + checked.branch], { mode: 'read-only', env: readEnv });
      const from = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_BRANCH').stdout.trim();
      const switchArgs = exists.exitCode === 0 ? ['switch', checked.branch] : ['switch', '-c', checked.branch, base];
      requireSuccess(await run(switchArgs, { mode: 'workspace-write', env: readEnv }), 'GIT_BRANCH');
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: checked.branch, from, base, created: exists.exitCode !== 0 });
      return { action, branch: checked.branch, from, base: exists.exitCode === 0 ? null : base, created: exists.exitCode !== 0, audit };
    }

    if (action === 'commit') {
      const branchResult = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_COMMIT');
      const branch = branchResult.stdout.trim();
      if (branch === 'HEAD' || branch === '') throw new Error('GIT_BRANCH_DETACHED: refusing to commit on a detached HEAD');
      const branchCheck = validateBranchName(branch);
      if (!branchCheck.ok) throw new Error(branchCheck.code + ': ' + branchCheck.message);
      const message = validateCommitMessage(args.message);
      if (!message.ok) throw new Error(message.code + ': ' + message.message);
      const paths = validateCommitPaths(args.paths, repo);
      if (!paths.ok) throw new Error(paths.code + ': ' + paths.message);
      const secretMessages = scanTextForSecrets(message.message, 'commit message');
      if (secretMessages.length > 0) throw new Error('GIT_MESSAGE_SECRET: commit message looks like it contains a secret');

      const stagedBefore = splitPathList(requireSuccess(
        await run(['diff', '--cached', '--name-only', '-z'], { mode: 'read-only', env: readEnv }),
        'GIT_COMMIT',
      ).stdout);
      const outside = stagedBefore.filter(file => !isDeclaredPath(file, paths.paths));
      if (outside.length > 0) {
        throw new Error('GIT_STAGED_OUTSIDE_PATHS: the index already holds files outside the declared paths: ' + outside.slice(0, 10).join(', ') + '; call medical_git unstage with those paths to clear the index');
      }

      const unstage = async () => {
        await run(['reset', '--quiet', '--', ...paths.paths], { mode: 'workspace-write', env: readEnv }).catch(() => {});
      };

      requireSuccess(await run(['add', '-A', '--', ...paths.paths], { mode: 'workspace-write', env: readEnv }), 'GIT_ADD');
      const staged = splitPathList(requireSuccess(
        await run(['diff', '--cached', '--name-only', '-z'], { mode: 'read-only', env: readEnv }),
        'GIT_COMMIT',
      ).stdout);
      const extra = staged.filter(file => !isDeclaredPath(file, paths.paths));
      if (extra.length > 0) {
        await unstage();
        throw new Error('GIT_STAGED_OUTSIDE_PATHS: adding the declared paths also staged: ' + extra.slice(0, 10).join(', '));
      }
      if (staged.length === 0) {
        return {
          action,
          status: 'nothing-to-commit',
          branch,
          files: [],
          note: 'No change to commit for the declared paths.',
          audit: await writeAudit(repo, config, { ...baseAudit, branch, status: 'nothing-to-commit' }),
        };
      }

      const diffResult = await run(['diff', '--cached', '--no-color'], { mode: 'read-only', env: readEnv });
      if (diffResult.exitCode !== 0) {
        await unstage();
        throw new Error('GIT_DIFF_FAILED: could not read the staged diff: ' + outputText(diffResult));
      }
      if (diffResult.lossy) {
        await unstage();
        throw new Error('GIT_DIFF_TOO_LARGE: the staged diff was truncated by the process capture; refusing a commit the tool cannot verify');
      }
      // Only error-level findings block. Warns stay visible (redacted in the
      // tool output) but must not refuse a commit: a diff that removes a
      // reference to a privileged key name is a security fix, not a leak.
      const secretFindings = scanTextForSecrets(diffResult.stdout, 'staged diff')
        .filter(finding => finding.severity === 'error');
      const processSecretCodes = Array.isArray(diffResult.secretCodes) ? diffResult.secretCodes : [];
      const secretCodes = [...new Set([...secretFindings.map(item => item.code), ...processSecretCodes])];
      if (secretCodes.length > 0) {
        await unstage();
        throw new Error('GIT_DIFF_SECRET: the staged diff contains possible secret material (' + secretCodes.join(', ') + ')');
      }

      let contentCheck = null;
      if (staged.some(file => file === 'private/content' || file.startsWith('private/content/'))) {
        contentCheck = await runDevCommand({
          command: 'content-check',
          root: repo,
          subprocess,
          sandbox,
          signal,
          agentId,
          // The corpus lint runs through the DSH sandbox. On hosts that can only
          // enforce a partial sandbox, the caller's explicit opt-in lets the
          // content commit proceed instead of being blocked forever; the
          // returned sandboxWarning is surfaced to the Hub and the audit.
          config: { audit: { enabled: false }, allowPartialSandbox: config.allowPartialSandbox },
        });
        if (contentCheck.status !== 'PASS') {
          await unstage();
          throw new Error('GIT_CONTENT_CHECK_FAILED: the corpus lint is ' + contentCheck.status + '; commit refused');
        }

        // Image licence gate: only the staged fiches are audited, so a fiche
        // with an unlicensed illustration is refused without blocking every
        // other content commit. This is what turned the "15 images on 41 are
        // not publishable" finding into an automatic, per-commit check.
        const imagesCheck = await runDevCommand({
          command: 'content-images',
          root: repo,
          subprocess,
          sandbox,
          signal,
          agentId,
          config: { audit: { enabled: false }, allowPartialSandbox: config.allowPartialSandbox },
        });
        if (imagesCheck.status !== 'PASS') {
          await unstage();
          throw new Error(
            'GIT_IMAGE_LICENSE_BLOCKED: image licences are not publishable for the staged fiches; commit refused. '
            + String(imagesCheck.stdout || imagesCheck.stderr || '').slice(0, 800),
          );
        }
      }

      const commitResult = await run(
        ['-c', 'user.name=' + config.authorName, '-c', 'user.email=' + config.authorEmail, 'commit', '-m', message.message],
        { mode: 'workspace-write', env: readEnv },
      );
      if (commitResult.exitCode !== 0) {
        await unstage();
        throw new Error('GIT_COMMIT_FAILED: ' + outputText(commitResult));
      }
      const hash = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_COMMIT').stdout.trim();
      const audit = await writeAudit(repo, config, {
        ...baseAudit,
        branch,
        hash,
        files: staged.length,
        paths: staged.slice(0, 20),
        contentCheck: contentCheck ? contentCheck.status : 'not-run',
      });
      return {
        action,
        status: 'committed',
        branch,
        hash,
        files: staged,
        contentCheck: contentCheck
          ? {
              status: contentCheck.status,
              exitCode: contentCheck.exitCode,
              durationMs: contentCheck.durationMs,
              sandboxWarning: contentCheck.sandboxWarning ?? null,
            }
          : { status: 'not-run' },
        audit,
      };
    }

    if (action === 'unstage') {
      // Bounded remediation for the classic deadlock: a refused commit leaves
      // files staged, and every later commit then fails with
      // GIT_STAGED_OUTSIDE_PATHS. The Hub may clear only explicit file paths
      // under the same commit scope; the working tree is never touched.
      const paths = validateCommitPaths(args.paths, repo);
      if (!paths.ok) throw new Error(paths.code + ': ' + paths.message);
      const resetResult = await run(['reset', '--quiet', '--', ...paths.paths], { mode: 'workspace-write', env: readEnv });
      if (resetResult.exitCode !== 0) {
        throw new Error('GIT_UNSTAGE_FAILED: ' + outputText(resetResult));
      }
      const stagedAfter = splitPathList(requireSuccess(
        await run(['diff', '--cached', '--name-only', '-z'], { mode: 'read-only', env: readEnv }),
        'GIT_UNSTAGE',
      ).stdout);
      const stillStaged = stagedAfter.filter(file => paths.paths.includes(file));
      const audit = await writeAudit(repo, config, {
        ...baseAudit,
        status: 'unstaged',
        files: paths.paths.length,
        paths: paths.paths.slice(0, 20),
      });
      return {
        action,
        status: 'unstaged',
        paths: paths.paths,
        stillStaged,
        note: stillStaged.length === 0
          ? 'The declared paths are no longer staged; the working tree is unchanged.'
          : 'Some declared paths are still staged: check the index before committing.',
        audit,
      };
    }

    if (action === 'push') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_PUSH').stdout.trim();
      if (current === 'HEAD' || current === '') throw new Error('GIT_BRANCH_DETACHED: refusing to push a detached HEAD');
      const requestedBranch = args.branch ?? args.name;
      const target = requestedBranch === undefined ? current : String(requestedBranch);
      if (target !== current) throw new Error('GIT_BRANCH_MISMATCH: the tool only pushes the checked-out branch');
      const checked = validateBranchName(current, { requireHubPattern: true });
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);

      const pushArgs = ['push', '--set-upstream', config.remote, current];
      let result = await run(pushArgs, { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
      let authMode = 'configured';
      if (result.exitCode !== 0) {
        // On this Windows host the sandbox blocks the Schannel credential store
        // and the shell credential helper. If gh is authenticated, use its token
        // as a one-shot HTTP header: it never enters the output, the audit, or
        // the repository config.
        const token = await ghToken({ repo, subprocess, sandbox, signal, env: netEnv, sessionId, allowPartialSandbox: config.allowPartialSandbox });
        if (token !== null) {
          const header = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token, 'utf8').toString('base64');
          result = await run([
            '-c', 'http.sslBackend=openssl',
            '-c', 'http.extraHeader=' + header,
            ...pushArgs,
          ], { mode: 'workspace-write', env: netEnv, timeoutMs: NETWORK_TIMEOUT_MS });
          authMode = 'gh-token';
        }
      }
      requireSuccess(result, 'GIT_PUSH');
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, remote: config.remote, auth: authMode });
      return {
        action,
        status: 'pushed',
        branch: current,
        remote: config.remote,
        auth: authMode,
        output: outputText(result),
        audit,
      };
    }

    if (action === 'revert') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_REVERT').stdout.trim();
      if (current === 'HEAD' || current === '') throw new Error('GIT_BRANCH_DETACHED: refusing to revert on a detached HEAD');
      const checked = validateBranchName(current);
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
      const commit = typeof args.commit === 'string' ? args.commit.trim() : '';
      if (!/^[0-9a-f]{7,40}$/i.test(commit)) throw new Error('GIT_REVERT_COMMIT_INVALID: commit must be a 7 to 40 character hexadecimal hash');
      const dirty = requireSuccess(await run(['status', '--porcelain'], { mode: 'read-only', env: readEnv }), 'GIT_REVERT').stdout.trim();
      if (dirty !== '') throw new Error('GIT_REVERT_DIRTY: the working tree must be clean before a revert');
      const subjectResult = await run(['log', '-1', '--format=%s', commit], { mode: 'read-only', env: readEnv });
      if (subjectResult.exitCode !== 0) throw new Error('GIT_REVERT_COMMIT_NOT_FOUND: ' + outputText(subjectResult));
      const subject = subjectResult.stdout.trim();
      const applied = await run(['revert', '--no-commit', commit], { mode: 'workspace-write', env: readEnv });
      if (applied.exitCode !== 0) {
        await run(['revert', '--abort'], { mode: 'workspace-write', env: readEnv }).catch(() => {});
        throw new Error('GIT_REVERT_FAILED: ' + (outputText(applied) || 'revert conflict; nothing was committed'));
      }
      const suffix = subject.length > 88 ? subject.slice(0, 87) + '…' : subject;
      const message = 'revert: ' + suffix;
      requireSuccess(await run(['commit', '-m', message], { mode: 'workspace-write', env: readEnv }), 'GIT_REVERT');
      const hash = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_REVERT').stdout.trim();
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, reverted: commit, hash, message });
      return { action, status: 'reverted', branch: current, reverted: commit, hash, message, audit };
    }

    if (action === 'pr') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_PR').stdout.trim();
      const checked = validateBranchName(current, { requireHubPattern: true });
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
      const upstream = await run(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { mode: 'read-only', env: readEnv });
      if (upstream.exitCode !== 0) throw new Error('GIT_PR_NOT_PUSHED: push the branch before opening a pull request');
      const title = validatePrTitle(args.title);
      if (!title.ok) throw new Error(title.code + ': ' + title.message);
      const body = validatePrBody(args.body);
      if (!body.ok) throw new Error(body.code + ': ' + body.message);
      const secrets = [
        ...scanTextForSecrets(title.title, 'pr title'),
        ...scanTextForSecrets(body.body, 'pr body'),
      ];
      if (secrets.length > 0) throw new Error('GIT_PR_SECRET: the pull request text looks like it contains a secret');

      const gh = await subprocess.resolveExecutable('gh', undefined, signal);
      const runGh = ghArgs => runProcess({
        argv: [gh, ...ghArgs],
        cwd: repo,
        env: netEnv,
        mode: 'workspace-write',
        subprocess,
        sandbox,
        signal,
        timeoutMs: NETWORK_TIMEOUT_MS,
        sessionId,
        allowPartialSandbox: config.allowPartialSandbox,
      });

      const existing = await runGh(['pr', 'list', '--head', current, '--state', 'open', '--json', 'url,number']);
      if (existing.exitCode !== 0) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(existing) || 'gh pr list failed'));
      }
      let open = [];
      try {
        open = JSON.parse(existing.stdout || '[]');
      } catch {
        open = [];
      }
      if (Array.isArray(open) && open.length > 0) {
        const pr = open[0];
        const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, number: pr.number, status: 'exists' });
        return { action, status: 'exists', branch: current, number: pr.number, url: pr.url, audit };
      }

      const created = await runGh(['pr', 'create', '--base', config.baseBranch, '--head', current, '--title', title.title, '--body', body.body]);
      if (created.exitCode !== 0) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(created) || 'gh pr create failed'));
      }
      const url = (created.stdout.match(/https:\/\/\S+/) || [])[0] ?? '';
      const number = Number((url.match(/\/pull\/(\d+)/) || [])[1] || 0) || null;
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, number, url, status: 'created' });
      return { action, status: 'created', branch: current, number, url, audit };
    }

    if (action === 'merge') {
      const current = requireSuccess(await run(['rev-parse', '--abbrev-ref', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_MERGE').stdout.trim();
      const checked = validateBranchName(current, { requireHubPattern: true });
      if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
      const dirty = requireSuccess(await run(['status', '--porcelain'], { mode: 'read-only', env: readEnv }), 'GIT_MERGE').stdout.trim();
      if (dirty !== '') throw new Error('GIT_MERGE_DIRTY: the working tree must be clean before a merge');
      const head = requireSuccess(await run(['rev-parse', 'HEAD'], { mode: 'read-only', env: readEnv }), 'GIT_MERGE').stdout.trim();

      const gh = await subprocess.resolveExecutable('gh', undefined, signal);
      const runGh = ghArgs => runProcess({
        argv: [gh, ...ghArgs],
        cwd: repo,
        env: netEnv,
        mode: 'workspace-write',
        subprocess,
        sandbox,
        signal,
        timeoutMs: NETWORK_TIMEOUT_MS,
        sessionId,
        allowPartialSandbox: config.allowPartialSandbox,
      });
      const parseJson = result => {
        const text = String(result.stdout ?? '').trim();
        if (text === '') return null;
        try {
          return JSON.parse(text);
        } catch {
          return null;
        }
      };

      const viewResult = await runGh(['pr', 'view', current, '--json', 'number,state,mergeable,headRefOid,baseRefName,url']);
      const pr = parseJson(viewResult);
      if (viewResult.exitCode !== 0 || pr === null) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(viewResult) || 'gh pr view returned no JSON'));
      }
      if (pr.state !== 'OPEN') throw new Error('GIT_MERGE_NOT_OPEN: pull request state is ' + pr.state);
      if (pr.headRefOid !== head) throw new Error('GIT_MERGE_HEAD_MISMATCH: the PR head is not the local HEAD; push or reset first');
      if (pr.baseRefName !== config.baseBranch) throw new Error('GIT_MERGE_BASE_MISMATCH: PR base is ' + pr.baseRefName + ', expected ' + config.baseBranch);
      if (pr.mergeable !== 'MERGEABLE') throw new Error('GIT_MERGE_NOT_MERGEABLE: GitHub reports ' + String(pr.mergeable));

      const checksResult = await runGh(['pr', 'checks', current, '--required', '--json', 'name,bucket']);
      const checks = parseJson(checksResult);
      if (checks === null) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(checksResult) || 'gh pr checks returned no JSON'));
      }
      if (checks.length === 0) throw new Error('GIT_MERGE_NO_REQUIRED_CHECKS: refusing to merge without required checks');
      const blocking = checks.filter(check => check.bucket === 'fail' || check.bucket === 'pending');
      if (blocking.length > 0) {
        throw new Error('GIT_MERGE_CHECKS_NOT_GREEN: ' + blocking.map(check => check.name + '=' + check.bucket).join(', '));
      }

      const mergeResult = await runGh(['pr', 'merge', current, '--merge', '--match-head-commit', head]);
      if (mergeResult.exitCode !== 0) {
        throw new Error('GIT_GH_FAILED: ' + (outputText(mergeResult) || 'gh pr merge failed'));
      }
      const summary = { pass: checks.length, fail: 0, pending: 0, total: checks.length };
      const audit = await writeAudit(repo, config, { ...baseAudit, branch: current, number: pr.number, head, status: 'merged', checks: summary });
      return {
        action,
        status: 'merged',
        branch: current,
        number: pr.number,
        url: pr.url,
        head,
        checks: summary,
        note: 'Merged autonomously after the required checks passed. The merge used --match-head-commit and did not bypass branch protection.',
        audit,
      };
    }

    throw new Error('GIT_ACTION_INVALID: ' + String(action));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = message.includes(':') ? message.split(':')[0].trim() : 'GIT_FAILED';
    const audit = await writeAudit(repo, config, { ...baseAudit, status: 'refused', code, message: message.slice(0, 500) });
    const wrapped = new Error(message + (audit.ok === false ? ' [audit failed: ' + audit.error + ']' : ''));
    wrapped.code = code;
    throw wrapped;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
