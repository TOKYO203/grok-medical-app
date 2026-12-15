/**
 * Git policy for the Medical Hub: branches, paths, commit messages, and pull
 * requests. Pure functions only — the runner in `git-run.mjs` owns processes and
 * the audit log.
 *
 * The Hub is allowed to finish its own loop (branch, commit, push, PR) but not
 * to reach a protected branch, force a push, or commit a path outside the
 * declared scope. Every refusal returns a stable code so the guard, the tests,
 * and the audit log can agree on the reason.
 */

import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from './paths.mjs';

export const GIT_ACTIONS = Object.freeze(['status', 'diff', 'log', 'checks', 'sync', 'branch', 'commit', 'unstage', 'push', 'pr', 'merge', 'revert', 'update']);
export const READONLY_GIT_ACTIONS = Object.freeze(['status', 'diff', 'log', 'checks']);
export const PROTECTED_BRANCHES = Object.freeze(['main', 'master']);
export const HUB_BRANCH_PATTERN = Object.freeze(/^medical-hub\/[a-z0-9][a-z0-9._-]{1,59}$/);
// `public/nosographie` is the only published asset directory the Hub may deliver
// (credits and credited images, e.g. CREDITS.md and neurologie.jpg). Every other
// `public/**` path stays refused: the prefix match below requires a `/` boundary,
// so `public/nosographie-malicious/...` is NOT inside `public/nosographie`.
// `scripts` and the root `package.json` are committable: the contract tests and
// the npm test script live there, and a CI fix must be deliverable.
export const COMMIT_PREFIXES = Object.freeze(['src', 'tests', 'scripts', 'private/content', 'dsh-plugins', 'docs', 'public/nosographie', 'package.json']);
export const MAX_COMMIT_PATHS = 50;
export const MAX_COMMIT_MESSAGE = 2000;
export const MAX_PR_BODY = 4000;
export const MAX_PR_TITLE = 120;
export const MAX_OUTPUT_BYTES = 256 * 1024;

const CONVENTIONAL = /^(feat|fix|docs|chore|test|refactor|perf|style|build|ci|revert)(\([a-z0-9-]{1,30}\))?: .{3,100}$/;
const BRANCH_ALLOWED = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/;

function fail(code, message) {
  return { ok: false, code, message };
}

/** Accept a plain relative path, no path magic, no traversal, no NUL. */
export function normalizeRelativePath(raw) {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().replace(/\\/g, '/');
  if (value === '' || value.length > 300) return null;
  if (value.includes('\u0000') || value.includes('\n') || value.includes('\r')) return null;
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) return null;
  if (value.startsWith('-')) return null;
  if (/[*?[\]{}]/.test(value)) return null;
  if (value.includes(':')) return null;
  value = value.replace(/\/+$/, '');
  const segments = value.split('/');
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) return null;
  if (segments[0] === '.git' || segments.includes('.git')) return null;
  return value;
}

/**
 * Validate one commit/diff path.
 * - must be a relative file path, never a directory (so `git add` cannot sweep
 *   unrelated work in by accident);
 * - must live under one of the allowed prefixes;
 * - a path that no longer exists is accepted: it is a deletion.
 */
export function validateCommitPath(raw, root, prefixes = COMMIT_PREFIXES) {
  const relative = normalizeRelativePath(raw);
  if (relative === null) return fail('GIT_PATH_INVALID', 'path must be a relative file path without magic, traversal, or drive letter');
  if (isSecretPath(relative)) return fail('GIT_PATH_SECRET', 'path names credential-bearing material');
  const inPrefix = prefixes.some(prefix => relative === prefix || relative.startsWith(prefix + '/'));
  if (!inPrefix) {
    return fail('GIT_PATH_OUTSIDE_SCOPE', 'path must be under ' + prefixes.join(', '));
  }
  const absolute = path.resolve(root, relative);
  if (!absolute.startsWith(path.resolve(root) + path.sep)) {
    return fail('GIT_PATH_INVALID', 'path escapes the repository');
  }
  if (fs.existsSync(absolute)) {
    let stats;
    try {
      stats = fs.lstatSync(absolute);
    } catch {
      return fail('GIT_PATH_INVALID', 'path cannot be inspected');
    }
    if (stats.isSymbolicLink()) return fail('GIT_PATH_SYMLINK', 'path is a symbolic link');
    if (stats.isDirectory()) return fail('GIT_PATH_IS_DIRECTORY', 'path must name a file, not a directory');
  }
  return { ok: true, path: relative };
}

export function validateCommitPaths(raw, root, prefixes = COMMIT_PREFIXES) {
  if (!Array.isArray(raw) || raw.length === 0) return fail('GIT_PATHS_REQUIRED', 'paths must list the files to commit');
  if (raw.length > MAX_COMMIT_PATHS) return fail('GIT_PATHS_TOO_MANY', 'paths has too many entries');
  const out = [];
  const seen = new Set();
  for (const value of raw) {
    const checked = validateCommitPath(value, root, prefixes);
    if (!checked.ok) return checked;
    if (seen.has(checked.path)) continue;
    seen.add(checked.path);
    out.push(checked.path);
  }
  return { ok: true, paths: out };
}

export function validateCommitMessage(raw) {
  if (typeof raw !== 'string') return fail('GIT_MESSAGE_REQUIRED', 'message is required');
  const message = raw.trim();
  if (message === '') return fail('GIT_MESSAGE_REQUIRED', 'message is required');
  if (message.length > MAX_COMMIT_MESSAGE) return fail('GIT_MESSAGE_TOO_LONG', 'message exceeds ' + MAX_COMMIT_MESSAGE + ' characters');
  if (message.includes('\u0000')) return fail('GIT_MESSAGE_INVALID', 'message contains a NUL character');
  const [subject] = message.split('\n');
  if (!CONVENTIONAL.test(subject)) {
    return fail('GIT_MESSAGE_FORMAT', 'subject must be a conventional commit such as "feat(hub): ..." with 3 to 100 characters');
  }
  return { ok: true, message };
}

/** Hub branches only; protected and detached branches are refused. */
export function validateBranchName(raw, { requireHubPattern = false } = {}) {
  if (typeof raw !== 'string') return fail('GIT_BRANCH_REQUIRED', 'branch is required');
  const name = raw.trim();
  if (name === '' || name.length > 80) return fail('GIT_BRANCH_INVALID', 'branch name is empty or too long');
  if (!BRANCH_ALLOWED.test(name) || name.includes('..') || name.includes('//') || name.includes('@{')) {
    return fail('GIT_BRANCH_INVALID', 'branch name contains unsupported characters');
  }
  if (name.endsWith('/') || name.endsWith('.') || name.endsWith('.lock')) {
    return fail('GIT_BRANCH_INVALID', 'branch name has an invalid suffix');
  }
  if (PROTECTED_BRANCHES.includes(name)) {
    return fail('GIT_BRANCH_PROTECTED', 'main and master are human-only branches');
  }
  if (requireHubPattern && !HUB_BRANCH_PATTERN.test(name)) {
    return fail('GIT_BRANCH_NOT_HUB', 'push and pull requests require a medical-hub/* branch');
  }
  return { ok: true, branch: name };
}

export function validatePrTitle(raw) {
  if (typeof raw !== 'string') return fail('GIT_PR_TITLE_REQUIRED', 'title is required');
  const title = raw.trim();
  if (title.length < 5 || title.length > MAX_PR_TITLE) return fail('GIT_PR_TITLE_INVALID', 'title must have 5 to ' + MAX_PR_TITLE + ' characters');
  if (title.includes('\u0000') || title.includes('\n') || title.includes('\r')) {
    return fail('GIT_PR_TITLE_INVALID', 'title must be a single line');
  }
  return { ok: true, title };
}

export function validatePrBody(raw) {
  if (raw === undefined || raw === null) return { ok: true, body: '' };
  if (typeof raw !== 'string') return fail('GIT_PR_BODY_INVALID', 'body must be a string');
  const body = raw.trim();
  if (body.length > MAX_PR_BODY) return fail('GIT_PR_BODY_TOO_LONG', 'body exceeds ' + MAX_PR_BODY + ' characters');
  if (body.includes('\u0000')) return fail('GIT_PR_BODY_INVALID', 'body contains a NUL character');
  return { ok: true, body };
}

function headerFrom(line) {
  // "## main...origin/main [ahead 1, behind 2]" | "## No commits yet on main" | "## HEAD (no branch)"
  const value = line.slice(2).trim();
  if (value.startsWith('HEAD (no branch)') || value.startsWith('No commits yet on')) {
    return { branch: value.startsWith('No commits yet on') ? value.replace('No commits yet on ', '') : '', upstream: '', ahead: 0, behind: 0, detached: true };
  }
  const [left, ...rest] = value.split(' ');
  const [branch, upstream] = left.split('...');
  const flags = rest.join(' ');
  const ahead = Number((flags.match(/ahead (\d+)/) || [])[1] || 0);
  const behind = Number((flags.match(/behind (\d+)/) || [])[1] || 0);
  return { branch, upstream: upstream || '', ahead, behind, detached: false };
}

/**
 * Parse `git status --porcelain=v1 -z --branch` output (NUL separated).
 * Rename/copy entries carry the original path in the following NUL field.
 */
export function parseStatus(output) {
  const fields = String(output).split('\u0000').filter(field => field !== '');
  const result = { branch: '', upstream: '', ahead: 0, behind: 0, detached: false, files: [] };
  let index = 0;
  if (fields.length > 0 && fields[0].startsWith('## ')) {
    Object.assign(result, headerFrom(fields[0]));
    index = 1;
  }
  for (; index < fields.length; index++) {
    const entry = fields[index];
    if (entry.length < 4) continue;
    const code = entry.slice(0, 2);
    const file = entry.slice(3);
    const item = { code, path: file };
    if (/[RC]/.test(code) && index + 1 < fields.length) {
      item.from = fields[index + 1];
      index++;
    }
    result.files.push(item);
    if (result.files.length >= 200) break;
  }
  return result;
}

/** True when a staged path is one of the declared paths. */
export function isDeclaredPath(file, paths) {
  return paths.includes(file);
}

/** Split a `-z` path list. */
export function splitPathList(output) {
  return String(output)
    .split('\u0000')
    .map(value => value.trim())
    .filter(Boolean);
}

export function isProtectedBranch(name) {
  return PROTECTED_BRANCHES.includes(String(name));
}
