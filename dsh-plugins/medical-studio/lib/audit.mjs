import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { assertInside } from './paths.mjs';

/** SHA-256 of a buffer or string, lowercase hex. */
export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Append-only, bounded JSONL audit log stored inside the repository root. */
export function createAudit(root, options = {}) {
  const dirName = typeof options.dir === 'string' && options.dir.trim() !== '' ? options.dir : '.dsh-medical-audit';
  if (path.isAbsolute(dirName) || dirName.split(/[\\/]+/).includes('..')) {
    throw new Error('audit.dir must be a relative path inside the workspace');
  }
  const dir = path.resolve(root, dirName);
  assertInside(root, dir, 'audit directory');
  if (fs.existsSync(dir)) {
    const stats = fs.lstatSync(dir);
    if (stats.isSymbolicLink()) throw new Error('audit directory must not be a symbolic link');
    if (!stats.isDirectory()) throw new Error('audit path is not a directory');
  } else {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const realDir = fs.realpathSync(dir);
  assertInside(root, realDir, 'audit directory');
  const file = path.join(realDir, 'audit.jsonl');
  const maxBytes = Number.isSafeInteger(options.maxBytes) && options.maxBytes > 0 ? options.maxBytes : 5 * 1024 * 1024;

  async function append(record) {
    const line = JSON.stringify({ ...record, ts: new Date().toISOString() }) + '\n';
    try {
      const stats = fs.statSync(file);
      if (stats.size > maxBytes) fs.renameSync(file, file + '.1');
    } catch {
      // The first record creates the file.
    }
    await fs.promises.appendFile(file, line, { encoding: 'utf8', mode: 0o600 });
  }

  async function read(limit = 20) {
    const count = Math.min(Math.max(Number(limit) || 20, 1), 100);
    let text = '';
    try {
      text = await fs.promises.readFile(file, 'utf8');
    } catch {
      return [];
    }
    const lines = text.split(/\r?\n/).filter(Boolean);
    const selected = lines.slice(-count);
    const records = [];
    for (const line of selected) {
      try {
        records.push(JSON.parse(line));
      } catch {
        // A truncated final line is ignored rather than failing the audit read.
      }
    }
    return records;
  }

  return { dir: realDir, file, append, read };
}
