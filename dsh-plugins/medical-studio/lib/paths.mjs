import fs from 'node:fs';
import path from 'node:path';

const SECRET_BASENAMES = new Set([
  '.env',
  '.env.local',
  '.env.development',
  '.env.production',
  '.env.test',
  '.npmrc',
  '.yarnrc',
  '.git-credentials',
  '.netrc',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'credentials',
  'credentials.json',
  'secrets.json',
  'service-account.json',
  'service_account.json',
  'auth.json',
  'cookies.sqlite',
]);

const SECRET_SUFFIXES = ['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore'];

const SECRET_SEGMENTS = new Set(['.git', '.ssh', '.aws', '.azure', '.gnupg', '.kube']);

export class PathGuardError extends Error {
  constructor(message, code = 'PATH_REJECTED') {
    super(message);
    this.name = 'PathGuardError';
    this.code = code;
  }
}

/** Whether a path segment list names a credential-bearing file or directory. */
export function isSecretPath(target) {
  const segments = String(target).split(/[\\/]+/).filter(Boolean).map(segment => segment.toLowerCase());
  if (segments.some(segment => SECRET_SEGMENTS.has(segment))) return true;
  const base = segments.length === 0 ? '' : segments[segments.length - 1];
  if (SECRET_BASENAMES.has(base)) return true;
  if (SECRET_SUFFIXES.some(suffix => base.endsWith(suffix))) return true;
  if (/^\.env(\..+)?$/.test(base)) return true;
  return false;
}

/** Resolve and verify the repository root. Throws when it is not an existing directory. */
export function normalizeRoot(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new PathGuardError('workspaceRoot must be a non-empty absolute path', 'ROOT_INVALID');
  }
  const resolved = path.resolve(root);
  let stats;
  try {
    stats = fs.statSync(resolved);
  } catch {
    throw new PathGuardError(`workspaceRoot does not exist: ${resolved}`, 'ROOT_MISSING');
  }
  if (!stats.isDirectory()) {
    throw new PathGuardError(`workspaceRoot is not a directory: ${resolved}`, 'ROOT_INVALID');
  }
  return fs.realpathSync(resolved);
}

/** True when target is the root or one of its descendants. */
export function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

/** Throw PathGuardError unless target stays inside root. */
export function assertInside(root, target, label = 'path') {
  if (!isInside(root, target)) {
    throw new PathGuardError(`${label} escapes the configured workspace`, 'PATH_OUTSIDE_ROOT');
  }
}

/** Resolve an existing file, reject symlinks, and confine it to root. */
export function resolveExistingFile(root, relative, label = 'path') {
  if (typeof relative !== 'string' || relative.trim() === '' || path.isAbsolute(relative)) {
    throw new PathGuardError(`${label} must be a relative path`, 'PATH_INVALID');
  }
  const target = path.resolve(root, relative);
  assertInside(root, target, label);
  let stats;
  try {
    stats = fs.lstatSync(target);
  } catch {
    throw new PathGuardError(`${label} does not exist`, 'PATH_MISSING');
  }
  if (stats.isSymbolicLink()) {
    throw new PathGuardError(`${label} is a symbolic link`, 'PATH_SYMLINK');
  }
  if (!stats.isFile()) {
    throw new PathGuardError(`${label} is not a regular file`, 'PATH_NOT_FILE');
  }
  const real = fs.realpathSync(target);
  assertInside(root, real, label);
  return real;
}

/** Resolve a path that may be created later; the parent must exist and stay inside root. */
export function resolveNewFile(root, relative, label = 'path') {
  if (typeof relative !== 'string' || relative.trim() === '' || path.isAbsolute(relative)) {
    throw new PathGuardError(`${label} must be a relative path`, 'PATH_INVALID');
  }
  const target = path.resolve(root, relative);
  assertInside(root, target, label);
  const parent = path.dirname(target);
  let realParent;
  try {
    realParent = fs.realpathSync(parent);
  } catch {
    throw new PathGuardError(`${label} has no existing parent directory`, 'PATH_PARENT_MISSING');
  }
  assertInside(root, realParent, label);
  if (fs.existsSync(target)) {
    const stats = fs.lstatSync(target);
    if (stats.isSymbolicLink()) {
      throw new PathGuardError(`${label} is a symbolic link`, 'PATH_SYMLINK');
    }
    if (stats.isDirectory()) {
      throw new PathGuardError(`${label} is a directory`, 'PATH_NOT_FILE');
    }
    const real = fs.realpathSync(target);
    assertInside(root, real, label);
    return real;
  }
  return path.join(realParent, path.basename(target));
}

/** Resolve a read target that may be a file or a directory. */
export function resolveReadTarget(root, relative, label = 'path') {
  const value = relative === undefined || relative === null || relative === '' ? '.' : relative;
  if (path.isAbsolute(value)) {
    throw new PathGuardError(`${label} must be a relative path`, 'PATH_INVALID');
  }
  const target = path.resolve(root, value);
  assertInside(root, target, label);
  let stats;
  try {
    stats = fs.lstatSync(target);
  } catch {
    throw new PathGuardError(`${label} does not exist`, 'PATH_MISSING');
  }
  if (stats.isSymbolicLink()) {
    throw new PathGuardError(`${label} is a symbolic link`, 'PATH_SYMLINK');
  }
  const real = fs.realpathSync(target);
  assertInside(root, real, label);
  return real;
}

/** True when relative is one of the prefixes or below it. */
export function isUnderPrefix(root, target, prefix) {
  let base;
  try {
    base = path.dirname(resolveNewFile(root, path.join(prefix, '.probe'), 'prefix'));
  } catch {
    // A prefix directory that does not exist cannot contain a target.
    return false;
  }
  return isInside(base, target);
}
