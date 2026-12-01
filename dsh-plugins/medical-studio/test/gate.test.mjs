import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { sha256 } from '../lib/audit.mjs';
import { publicKeyId, reviewRecordPath, signReview } from '../lib/reviews.mjs';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo, validFiche, validSigne } from './helpers.mjs';

function keys() {
  const pair = crypto.generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }),
  };
}

function prepare(root, pair) {
  const fiche = validFiche({
    reviewStatus: 'published',
    editorial: { reviewStatus: 'published', reviewedBy: 'Dr Test' },
  });
  const relative = 'private/content/pathologies/x.json';
  const file = path.join(root, relative);
  fs.writeFileSync(file, JSON.stringify(fiche, null, 2) + '\n', 'utf8');
  const hash = sha256(fs.readFileSync(file));
  fs.writeFileSync(path.join(root, 'docs/medical-review-public-key.pem'), pair.publicKey, 'utf8');
  const record = {
    schemaVersion: 1,
    file: relative,
    hash,
    reviewer: 'Dr Test',
    reviewedAt: '2026-11-28T12:00:00.000Z',
    status: 'published',
    note: '',
    keyId: publicKeyId(pair.publicKey),
  };
  record.signature = signReview(pair.privateKey, record);
  const recordPath = reviewRecordPath(root, relative);
  fs.mkdirSync(path.dirname(recordPath), { recursive: true });
  fs.writeFileSync(recordPath, JSON.stringify(record), 'utf8');
  return { relative, hash, record, recordPath };
}

test('gate BLOCKs without an independent review record', async () => {
  const root = makeRepo();
  try {
    const pair = keys();
    const fixture = prepare(root, pair);
    fs.rmSync(fixture.recordPath);
    const tools = buildTools(root);
    const result = await tools.medical_publish_gate.execute({ path: fixture.relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(result.verdict, 'BLOCK');
    assert.equal(result.review.code, 'REVIEW_RECORD_MISSING');
    assert.equal(result.checks.find(check => check.name === 'independent-review').ok, false);
  } finally {
    cleanRepo(root);
  }
});

test('gate PASSes with a matching signed review record', async () => {
  const root = makeRepo();
  try {
    const pair = keys();
    const fixture = prepare(root, pair);
    const tools = buildTools(root);
    const result = await tools.medical_publish_gate.execute({ path: fixture.relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(result.verdict, 'PASS', JSON.stringify(result.checks));
    assert.equal(result.review.ok, true);
    assert.equal(result.review.reviewer, 'Dr Test');
  } finally {
    cleanRepo(root);
  }
});

test('gate validates signes with their own schema and blocks pending review', async () => {
  const root = makeRepo();
  try {
    const relative = 'private/content/signes/acromegalie.json';
    fs.writeFileSync(path.join(root, relative), JSON.stringify(validSigne(), null, 2) + '\n', 'utf8');
    const tools = buildTools(root);
    const result = await tools.medical_publish_gate.execute({ path: relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(result.verdict, 'BLOCK');
    assert.equal(result.validation.schema, 'signe');
    assert.equal(result.checks.find(check => check.name === 'schema-and-sources').ok, true);
    assert.equal(result.checks.find(check => check.name === 'human-review').ok, false);
  } finally {
    cleanRepo(root);
  }
});

test('gate BLOCKs on a stale hash, reviewer mismatch, or broken signature', async () => {
  const root = makeRepo();
  try {
    const pair = keys();
    const fixture = prepare(root, pair);
    const tools = buildTools(root);

    const stale = { ...fixture.record, hash: 'b'.repeat(64) };
    stale.signature = signReview(pair.privateKey, stale);
    fs.writeFileSync(fixture.recordPath, JSON.stringify(stale), 'utf8');
    const staleResult = await tools.medical_publish_gate.execute({ path: fixture.relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(staleResult.verdict, 'BLOCK');
    assert.equal(staleResult.review.code, 'REVIEW_HASH_MISMATCH');

    const other = { ...fixture.record, reviewer: 'Dr Other' };
    other.signature = signReview(pair.privateKey, other);
    fs.writeFileSync(fixture.recordPath, JSON.stringify(other), 'utf8');
    const reviewerResult = await tools.medical_publish_gate.execute({ path: fixture.relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(reviewerResult.verdict, 'BLOCK');
    assert.equal(reviewerResult.checks.find(check => check.name === 'human-review').ok, false);

    const broken = { ...fixture.record, signature: 'AAAA' };
    fs.writeFileSync(fixture.recordPath, JSON.stringify(broken), 'utf8');
    const signatureResult = await tools.medical_publish_gate.execute({ path: fixture.relative }, { agent: { id: 'agent' }, signal: new AbortController().signal });
    assert.equal(signatureResult.verdict, 'BLOCK');
    assert.equal(signatureResult.review.code, 'REVIEW_SIGNATURE_INVALID');
  } finally {
    cleanRepo(root);
  }
});
