import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from './audit.mjs';
import { assertInside } from './paths.mjs';

export const REVIEW_DIR = '.dsh-medical-reviews';
export const REVIEW_PUBLIC_KEY = 'docs/medical-review-public-key.pem';
export const REVIEW_STATUSES = new Set(['reviewed', 'published']);

function recordPathFor(root, ficheRelative, reviewDir = REVIEW_DIR) {
  if (typeof reviewDir !== 'string' || reviewDir.trim() === '' || path.isAbsolute(reviewDir) || reviewDir.split(/[\\/]+/).includes('..')) {
    throw new Error('review.dir must be a relative path inside the workspace');
  }
  const base = path.basename(String(ficheRelative), '.json');
  if (!/^[a-zA-Z0-9._-]+$/.test(base)) throw new Error('fiche name is not review-safe');
  const dir = path.resolve(root, reviewDir);
  assertInside(root, dir, 'review directory');
  return path.join(dir, base + '.json');
}

/** Public path helper used by the human CLI and tests. */
export function reviewRecordPath(root, ficheRelative, reviewDir = REVIEW_DIR) {
  return recordPathFor(root, ficheRelative, reviewDir);
}

/** Deterministic payload covered by the Ed25519 signature. */
export function canonicalReview(record) {
  return JSON.stringify({
    schemaVersion: 1,
    file: String(record.file),
    hash: String(record.hash),
    reviewer: String(record.reviewer),
    reviewedAt: String(record.reviewedAt),
    status: String(record.status),
    note: typeof record.note === 'string' ? record.note : '',
    keyId: String(record.keyId),
  });
}

/** Short fingerprint of the PEM public key, shared by the CLI and the gate. */
export function publicKeyId(publicKeyPem) {
  return crypto.createHash('sha256').update(publicKeyPem).digest('hex').slice(0, 16);
}

/** Sign a review record with the human-held Ed25519 private key. */
export function signReview(privateKeyPem, record) {
  return crypto.sign(null, Buffer.from(canonicalReview(record)), privateKeyPem).toString('base64');
}

/** Verify a review record against the repository public key. */
export function verifyReview(publicKeyPem, record) {
  if (typeof record.signature !== 'string' || record.signature === '') return false;
  if (record.keyId !== publicKeyId(publicKeyPem)) return false;
  try {
    return crypto.verify(
      null,
      Buffer.from(canonicalReview(record)),
      publicKeyPem,
      Buffer.from(record.signature, 'base64'),
    );
  } catch {
    return false;
  }
}

/**
 * Read and verify the independent review record for one fiche.
 * Missing or invalid records are returned as a BLOCK reason, never thrown.
 */
export function readReviewRecord(root, ficheRelative, ficheHash, options = {}) {
  const reviewDir = typeof options.dir === 'string' ? options.dir : REVIEW_DIR;
  const publicKeyRelative = typeof options.publicKey === 'string' ? options.publicKey : REVIEW_PUBLIC_KEY;
  let recordPath;
  try {
    recordPath = recordPathFor(root, ficheRelative, reviewDir);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'invalid review path', code: 'REVIEW_PATH_INVALID' };
  }
  if (!fs.existsSync(recordPath)) {
    return { ok: false, reason: 'No independent review record exists for this fiche', code: 'REVIEW_RECORD_MISSING', recordPath };
  }
  let stats;
  try {
    stats = fs.lstatSync(recordPath);
  } catch {
    return { ok: false, reason: 'Review record cannot be stat-ed', code: 'REVIEW_RECORD_UNREADABLE', recordPath };
  }
  if (stats.isSymbolicLink() || !stats.isFile() || stats.size > 64 * 1024) {
    return { ok: false, reason: 'Review record is not a small regular file', code: 'REVIEW_RECORD_INVALID', recordPath };
  }
  const recordRaw = fs.readFileSync(recordPath);
  let record;
  try {
    record = JSON.parse(recordRaw.toString('utf8'));
  } catch {
    return { ok: false, reason: 'Review record is not valid JSON', code: 'REVIEW_RECORD_INVALID', recordPath };
  }

  const publicKeyPath = path.resolve(root, publicKeyRelative);
  try {
    assertInside(root, publicKeyPath, 'review public key');
  } catch {
    return { ok: false, reason: 'Review public key path escapes the workspace', code: 'REVIEW_KEY_INVALID', recordPath };
  }
  if (!fs.existsSync(publicKeyPath)) {
    return { ok: false, reason: 'Review public key is missing', code: 'REVIEW_KEY_MISSING', recordPath };
  }
  const publicKeyStats = fs.lstatSync(publicKeyPath);
  if (publicKeyStats.isSymbolicLink() || !publicKeyStats.isFile()) {
    return { ok: false, reason: 'Review public key is not a regular file', code: 'REVIEW_KEY_INVALID', recordPath };
  }
  const publicKeyPem = fs.readFileSync(publicKeyPath, 'utf8');

  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return { ok: false, reason: 'Review record must be an object', code: 'REVIEW_RECORD_INVALID', recordPath };
  }
  if (record.schemaVersion !== 1) {
    return { ok: false, reason: 'Review schemaVersion must be 1', code: 'REVIEW_RECORD_INVALID', recordPath };
  }
  if (record.file !== ficheRelative) {
    return { ok: false, reason: 'Review record names another fiche', code: 'REVIEW_FILE_MISMATCH', recordPath };
  }
  if (record.hash !== ficheHash) {
    return { ok: false, reason: 'Review record hash does not match the current fiche', code: 'REVIEW_HASH_MISMATCH', recordPath };
  }
  if (typeof record.reviewer !== 'string' || record.reviewer.trim().length < 3) {
    return { ok: false, reason: 'Review record has no human reviewer', code: 'REVIEW_REVIEWER_MISSING', recordPath };
  }
  if (typeof record.reviewedAt !== 'string' || Number.isNaN(Date.parse(record.reviewedAt))) {
    return { ok: false, reason: 'Review record has no valid reviewedAt', code: 'REVIEW_DATE_INVALID', recordPath };
  }
  if (!REVIEW_STATUSES.has(record.status)) {
    return { ok: false, reason: 'Review record status must be reviewed or published', code: 'REVIEW_STATUS_INVALID', recordPath };
  }
  if (!verifyReview(publicKeyPem, record)) {
    return { ok: false, reason: 'Review signature is invalid or the key fingerprint does not match', code: 'REVIEW_SIGNATURE_INVALID', recordPath };
  }
  return {
    ok: true,
    record,
    recordPath,
    recordHash: sha256(recordRaw),
    publicKeyPath,
    publicKeyId: publicKeyId(publicKeyPem),
  };
}
