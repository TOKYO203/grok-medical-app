import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  canonicalReview,
  publicKeyId,
  readReviewRecord,
  signReview,
  verifyReview,
} from '../lib/reviews.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

function keyPair() {
  const pair = crypto.generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }),
  };
}

function record(publicKey, overrides = {}) {
  const base = {
    schemaVersion: 1,
    file: 'private/content/pathologies/x.json',
    hash: 'a'.repeat(64),
    reviewer: 'Dr Test',
    reviewedAt: '2026-11-28T12:00:00.000Z',
    status: 'published',
    note: 'test',
    keyId: publicKeyId(publicKey),
    ...overrides,
  };
  return base;
}

test('Ed25519 review records sign and verify deterministically', () => {
  const keys = keyPair();
  const base = record(keys.publicKey);
  const signature = signReview(keys.privateKey, base);
  assert.equal(verifyReview(keys.publicKey, { ...base, signature }), true);
  assert.equal(verifyReview(keys.publicKey, { ...base, signature, note: 'tampered' }), false);
  assert.equal(verifyReview(keys.publicKey, { ...base, signature, keyId: 'wrong' }), false);
  assert.equal(canonicalReview(base), canonicalReview({ ...base, signature: 'ignored' }));
});

test('readReviewRecord accepts a matching signed record and rejects tampering', () => {
  const root = makeRepo();
  try {
    const keys = keyPair();
    fs.writeFileSync(path.join(root, 'docs/medical-review-public-key.pem'), keys.publicKey, 'utf8');
    const base = record(keys.publicKey);
    base.signature = signReview(keys.privateKey, base);
    fs.mkdirSync(path.join(root, '.dsh-medical-reviews'), { recursive: true });
    fs.writeFileSync(path.join(root, '.dsh-medical-reviews/x.json'), JSON.stringify(base), 'utf8');

    const good = readReviewRecord(root, base.file, base.hash);
    assert.equal(good.ok, true);
    assert.equal(good.record.reviewer, 'Dr Test');

    const wrongHash = readReviewRecord(root, base.file, 'b'.repeat(64));
    assert.equal(wrongHash.ok, false);
    assert.equal(wrongHash.code, 'REVIEW_HASH_MISMATCH');

    const tampered = { ...base, note: 'tampered' };
    fs.writeFileSync(path.join(root, '.dsh-medical-reviews/x.json'), JSON.stringify(tampered), 'utf8');
    const badSignature = readReviewRecord(root, base.file, base.hash);
    assert.equal(badSignature.ok, false);
    assert.equal(badSignature.code, 'REVIEW_SIGNATURE_INVALID');

    fs.rmSync(path.join(root, '.dsh-medical-reviews/x.json'));
    const missing = readReviewRecord(root, base.file, base.hash);
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'REVIEW_RECORD_MISSING');
  } finally {
    cleanRepo(root);
  }
});
