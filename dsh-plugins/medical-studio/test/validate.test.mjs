import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { validateFiche } from '../lib/validate.mjs';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo, validFiche, validSigne } from './helpers.mjs';

const exec = { agent: { id: 'agent' }, signal: new AbortController().signal };

test('a complete pending fiche passes the schema gate', () => {
  const result = validateFiche(validFiche(), 'private/content/pathologies/test.json');
  assert.equal(result.verdict, 'PASS', JSON.stringify(result.findings, null, 2));
  assert.equal(result.status, 'pending-medical-review');
  assert.equal(result.isPublished, false);
});

test('missing sources block publication', () => {
  const result = validateFiche(validFiche({ sources: [] }), 'private/content/pathologies/test.json');
  assert.equal(result.verdict, 'BLOCK');
  assert.ok(result.findings.some(finding => finding.code === 'SOURCES'));
});

test('published content requires a human reviewer', () => {
  const result = validateFiche(validFiche({ reviewStatus: 'published' }), 'private/content/pathologies/test.json');
  assert.equal(result.verdict, 'BLOCK');
  assert.ok(result.findings.some(finding => finding.code === 'REVIEWED_BY'));
});

test('published content with a reviewer passes', () => {
  const result = validateFiche(validFiche({
    reviewStatus: 'published',
    editorial: { reviewStatus: 'published', reviewedBy: 'Dr Test' },
  }), 'private/content/pathologies/test.json');
  assert.equal(result.verdict, 'PASS', JSON.stringify(result.findings, null, 2));
  assert.equal(result.isPublished, true);
});

test('a valid signe passes its own quiz schema', () => {
  const result = validateFiche(validSigne(), 'private/content/signes/acromegalie.json');
  assert.equal(result.verdict, 'PASS', JSON.stringify(result.findings, null, 2));
  assert.equal(result.schema, 'signe');
  assert.equal(result.status, 'pending-medical-review');
  assert.equal(result.isPublished, false);
});

test('a signe without optional editorial metadata still passes', () => {
  const result = validateFiche(validSigne({
    schemaVersion: undefined,
    reviewStatus: undefined,
    updatedAt: undefined,
    disclaimer: undefined,
  }), 'private/content/signes/acromegalie.json');
  assert.equal(result.verdict, 'PASS', JSON.stringify(result.findings, null, 2));
  assert.equal(result.schema, 'signe');
  assert.equal(result.status, '');
});

test('a signe with correctIndex outside options is blocked', () => {
  const result = validateFiche(validSigne({ correctIndex: 3 }), 'private/content/signes/test.json');
  assert.equal(result.verdict, 'BLOCK');
  assert.equal(result.schema, 'signe');
  assert.ok(result.findings.some(finding => finding.code === 'SIGNE_CORRECT_INDEX'));
});

test('an unknown signe category is blocked', () => {
  const result = validateFiche(validSigne({ category: 'inconnu' }), 'private/content/signes/test.json');
  assert.equal(result.verdict, 'BLOCK');
  assert.ok(result.findings.some(finding => finding.code === 'SIGNE_CATEGORY'));
});

test('a fiche path outside the allowed roots is rejected', () => {
  const result = validateFiche(validSigne(), 'private/content/cases/test.json');
  assert.equal(result.verdict, 'BLOCK');
  assert.ok(result.findings.some(finding => finding.code === 'FICHE_TYPE_UNKNOWN'));
});

test('medical_content_validate selects the signe schema from the path', async () => {
  const root = makeRepo();
  try {
    fs.writeFileSync(
      path.join(root, 'private/content/signes/acromegalie.json'),
      JSON.stringify(validSigne(), null, 2) + '\n',
      'utf8',
    );
    const tools = buildTools(root);
    const result = await tools.medical_content_validate.execute({
      path: 'private/content/signes/acromegalie.json',
    }, exec);
    assert.equal(result.validation.schema, 'signe');
    assert.equal(result.validation.verdict, 'PASS', JSON.stringify(result.validation.findings, null, 2));
    assert.equal(result.verdict, 'PASS', JSON.stringify(result.security, null, 2));
  } finally {
    cleanRepo(root);
  }
});

test('duplicate section ids and non-NFC strings are rejected', () => {
  const duplicate = validFiche({
    sections: [
      { id: 'same', title: 'A', blocks: [] },
      { id: 'same', title: 'B', blocks: [] },
    ],
  });
  const duplicateResult = validateFiche(duplicate, 'private/content/pathologies/test.json');
  assert.ok(duplicateResult.findings.some(finding => finding.code === 'SECTION_ID_DUPLICATE'));

  const nonNfc = validFiche({ title: 'Teste\u0301' });
  const nfcResult = validateFiche(nonNfc, 'private/content/pathologies/test.json');
  assert.equal(nfcResult.verdict, 'BLOCK');
  assert.ok(nfcResult.findings.some(finding => finding.code === 'UNICODE_NFC'));
});
