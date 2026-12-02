import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

/**
 * Subprocess adapter for tests. Node's piped stdio is blocked by the Windows
 * DSH sandbox (`spawn EPERM`), so the adapter redirects stdout/stderr to files
 * and exposes the same reader surface as the DSH subprocess service.
 */
export function fileBackedSubprocess() {
  return {
    async resolveExecutable(command) {
      return command;
    },
    spawn(spec) {
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-test-proc-'));
      const outFile = path.join(work, 'stdout.txt');
      const errFile = path.join(work, 'stderr.txt');
      const outFd = fs.openSync(outFile, 'w');
      const errFd = fs.openSync(errFile, 'w');
      const child = spawn(spec.argv[0], spec.argv.slice(1), {
        cwd: spec.cwd,
        env: spec.env ?? process.env,
        stdio: ['ignore', outFd, errFd],
        windowsHide: true,
      });
      fs.closeSync(outFd);
      fs.closeSync(errFd);
      const done = new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (exitCode, signal) => resolve({ exitCode, signal }));
      });
      const reader = file => ({
        readFrom() {
          try {
            return { text: fs.readFileSync(file, 'utf8'), nextOffset: 0, lossy: false };
          } catch {
            return { text: '', nextOffset: 0, lossy: true };
          }
        },
      });
      return {
        collected: { stdout: reader(outFile), stderr: reader(errFile) },
        done,
        terminate() {
          try { child.kill(); } catch { /* already gone */ }
        },
        waitForExit() {
          return done.then(() => true).catch(() => true);
        },
      };
    },
  };
}

export function permissiveSandbox() {
  return {
    async confine(argv) {
      return { argv: [...argv], enforcement: 'full' };
    },
  };
}

/** Run a process directly (test setup only) with file-backed stdio. */
export function runDirect(command, args, cwd) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-direct-'));
  const outFile = path.join(work, 'stdout.txt');
  const errFile = path.join(work, 'stderr.txt');
  const outFd = fs.openSync(outFile, 'w');
  const errFd = fs.openSync(errFile, 'w');
  const result = spawnSync(command, args, {
    cwd,
    stdio: ['ignore', outFd, errFd],
    windowsHide: true,
  });
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  return {
    status: result.status,
    stdout: fs.readFileSync(outFile, 'utf8'),
    stderr: fs.readFileSync(errFile, 'utf8'),
  };
}

export function makeGitRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-git-repo-'));
  runDirect('git', ['init', '-q', '-b', 'main'], root);
  runDirect('git', ['config', 'user.name', 'Test'], root);
  runDirect('git', ['config', 'user.email', 'test@example.com'], root);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(root, 'private', 'content', 'pathologies'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'content-quality-check.mjs'), 'process.exit(0)\n', 'utf8');
  fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'export const a = 1\n', 'utf8');
  fs.writeFileSync(path.join(root, 'src', 'a.test.mjs'), "import test from 'node:test';\ntest('a', () => {});\n", 'utf8');
  runDirect('git', ['add', '.'], root);
  runDirect('git', ['commit', '-q', '-m', 'chore: initial'], root);
  return root;
}

export function cleanDirectory(root) {
  fs.rmSync(root, { recursive: true, force: true });
}
