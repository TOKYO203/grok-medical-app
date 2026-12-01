import assert from 'node:assert/strict';
import test from 'node:test';
import { validateFiche } from '../lib/validate.mjs';
import { validFiche } from './helpers.mjs';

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
