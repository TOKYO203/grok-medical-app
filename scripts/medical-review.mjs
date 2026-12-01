#!/usr/bin/env node
/**
 * Human-only medical review CLI. It is intentionally outside the DSH presets:
 * medical agents have no bash/terminal and cannot run it. It updates the fiche's
 * review fields, signs an independent review record with an Ed25519 key held
 * outside the repository, and leaves publication to the human reviewer.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256 } from '../dsh-plugins/medical-studio/lib/audit.mjs';
import {
  publicKeyId,
  REVIEW_PUBLIC_KEY,
  reviewRecordPath,
  signReview,
} from '../dsh-plugins/medical-studio/lib/reviews.mjs';
import { scanFicheSecurity } from '../dsh-plugins/medical-studio/lib/security.mjs';
import { validateFiche } from '../dsh-plugins/medical-studio/lib/validate.mjs';

const ROOT = process.cwd();
const PRIVATE_KEY = path.join(os.homedir(), '.dsh', 'medical-review-ed25519.key');
const CONTENT_ROOTS = ['private/content/pathologies', 'private/content/signes'];

function usage() {
  console.log(`Usage:
  node scripts/medical-review.mjs --init-keys
  node scripts/medical-review.mjs --file <path> --reviewer "<nom>" --status reviewed|published [--note "..."] --confirm

--init-keys generates the Ed25519 keypair if missing. The private key stays at
${PRIVATE_KEY}; the public key is written to ${REVIEW_PUBLIC_KEY}.
A review record is written to .dsh-medical-reviews/<slug>.json.
No network access, no automatic publication.`);
}

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      result[key] = next;
      index++;
    } else {
      result[key] = true;
    }
  }
  return result;
}

function assertKeyOutsideRepository(keyPath) {
  const relative = path.relative(ROOT, keyPath);
  if (relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)) {
    throw new Error('The private key must stay outside the repository');
  }
}

function loadOrCreateKeys() {
  assertKeyOutsideRepository(PRIVATE_KEY);
  fs.mkdirSync(path.dirname(PRIVATE_KEY), { recursive: true, mode: 0o700 });
  let privateKeyPem;
  let created = false;
  if (fs.existsSync(PRIVATE_KEY)) {
    privateKeyPem = fs.readFileSync(PRIVATE_KEY, 'utf8');
  } else {
    const pair = crypto.generateKeyPairSync('ed25519');
    privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    fs.writeFileSync(PRIVATE_KEY, privateKeyPem, { encoding: 'utf8', mode: 0o600 });
    created = true;
  }
  const derivedPublic = crypto.createPublicKey(privateKeyPem).export({ type: 'spki', format: 'pem' });
  const publicPath = path.resolve(ROOT, REVIEW_PUBLIC_KEY);
  const publicDir = path.dirname(publicPath);
  fs.mkdirSync(publicDir, { recursive: true });
  if (fs.existsSync(publicPath)) {
    const existing = fs.readFileSync(publicPath, 'utf8');
    if (publicKeyId(existing) !== publicKeyId(derivedPublic)) {
      throw new Error('Existing public key does not match the private key; refusing to overwrite');
    }
  } else {
    fs.writeFileSync(publicPath, derivedPublic, { encoding: 'utf8', mode: 0o644 });
  }
  return { privateKeyPem, publicKeyPem: derivedPublic, publicPath, created };
}

function initKeys() {
  const keys = loadOrCreateKeys();
  console.log('Medical review keys ready.');
  console.log('private: ' + PRIVATE_KEY + (keys.created ? ' (created)' : ' (existing)'));
  console.log('public:  ' + keys.publicPath);
  console.log('keyId:   ' + publicKeyId(keys.publicKeyPem));
  console.log('');
  console.log('Backup the private key now with an encrypted archive (7-Zip AES-256 or age -p):');
  console.log('  Do not commit it, do not sync it in clear, store the passphrase in a password manager.');
}

function resolveFiche(fileArg) {
  if (typeof fileArg !== 'string' || fileArg.trim() === '') throw new Error('--file is required');
  const target = path.resolve(ROOT, fileArg);
  const relative = path.relative(ROOT, target).split(path.sep).join('/');
  if (path.isAbsolute(relative) || relative.split('/').includes('..')) throw new Error('--file must stay inside the repository');
  if (!CONTENT_ROOTS.some(root => relative === root || relative.startsWith(root + '/'))) {
    throw new Error('--file must be inside private/content/pathologies or private/content/signes');
  }
  if (!relative.endsWith('.json')) throw new Error('--file must be a .json fiche');
  const stats = fs.lstatSync(target);
  if (stats.isSymbolicLink() || !stats.isFile()) throw new Error('--file must be a regular file, not a symlink');
  const text = fs.readFileSync(target, 'utf8');
  const obj = JSON.parse(text);
  return { target, relative, text, obj };
}

function writeAtomic(target, text, mode = 0o600) {
  const temp = path.join(path.dirname(target), '.' + path.basename(target) + '.tmp-' + process.pid);
  fs.writeFileSync(temp, text, { encoding: 'utf8', mode });
  fs.renameSync(temp, target);
}

function review(args) {
  if (args.confirm !== true) {
    console.error('Refusing to write without --confirm. Nothing was modified.');
    process.exitCode = 2;
    return;
  }
  const reviewer = typeof args.reviewer === 'string' ? args.reviewer.trim() : '';
  if (reviewer.length < 3) throw new Error('--reviewer must name the human reviewer');
  const status = args.status;
  if (status !== 'reviewed' && status !== 'published') throw new Error('--status must be reviewed or published');
  const note = typeof args.note === 'string' ? args.note : '';
  const fiche = resolveFiche(args.file);

  const validation = validateFiche(fiche.obj, fiche.relative);
  const security = scanFicheSecurity(fiche.text, fiche.relative);
  if (validation.counts.error > 0 || security.some(finding => finding.severity === 'error')) {
    console.error('Refusing to sign: the fiche still has blocking errors.');
    for (const finding of validation.findings.filter(item => item.severity === 'error')) {
      console.error('  [schema] ' + finding.code + ' ' + (finding.path || '') + ' — ' + finding.message);
    }
    for (const finding of security.filter(item => item.severity === 'error')) {
      console.error('  [security] ' + finding.code + ' ' + finding.file + ':' + finding.line + ' — ' + finding.message);
    }
    process.exitCode = 1;
    return;
  }
  if (validation.counts.warn > 0) {
    console.warn('Warnings kept for the human reviewer: ' + validation.counts.warn + ' schema warning(s).');
  }

  const reviewedAt = new Date().toISOString();
  const next = { ...fiche.obj };
  next.reviewStatus = status;
  next.editorial = {
    ...(next.editorial && typeof next.editorial === 'object' && !Array.isArray(next.editorial) ? next.editorial : {}),
    reviewStatus: status,
    reviewedBy: reviewer,
    reviewedAt,
  };
  delete next.reviewedBy;

  const keys = loadOrCreateKeys();
  const keyId = publicKeyId(keys.publicKeyPem);
  const nextText = JSON.stringify(next, null, 2) + '\n';
  writeAtomic(fiche.target, nextText);
  const hash = sha256(fs.readFileSync(fiche.target));

  const record = {
    schemaVersion: 1,
    file: fiche.relative,
    hash,
    reviewer,
    reviewedAt,
    status,
    note,
    keyId,
  };
  record.signature = signReview(keys.privateKeyPem, record);
  const recordPath = reviewRecordPath(ROOT, fiche.relative);
  fs.mkdirSync(path.dirname(recordPath), { recursive: true, mode: 0o700 });
  writeAtomic(recordPath, JSON.stringify(record, null, 2) + '\n');

  console.log('Review recorded.');
  console.log('file:    ' + fiche.relative);
  console.log('hash:    ' + hash);
  console.log('reviewer:' + reviewer);
  console.log('status:  ' + status);
  console.log('record:  ' + path.relative(ROOT, recordPath).split(path.sep).join('/'));
  console.log('keyId:   ' + keyId);
  console.log('This CLI does not deploy or publish anything outside the repository.');
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help === true) {
    usage();
  } else if (args['init-keys'] === true) {
    initKeys();
  } else {
    review(args);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
