/**
 * Managed dev server for the Medical Hub.
 *
 * One fixed command (`node scripts/with-app-env.mjs vite dev --host 0.0.0.0
 * --port <port>`) is started in the repository root, detached from the DSH
 * process, with stdout/stderr appended to `.dsh-medical-audit/dev-server.log`
 * and its PID recorded in `.dsh-medical-audit/dev-server.json`.
 *
 * The tool never kills a server it did not start: a responding port without a
 * managed PID is reported as busy, not adopted. No arbitrary command, no shell.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const DEV_SERVER_PID_FILE = 'dev-server.json';
export const DEV_SERVER_LOG_FILE = 'dev-server.log';
const AUDIT_DIR = '.dsh-medical-audit';
const START_TIMEOUT_MS = 120_000;
const LOG_TAIL_BYTES = 16 * 1024;
const MAX_LOG_BYTES = 5 * 1024 * 1024;

export function validateServerAction(raw) {
  if (raw === 'start' || raw === 'stop' || raw === 'status') return raw;
  throw new Error('DEV_SERVER_ACTION_INVALID: action must be start, stop or status');
}

export function validateServerPort(raw) {
  const port = raw === undefined ? 8080 : Number(raw);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error('DEV_SERVER_PORT_INVALID: port must be an integer between 1 and 65535');
  }
  return port;
}

function stateFile(root) {
  return path.join(root, AUDIT_DIR, DEV_SERVER_PID_FILE);
}

function logFile(root) {
  return path.join(root, AUDIT_DIR, DEV_SERVER_LOG_FILE);
}

function readState(root) {
  try {
    const state = JSON.parse(fs.readFileSync(stateFile(root), 'utf8'));
    if (!state || !Number.isSafeInteger(state.pid) || state.pid <= 0) return null;
    return state;
  } catch {
    return null;
  }
}

function writeState(root, state) {
  fs.mkdirSync(path.join(root, AUDIT_DIR), { recursive: true });
  const target = stateFile(root);
  const temporary = target + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(temporary, target);
}

function removeState(root) {
  try {
    fs.unlinkSync(stateFile(root));
  } catch {
    /* already gone */
  }
}

export function isProcessAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function probe(port, timeoutMs = 1500) {
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/', {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, ready: response.status < 500 };
  } catch {
    return null;
  }
}

function tail(file, maxBytes = LOG_TAIL_BYTES) {
  try {
    const size = fs.statSync(file).size;
    const start = Math.max(0, size - maxBytes);
    const length = size - start;
    const buffer = Buffer.alloc(length);
    const fd = fs.openSync(file, 'r');
    try {
      fs.readSync(fd, buffer, 0, length, start);
    } finally {
      fs.closeSync(fd);
    }
    return buffer.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-20);
  } catch {
    return [];
  }
}

function rotateLog(file) {
  try {
    if (fs.statSync(file).size > MAX_LOG_BYTES) fs.renameSync(file, file + '.1');
  } catch {
    /* no log yet */
  }
}

function killTree(pid) {
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return result.status === 0;
  }
  try {
    process.kill(-pid, 'SIGTERM');
    return true;
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }
}

function waitForExit(pid, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    const until = Date.now() + 100;
    while (Date.now() < until) { /* short busy wait; start/stop are rare */ }
  }
  return !isProcessAlive(pid);
}

function stopManaged(root, state) {
  const pid = state.pid;
  let killed = false;
  if (isProcessAlive(pid)) {
    killed = killTree(pid);
    if (!waitForExit(pid, 5000) && process.platform !== 'win32') {
      try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ }
      waitForExit(pid, 2000);
    }
  }
  removeState(root);
  return { stopped: true, pid, killed, logTail: tail(logFile(root)) };
}

/**
 * @param {object} options
 * @param {'start'|'stop'|'status'} options.action
 * @param {string} options.root
 * @param {number} [options.port]
 * @param {string} [options.nodeExecutable]
 * @param {number} [options.readyTimeoutMs]
 * @param {AbortSignal} [options.signal]
 */
export async function runDevServer({
  action,
  root,
  port,
  nodeExecutable = process.execPath,
  readyTimeoutMs = START_TIMEOUT_MS,
  signal,
} = {}) {
  const targetAction = validateServerAction(action);
  if (typeof root !== 'string' || root === '') throw new Error('DEV_SERVER_ROOT_INVALID: repository root is required');
  const targetPort = validateServerPort(port);
  const repository = path.resolve(root);
  const logPath = logFile(repository);

  if (targetAction === 'status') {
    const state = readState(repository);
    if (state) {
      const alive = isProcessAlive(state.pid);
      if (!alive) removeState(repository);
      const reachable = alive ? await probe(state.port) : null;
      return {
        action: 'status',
        running: alive,
        managed: true,
        pid: state.pid,
        port: state.port,
        startedAt: state.startedAt,
        uptimeSec: Math.max(0, Math.round((Date.now() - Date.parse(state.startedAt)) / 1000)),
        httpStatus: reachable ? reachable.status : null,
        ready: Boolean(reachable && reachable.ready),
        logPath,
        logTail: tail(logPath),
      };
    }
    const reachable = await probe(targetPort);
    return {
      action: 'status',
      running: false,
      managed: false,
      pid: null,
      port: targetPort,
      httpStatus: reachable ? reachable.status : null,
      ready: Boolean(reachable && reachable.ready),
      logPath,
      logTail: [],
      note: reachable ? 'A server responds on this port but was not started by medical_dev_server; it will not be stopped.' : null,
    };
  }

  if (targetAction === 'stop') {
    const state = readState(repository);
    if (!state) {
      return { action: 'stop', stopped: false, running: false, port: targetPort, logPath, logTail: [] };
    }
    return { action: 'stop', ...stopManaged(repository, state) };
  }

  const existing = readState(repository);
  if (existing) {
    if (isProcessAlive(existing.pid)) {
      const reachable = await probe(existing.port);
      return {
        action: 'start',
        started: false,
        alreadyRunning: true,
        pid: existing.pid,
        port: existing.port,
        ready: Boolean(reachable && reachable.ready),
        startedAt: existing.startedAt,
        logPath,
        logTail: tail(logPath),
      };
    }
    removeState(repository);
  }

  if (await probe(targetPort)) {
    throw new Error('DEV_SERVER_PORT_BUSY: port ' + targetPort + ' already responds and is not managed by medical_dev_server');
  }
  const script = path.join(repository, 'scripts', 'with-app-env.mjs');
  if (!fs.existsSync(script)) throw new Error('DEV_SERVER_SCRIPT_MISSING: scripts/with-app-env.mjs was not found');

  fs.mkdirSync(path.join(repository, AUDIT_DIR), { recursive: true });
  rotateLog(logPath);
  const logFd = fs.openSync(logPath, 'a');
  const argv = [nodeExecutable, script, 'vite', 'dev', '--host', '0.0.0.0', '--port', String(targetPort)];
  let child;
  try {
    child = spawn(argv[0], argv.slice(1), {
      cwd: repository,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    });
  } finally {
    fs.closeSync(logFd);
  }
  if (!child.pid) throw new Error('DEV_SERVER_SPAWN_FAILED: no PID returned');
  const startedAt = new Date().toISOString();
  writeState(repository, { pid: child.pid, port: targetPort, startedAt, logPath, command: argv.slice(1).join(' ') });
  child.unref();

  let exited = false;
  let exitCode = null;
  child.once('exit', code => { exited = true; exitCode = code; });

  const deadline = Date.now() + readyTimeoutMs;
  while (Date.now() < deadline) {
    if (signal && signal.aborted) {
      stopManaged(repository, { pid: child.pid });
      throw new Error('DEV_SERVER_ABORTED: start aborted');
    }
    if (exited) {
      removeState(repository);
      throw new Error('DEV_SERVER_EXITED: the dev server exited with code ' + exitCode + '; see ' + logPath);
    }
    const reachable = await probe(targetPort);
    if (reachable && reachable.ready) {
      return {
        action: 'start',
        started: true,
        alreadyRunning: false,
        pid: child.pid,
        port: targetPort,
        ready: true,
        startedAt,
        logPath,
        logTail: tail(logPath),
      };
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // Still alive but not ready: keep it, report starting rather than killing it.
  return {
    action: 'start',
    started: true,
    alreadyRunning: false,
    pid: child.pid,
    port: targetPort,
    ready: false,
    startedAt,
    logPath,
    logTail: tail(logPath),
    note: 'The process is running but the port did not answer within the timeout; check the log.',
  };
}
