import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAudit } from './audit.mjs';
import { normalizeRoot } from './paths.mjs';
import { scanTextForSecrets } from './security.mjs';

const DEFAULT_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_CHARS = 32_000;
const MAX_CAPTURE_BYTES = 256 * 1024;
const MAX_SPILL_BYTES = 2 * 1024 * 1024;
const SAFE_ENV_KEYS = [
  'PATH',
  'SystemRoot',
  'SystemDrive',
  'COMSPEC',
  'PATHEXT',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMDATA',
];

/**
 * The typecheck is two fixed Node processes, exactly mirroring the npm script
 * `routes:generate && tsc --noEmit`, without invoking npm or a shell.
 *
 * `content-check` is the corpus lint (`npm run content:check`). It reads the
 * repository and exits non-zero on a blocking finding; it writes nothing, so
 * read-only presets may run it. `typecheck` is Dev-only because
 * `routes:generate` rewrites `src/routeTree.gen.ts`.
 */
const COMMANDS = Object.freeze({
  typecheck: Object.freeze([
    Object.freeze({ name: 'routes:generate', script: 'scripts/generate-routes.mjs', args: [] }),
    Object.freeze({ name: 'tsc', script: 'node_modules/typescript/bin/tsc', args: ['--noEmit'] }),
  ]),
  'content-check': Object.freeze([
    Object.freeze({ name: 'content:check', script: 'scripts/content-quality-check.mjs', args: [] }),
  ]),
  // Image licence gate: audits only the fiches staged in the index, so a fiche
  // without images (or with clean credits) can still be committed while an
  // unlicensed illustration blocks its own fiche.
  'content-images': Object.freeze([
    Object.freeze({ name: 'content:images', script: 'scripts/content-images-check.mjs', args: ['--staged'] }),
  ]),
  // ESLint reads the repository and writes nothing. It is intentionally a
  // fixed argv: no glob, no npm, no shell.
  lint: Object.freeze([
    Object.freeze({ name: 'lint', script: 'node_modules/eslint/bin/eslint.js', args: ['.'] }),
  ]),
});

const NOTES = Object.freeze({
  typecheck: 'Typecheck only. npm test, node --test, shells, and arbitrary commands are disabled in the Dev preset.',
  'content-check': 'Corpus lint only. It reads the repository and writes nothing; npm test, node --test, shells, and arbitrary commands stay disabled.',
  'content-images': 'Image licence gate on the staged content fiches only. It reads private/content and the Git index; shells and arbitrary commands stay disabled.',
  lint: 'ESLint only (eslint .). It reads the repository and writes nothing; npm test, node --test, shells, and arbitrary commands stay disabled.',
});

function truncate(text) {
  if (text.length <= MAX_OUTPUT_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_OUTPUT_CHARS) + '\n... [output truncated]', truncated: true };
}

function readCollected(reader) {
  if (!reader) return { text: '', lossy: false, spillPath: null };
  try {
    const result = reader.readFrom(0);
    return { text: String(result.text ?? ''), lossy: result.lossy === true, spillPath: result.spillPath ?? null };
  } catch {
    return { text: '', lossy: true, spillPath: null };
  }
}

function safeEnvironment(temp) {
  const env = {};
  for (const key of SAFE_ENV_KEYS) {
    if (typeof process.env[key] === 'string') env[key] = process.env[key];
  }
  const home = path.join(temp, 'home');
  const appData = path.join(temp, 'appdata');
  const localAppData = path.join(temp, 'localappdata');
  const tempDir = path.join(temp, 'tmp');
  for (const dir of [home, appData, localAppData, tempDir]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  env.HOME = home;
  env.USERPROFILE = home;
  env.APPDATA = appData;
  env.LOCALAPPDATA = localAppData;
  env.TEMP = tempDir;
  env.TMP = tempDir;
  env.NO_COLOR = '1';
  return env;
}

function timeoutValue(raw) {
  return Number.isSafeInteger(raw) && raw >= 10 ? Math.min(raw, DEFAULT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
}

function appendOutput(parts, label, stdout, stderr) {
  parts.push('== ' + label + ' ==');
  if (stdout) parts.push(stdout);
  if (stderr) parts.push(stderr);
}

/**
 * Run the one fixed, non-test typecheck in the Dev preset.
 * Fail closed when the sandbox or subprocess service is missing or partial.
 */
export async function runDevCommand({ command, root, subprocess, sandbox, signal, agentId, config = {} }) {
  const steps = COMMANDS[command];
  if (!steps) throw new Error('medical_dev_run only accepts ' + Object.keys(COMMANDS).join(', '));
  if (!subprocess || typeof subprocess.spawn !== 'function') {
    throw new Error('DEV_SUBPROCESS_UNAVAILABLE: the subprocess service is required');
  }
  if (!sandbox || typeof sandbox.confine !== 'function') {
    throw new Error('DEV_SANDBOX_UNAVAILABLE: refusing to run without the DSH sandbox');
  }
  const workspaceRoot = normalizeRoot(root);
  const timeoutMs = timeoutValue(config.timeoutMs);
  const deadline = Date.now() + timeoutMs;
  const nodeExecutable = await subprocess.resolveExecutable('node', undefined, signal);

  for (const step of steps) {
    const script = path.resolve(workspaceRoot, step.script);
    if (!fs.existsSync(script)) {
      throw new Error('DEV_COMMAND_SCRIPT_NOT_FOUND: ' + step.script);
    }
  }

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-medical-dev-'));
  const env = safeEnvironment(temp);
  const started = Date.now();
  const stdoutParts = [];
  const stderrParts = [];
  const stepResults = [];
  let timedOut = false;
  let abortReason = null;
  let exitCode = null;
  let sandboxEnforcement = 'full';

  try {
    for (const step of steps) {
      if (timedOut || abortReason) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        timedOut = true;
        break;
      }
      const script = path.resolve(workspaceRoot, step.script);
      const argv = [nodeExecutable, script, ...step.args];
      const policy = {
        mode: 'workspace-write',
        workspaceRoot,
        ...(agentId ? { sessionId: agentId } : {}),
      };
      const confined = await sandbox.confine(argv, policy, signal);
      if (!Array.isArray(confined.argv) || confined.argv.length === 0) {
        throw new Error('DEV_SANDBOX_INVALID: sandbox returned no confined argv');
      }
      const allowPartial = config.allowPartialSandbox === true;
      if (confined.enforcement !== 'full' && !(allowPartial && confined.enforcement === 'partial')) {
        throw new Error('DEV_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement (set allowPartialSandbox to accept it)');
      }
      sandboxEnforcement = confined.enforcement;

      const controller = new AbortController();
      const onAbort = () => {
        abortReason = 'aborted';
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
        const result = await Promise.race([
          handle.done.then(value => ({ value })).catch(error => ({ error })),
          new Promise(resolve => {
            const wait = setTimeout(() => resolve({ timedOut: true }), remaining);
            wait.unref?.();
          }),
        ]);
        if (result && result.timedOut === true) {
          timedOut = true;
          handle.terminate();
          await Promise.race([
            handle.waitForExit?.(new AbortController().signal) ?? Promise.resolve(true),
            new Promise(resolve => setTimeout(() => resolve(false), 2_000).unref?.()),
          ]);
        } else if (result && result.error) {
          stepError = result.error;
        } else {
          outcome = result.value;
        }
      } catch (error) {
        stepError = error;
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (handle && !outcome && !timedOut && !stepError) {
          try { handle.terminate(); } catch { /* already gone */ }
        }
      }

      const stdout = readCollected(handle?.collected?.stdout);
      const stderr = readCollected(handle?.collected?.stderr);
      appendOutput(stdoutParts, step.name, stdout.text, '');
      appendOutput(stderrParts, step.name, '', stderr.text);
      const stepExit = outcome && typeof outcome.exitCode === 'number' ? outcome.exitCode : null;
      stepResults.push({
        name: step.name,
        exitCode: stepExit,
        signal: outcome && outcome.signal ? outcome.signal : null,
        timedOut,
        error: stepError ? (stepError instanceof Error ? stepError.message : String(stepError)) : null,
      });
      if (stepExit !== null) exitCode = stepExit;
      if (timedOut || abortReason || stepError || stepExit !== 0) break;
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const stdoutRaw = stdoutParts.join('\n');
  const stderrRaw = stderrParts.join('\n');
  const secretFindings = [
    ...scanTextForSecrets(stdoutRaw, 'medical_dev_run stdout'),
    ...scanTextForSecrets(stderrRaw, 'medical_dev_run stderr'),
  ];
  const redacted = secretFindings.length > 0;
  const stdout = truncate(redacted ? '[REDACTED: possible secret material in command output]' : stdoutRaw);
  const stderr = truncate(redacted ? '[REDACTED: possible secret material in command output]' : stderrRaw);
  const durationMs = Date.now() - started;
  const status = timedOut ? 'TIMEOUT' : abortReason === 'aborted' ? 'ABORTED' : exitCode === 0 ? 'PASS' : 'FAIL';

  let audit = { ok: true, skipped: true };
  if (config.audit && config.audit.enabled !== false) {
    try {
      const store = createAudit(workspaceRoot, config.audit);
      await store.append({
        tool: 'medical_dev_run',
        command,
        sessionId: agentId ?? null,
        status,
        exitCode,
        durationMs,
        timedOut,
        sandbox: 'workspace-write/' + sandboxEnforcement,
        secretRedacted: redacted,
        steps: stepResults,
      });
      audit = { ok: true, file: path.relative(workspaceRoot, store.file).split(path.sep).join('/') };
    } catch (error) {
      audit = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return {
    command,
    status,
    exitCode,
    timedOut,
    durationMs,
    steps: stepResults,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated,
    secretRedacted: redacted,
    secretCodes: redacted ? [...new Set(secretFindings.map(finding => finding.code))] : [],
    sandbox: { mode: 'workspace-write', enforcement: sandboxEnforcement },
    sandboxWarning: sandboxEnforcement === 'full'
      ? null
      : 'Partial sandbox enforcement accepted because allowPartialSandbox is enabled; the command ran outside a fully enforced sandbox.',
    audit,
    note: NOTES[command] ?? 'Fixed command only. Shells and arbitrary commands are disabled.',
  };
}
