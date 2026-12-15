import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildManifest, P0_FILES, writeManifest } from './clinical-review-manifest.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('le manifeste de relecture clinique couvre tout le corpus, sans erreur bloquante', () => {
  const manifest = buildManifest(ROOT);
  const pathologies = fs.readdirSync(path.join(ROOT, 'private/content/pathologies')).filter((n) => n.endsWith('.json')).length;
  const signes = fs.readdirSync(path.join(ROOT, 'private/content/signes')).filter((n) => n.endsWith('.json')).length;

  assert.equal(manifest.totals.pathologies, pathologies);
  assert.equal(manifest.totals.signes, signes);
  assert.equal(manifest.totals.total, pathologies + signes);
  assert.equal(manifest.errors, 0, 'aucune erreur bloquante attendue sur le corpus');
  assert.ok(Number.isInteger(manifest.warnings) && manifest.warnings >= 0, 'les avertissements sont mesurés, pas supposés');

  // Les 6 priorités du programme sont en tête, en P0, avant toute autre fiche.
  const p0 = manifest.entries.filter((entry) => entry.priority === 'P0');
  assert.equal(p0.length, P0_FILES.length);
  assert.deepEqual(new Set(p0.map((entry) => entry.file)), new Set(P0_FILES));
  const order = { P0: 0, P1: 1, P2: 2, P3: 3 };
  for (let index = 1; index < manifest.entries.length; index += 1) {
    assert.ok(order[manifest.entries[index - 1].priority] <= order[manifest.entries[index].priority],
      'les priorités doivent être triées P0 → P3');
  }

  // Aucune publication clinique : tout reste pending, sans relecteur.
  for (const entry of manifest.entries) {
    assert.equal(entry.reviewStatus, 'pending-medical-review', entry.file);
    assert.equal(entry.reviewedBy, '', entry.file);
    assert.equal(entry.validate.reviewedByEditorial, null, entry.file);
    assert.ok(entry.counts.sources >= 1, 'source obligatoire : ' + entry.file);
    assert.equal(typeof entry.counts.safetyBranch, 'boolean');
  }

  // L'empreinte du manifeste est celle du fichier sur disque (celle du gate).
  for (const entry of manifest.entries) {
    const raw = fs.readFileSync(path.join(ROOT, entry.file));
    assert.equal(entry.sha256, crypto.createHash('sha256').update(raw).digest('hex'), entry.file);
  }

  // Cohérence : chaque avertissement par fiche est compté une fois dans le total.
  const sumWarnings = manifest.entries.reduce((sum, entry) => sum + entry.validate.warnings, 0);
  const sumErrors = manifest.entries.reduce((sum, entry) => sum + entry.validate.errors, 0);
  assert.equal(manifest.warnings, sumWarnings);
  assert.equal(manifest.errors, sumErrors);

  // Écriture déterministe du manifeste (artefact suivi : docs/clinical-review-manifest.json).
  writeManifest(manifest, path.join(ROOT, 'docs/clinical-review-manifest.json'));
  const written = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/clinical-review-manifest.json'), 'utf8'));
  assert.equal(written.totals.total, manifest.totals.total);
  assert.equal(JSON.stringify(written), JSON.stringify(manifest));
});
