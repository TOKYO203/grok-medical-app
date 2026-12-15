import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo, validFiche, validSigne } from './helpers.mjs';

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

test('medical_apply_fiche writes a signe without editorial and forces pending review', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    const injection = validSigne({
      schemaVersion: undefined,
      reviewStatus: 'published',
      reviewedBy: 'Dr Forged',
      reviewedAt: '2026-01-01',
      editorial: {
        reviewStatus: 'published',
        reviewedBy: 'Dr Forged',
        reviewedAt: '2026-01-01',
      },
      status: 'published',
      published: true,
    });
    const result = await tools.medical_apply_fiche.execute({
      path: 'private/content/signes/apply.json',
      fiche: injection,
    }, exec);
    assert.equal(result.reviewStatus, 'pending-medical-review');
    const written = JSON.parse(fs.readFileSync(path.join(root, 'private/content/signes/apply.json'), 'utf8'));
    assert.equal(written.reviewStatus, 'pending-medical-review');
    assert.equal('editorial' in written, false);
    assert.equal('reviewedBy' in written, false);
    assert.equal('reviewedAt' in written, false);
    assert.equal('status' in written, false);
    assert.equal('published' in written, false);
    assert.equal('schemaVersion' in written, false);
    assert.equal(written.id, 'test-signe');
    assert.equal(written.category, 'syndrome');
    assert.deepEqual(written.signs, injection.signs);
    assert.equal(written.correctIndex, injection.correctIndex);
  } finally {
    cleanRepo(root);
  }
});

test('medical_apply_fiche rejects a path outside the two content roots', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: 'private/content/cases/x.json',
        fiche: validSigne(),
      }, exec),
      /private\/content\/pathologies or private\/content\/signes/,
    );
    assert.equal(fs.existsSync(path.join(root, 'private/content/cases/x.json')), false);
  } finally {
    cleanRepo(root);
  }
});

test('medical_apply_fiche rejects a pathology object written to the signe schema', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: 'private/content/signes/pathology.json',
        fiche: validFiche(),
      }, exec),
      /rejected/,
    );
    assert.equal(fs.existsSync(path.join(root, 'private/content/signes/pathology.json')), false);
  } finally {
    cleanRepo(root);
  }
});

test('medical_apply_fiche rejects an unknown signe category', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: 'private/content/signes/category.json',
        fiche: validSigne({ category: 'inconnu' }),
      }, exec),
      /rejected/,
    );
    assert.equal(fs.existsSync(path.join(root, 'private/content/signes/category.json')), false);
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

test('medical_apply_fiche patch merges declared fields and preserves a long untouched one', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    const relative = 'private/content/pathologies/patch.json';
    const longObjective = 'Objectif long. '.repeat(400);
    const initial = await tools.medical_apply_fiche.execute({
      path: relative,
      fiche: validFiche({ objective: longObjective }),
    }, exec);
    assert.equal(initial.reviewStatus, 'pending-medical-review');

    // Patch: only redFlags are declared. The long objective never crosses the
    // read tool: the plugin merges from the file on disk.
    const patched = await tools.medical_apply_fiche.execute({
      path: relative,
      patch: true,
      fiche: { redFlags: [{ sign: 'Nouveau signe', action: 'Référer' }] },
    }, exec);
    assert.equal(patched.reviewStatus, 'pending-medical-review');
    const written = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
    assert.equal(written.objective, longObjective);
    assert.deepEqual(written.redFlags, [{ sign: 'Nouveau signe', action: 'Référer' }]);
    assert.equal(written.reviewStatus, 'pending-medical-review');
    assert.equal(written.editorial.reviewedBy, null);
  } finally {
    cleanRepo(root);
  }
});

test('medical_apply_fiche patch refuses a missing file', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: 'private/content/pathologies/absent.json',
        patch: true,
        fiche: { redFlags: [] },
      }, exec),
      /patch requires an existing fiche/,
    );
    assert.equal(fs.existsSync(path.join(root, 'private/content/pathologies/absent.json')), false);
  } finally {
    cleanRepo(root);
  }
});
