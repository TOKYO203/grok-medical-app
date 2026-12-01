import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo, validFiche } from './helpers.mjs';

const exec = { agent: { id: 'agent' }, signal: new AbortController().signal };

test('medical_apply_fiche forces review fields to pending/null', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    const injection = validFiche({
      reviewStatus: 'published',
      reviewedBy: 'Dr Forged',
      reviewedAt: '2026-01-01',
      editorial: {
        reviewStatus: 'published',
        reviewedBy: 'Dr Forged',
        reviewedAt: '2026-01-01',
      },
    });
    const result = await tools.medical_apply_fiche.execute({
      path: 'private/content/pathologies/apply.json',
      fiche: injection,
    }, exec);
    assert.equal(result.reviewStatus, 'pending-medical-review');
    const written = JSON.parse(fs.readFileSync(path.join(root, 'private/content/pathologies/apply.json'), 'utf8'));
    assert.equal(written.reviewStatus, 'pending-medical-review');
    assert.equal(written.editorial.reviewStatus, 'pending-medical-review');
    assert.equal(written.editorial.reviewedBy, null);
    assert.equal('reviewedBy' in written, false);
    assert.equal('reviewedAt' in written, false);
    assert.equal('reviewedAt' in written.editorial, false);
  } finally {
    cleanRepo(root);
  }
});

test('medical_apply_fiche rejects a fiche with blocking schema errors and writes nothing', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: 'private/content/pathologies/blocked.json',
        fiche: validFiche({ sources: [] }),
      }, exec),
      /rejected/,
    );
    assert.equal(fs.existsSync(path.join(root, 'private/content/pathologies/blocked.json')), false);
  } finally {
    cleanRepo(root);
  }
});
