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

test('medical_apply_fiche patch __replacements edits a bounded substring without retyping a long field', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    const relative = 'private/content/pathologies/replace.json';
    const longObjective = 'Objectif long. '.repeat(400) + 'INSULINE RAPIDE IV (dose standard) + glucose. ' + 'Suite. '.repeat(200);
    await tools.medical_apply_fiche.execute({
      path: relative,
      fiche: validFiche({ objective: longObjective }),
    }, exec);

    await tools.medical_apply_fiche.execute({
      path: relative,
      patch: true,
      fiche: {
        __replacements: [{
          path: 'objective',
          find: 'INSULINE RAPIDE IV (dose standard)',
          replace: 'INSULINE RAPIDE IV (dose selon les protocoles, se référer au RCP)',
        }],
      },
    }, exec);
    const written = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
    assert.ok(written.objective.startsWith('Objectif long. '));
    assert.ok(written.objective.includes('INSULINE RAPIDE IV (dose selon les protocoles, se référer au RCP) + glucose.'));
    assert.equal(written.objective.includes('dose standard'), false);
    assert.equal('__replacements' in written, false);
    assert.equal(written.reviewStatus, 'pending-medical-review');

    // A stray __replacements key left on disk by an older runtime is cleaned up.
    const dirty = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
    dirty.__replacements = null;
    fs.writeFileSync(path.join(root, relative), JSON.stringify(dirty, null, 2) + '\n');
    await tools.medical_apply_fiche.execute({
      path: relative,
      patch: true,
      fiche: { __replacements: [] },
    }, exec);
    const cleaned = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
    assert.equal('__replacements' in cleaned, false);
    assert.ok(cleaned.objective.includes('dose selon les protocoles, se référer au RCP'));

    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: relative,
        patch: true,
        fiche: { __replacements: [{ path: 'objective', find: 'absent', replace: 'x' }] },
      }, exec),
      /must match exactly once/,
    );
    await assert.rejects(
      tools.medical_apply_fiche.execute({
        path: relative,
        patch: false,
        fiche: { ...validFiche(), __replacements: [] },
      }, exec),
      /only allowed with patch: true/,
    );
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
