/**
 * Scoped test execution for the Hub and Dev presets.
 *
 * The runner executes only explicitly named test files under `src/`, `tests/`
 * or `scripts/`, one fixed Node argv per language, inside the DSH sandbox. It
 * never accepts a glob, a directory, npm, a shell, or an arbitrary command.
 *
 * `scripts/` is included for the repository's own guard tests (product copy,
 * business model) that live next to the scripts they verify.
 *
 * Residual risk: a test file is code. It runs with the DSH sandbox in
 * workspace-write mode (same class as the Dev typecheck), so a reviewed test can
 * still write inside the repository. The tool therefore never claims that a test
 * is trustworthy — it reports the exit facts it observed.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAudit } from './audit.mjs';
import { normalizeRelativePath } from './git-policy.mjs';
import { normalizeRoot } from './paths.mjs';
import { scanTextForSecrets } from './security.mjs';

const MAX_TESTS = 10;
const MAX_OUTPUT_CHARS = 32_000;
const MAX_CAPTURE_BYTES = 256 * 1024;
const MAX_SPILL_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 180_000;
const TEST_SUFFIXES = ['.test.ts', '.test.tsx', '.test.mjs', '.test.js'];
const TEST_PREFIXES = ['src', 'tests', 'scripts'];
const SAFE_ENV_KEYS = [
  'PATH',
  'SystemRoot',
  'SystemDrive',
  'COMSPEC',
  'PATHEXT',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
];

function truncate(text) {
  if (text.length <= MAX_OUTPUT_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_OUTPUT_CHARS) + '\n... [output truncated]', truncated: true };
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

function safeEnvironment(temp) {
  const env = {};
  for (const key of SAFE_ENV_KEYS) {
    if (typeof process.env[key] === 'string') env[key] = process.env[key];
  }
  const home = path.join(temp, 'home');
  const tmp = path.join(temp, 'tmp');
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
  env.HOME = home;
  env.USERPROFILE = home;
  env.TEMP = tmp;
  env.TMP = tmp;
  env.NO_COLOR = '1';
  return env;
}

/** Validate one explicit test path. */
export function validateTestPath(raw, root) {
  const relative = normalizeRelativePath(raw);
  if (relative === null) return { ok: false, code: 'TEST_PATH_INVALID', message: 'path must be a relative file path' };
  const suffix = TEST_SUFFIXES.find(value => relative.toLowerCase().endsWith(value));
  if (suffix === undefined) {
    return { ok: false, code: 'TEST_PATH_NOT_TEST', message: 'path must end with ' + TEST_SUFFIXES.join(', ') };
  }
  if (!TEST_PREFIXES.some(prefix => relative.startsWith(prefix + '/'))) {
    return { ok: false, code: 'TEST_PATH_OUTSIDE_SCOPE', message: 'test path must live under ' + TEST_PREFIXES.join(' or ') };
  }
  const absolute = path.resolve(root, relative);
  if (!absolute.startsWith(path.resolve(root) + path.sep)) {
    return { ok: false, code: 'TEST_PATH_INVALID', message: 'path escapes the repository' };
  }
  let stats;
  try {
    stats = fs.lstatSync(absolute);
  } catch {
    return { ok: false, code: 'TEST_PATH_MISSING', message: 'test file does not exist: ' + relative };
  }
  if (stats.isSymbolicLink()) return { ok: false, code: 'TEST_PATH_SYMLINK', message: 'test file is a symbolic link' };
  if (!stats.isFile()) return { ok: false, code: 'TEST_PATH_NOT_FILE', message: 'test path is not a regular file' };
  return { ok: true, path: relative, absolute };
}

export function validateTestPaths(raw, root) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, code: 'TEST_PATHS_REQUIRED', message: 'paths must list explicit test files' };
  }
  if (raw.length > MAX_TESTS) {
    return { ok: false, code: 'TEST_PATHS_TOO_MANY', message: 'paths has more than ' + MAX_TESTS + ' test files' };
  }
  const out = [];
  const seen = new Set();
  for (const value of raw) {
    const checked = validateTestPath(value, root);
    if (!checked.ok) return checked;
    if (seen.has(checked.path)) continue;
    seen.add(checked.path);
    out.push(checked);
  }
  return { ok: true, files: out };
}

function stepsFor(files) {
  const ts = files.filter(file => /\.test\.tsx?$/i.test(file.path)).map(file => file.absolute);
  const js = files.filter(file => /\.test\.(mjs|js)$/i.test(file.path)).map(file => file.absolute);
  const steps = [];
  if (ts.length > 0) steps.push({ name: 'node-test-ts', args: ['--experimental-strip-types', '--test-isolation=none', '--test', ...ts] });
  if (js.length > 0) steps.push({ name: 'node-test-js', args: ['--test-isolation=none', '--test', ...js] });
  return steps;
}

/**
 * Execute the named tests. Refuses to run without a full sandbox.
 */
export async function runTestFiles({ paths, root, subprocess, sandbox, signal, agentId, config = {} }) {
  if (!subprocess || typeof subprocess.spawn !== 'function' || typeof subprocess.resolveExecutable !== 'function') {
    throw new Error('TEST_SUBPROCESS_UNAVAILABLE: the subprocess service is required');
  }
  if (!sandbox || typeof sandbox.confine !== 'function') {
    throw new Error('TEST_SANDBOX_UNAVAILABLE: refusing to run tests without the DSH sandbox');
  }
  const workspaceRoot = normalizeRoot(root);
  const checked = validateTestPaths(paths, workspaceRoot);
  if (!checked.ok) throw new Error(checked.code + ': ' + checked.message);
  const steps = stepsFor(checked.files);
  const nodeExecutable = await subprocess.resolveExecutable('node', undefined, signal);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-medical-test-'));
  const env = safeEnvironment(temp);
  const started = Date.now();
  const deadline = started + TIMEOUT_MS;
  const stdoutParts = [];
  const stderrParts = [];
  const stepResults = [];
  let timedOut = false;
  let aborted = false;
  let exitCode = null;
  let sandboxEnforcement = 'full';

  try {
    for (const step of steps) {
      if (timedOut || aborted) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        timedOut = true;
        break;
      }
      const confined = await sandbox.confine([nodeExecutable, ...step.args], {
        mode: 'workspace-write',
        workspaceRoot,
        ...(agentId ? { sessionId: agentId } : {}),
      }, signal);
      if (!Array.isArray(confined.argv) || confined.argv.length === 0) {
        throw new Error('TEST_SANDBOX_INVALID: sandbox returned no confined argv');
      }
      const allowPartial = config.allowPartialSandbox === true;
      if (confined.enforcement !== 'full' && !(allowPartial && confined.enforcement === 'partial')) {
        throw new Error('TEST_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement (set allowPartialSandbox to accept it)');
      }
      sandboxEnforcement = confined.enforcement;

      const controller = new AbortController();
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
      }, remaining);
      timer.unref?.();

      let handle;
      let outcome = null;
      let stepError = null;
      try {
        handle = subprocess.spawn({
          argv: confined.argv,
          cwd: workspaceRoot,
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
            const guard = setTimeout(() => resolve({ stuck: true }), remaining + 5_000);
            guard.unref?.();
          }),
        ]);
        if (settled.stuck === true) {
          timedOut = true;
          try { handle.terminate(); } catch { /* already gone */ }
          try { await handle.waitForExit?.(new AbortController().signal); } catch { /* ignore */ }
        } else if (settled.error) {
          stepError = settled.error;
        } else {
          outcome = settled.value;
        }
      } catch (error) {
        stepError = error;
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      }

      const stdout = readCollected(handle?.collected?.stdout);
      const stderr = readCollected(handle?.collected?.stderr);
      stdoutParts.push('== ' + step.name + ' ==', stdout.text);
      stderrParts.push('== ' + step.name + ' ==', stderr.text);
      const stepExit = outcome && typeof outcome.exitCode === 'number' ? outcome.exitCode : null;
      stepResults.push({
        name: step.name,
        files: checked.files.length,
        exitCode: stepExit,
        signal: outcome && outcome.signal ? outcome.signal : null,
        timedOut,
        error: stepError ? (stepError instanceof Error ? stepError.message : String(stepError)) : null,
      });
      if (stepExit !== null) exitCode = stepExit;
      if (timedOut || aborted || stepError || stepExit !== 0) break;
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const stdoutRaw = stdoutParts.join('\n');
  const stderrRaw = stderrParts.join('\n');
  const secretFindings = [
    ...scanTextForSecrets(stdoutRaw, 'test stdout'),
    ...scanTextForSecrets(stderrRaw, 'test stderr'),
  ];
  const redacted = secretFindings.length > 0;
  const stdout = truncate(redacted ? '[REDACTED: possible secret material in test output]' : stdoutRaw);
  const stderr = truncate(redacted ? '[REDACTED: possible secret material in test output]' : stderrRaw);
  const durationMs = Date.now() - started;
  const status = timedOut ? 'TIMEOUT' : aborted ? 'ABORTED' : exitCode === 0 ? 'PASS' : 'FAIL';

  let audit = { ok: true, skipped: true };
  if (config.audit && config.audit.enabled !== false) {
    try {
      const store = createAudit(workspaceRoot, config.audit);
      await store.append({
        tool: 'medical_test_run',
        files: checked.files.map(file => file.path).slice(0, MAX_TESTS),
        status,
        exitCode,
        durationMs,
        timedOut,
        sandbox: 'workspace-write/' + sandboxEnforcement,
        secretRedacted: redacted,
        steps: stepResults,
        actor: agentId ?? null,
      });
      audit = { ok: true, file: path.relative(workspaceRoot, store.file).split(path.sep).join('/') };
    } catch (error) {
      audit = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return {
    command: 'tests',
    status,
    exitCode,
    timedOut,
    durationMs,
    files: checked.files.map(file => file.path),
    steps: stepResults,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated,
    secretRedacted: redacted,
    secretCodes: redacted ? [...new Set(secretFindings.map(finding => finding.code))] : [],
    sandbox: { mode: 'workspace-write', enforcement: sandboxEnforcement },
    sandboxWarning: sandboxEnforcement === 'full'
      ? null
      : 'Partial sandbox enforcement accepted because allowPartialSandbox is enabled; the tests ran outside a fully enforced sandbox.',
    audit,
    note: 'Explicit test files only. A test file is executable code: the result is what this run observed, not a guarantee about the repository.',
  };
}
