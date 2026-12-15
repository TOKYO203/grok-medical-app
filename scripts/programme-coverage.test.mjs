import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCoverage, PRIORITY_ITEM_IDS, writeCoverage } from './programme-coverage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('la couverture du programme 2025 est cohérente et reproductible', () => {
  const coverage = buildCoverage(ROOT);

  // 1. Totaux : somme des catégories = nombre d'items, et somme des sections = total.
  const categorySum = coverage.totals.both + coverage.totals['fiche-only'] + coverage.totals['topic-only'] + coverage.totals.none;
  assert.equal(categorySum, coverage.totals.items, 'somme des catégories = total des items');
  const sectionSum = coverage.sections.reduce((sum, section) => sum + section.counts.total, 0);
  assert.equal(sectionSum, coverage.totals.items, 'somme des sections = total des items');
  const specialtySum = coverage.specialties.reduce((sum, row) => sum + row.total, 0);
  assert.equal(specialtySum, coverage.totals.items, 'somme des spécialités = total des items');

  // 2. Items : clés uniques, cohérence interne de chaque entrée.
  const keys = new Set();
  for (const entry of coverage.items) {
    assert.equal(keys.has(entry.key), false, 'clé d\'item dupliquée : ' + entry.key);
    keys.add(entry.key);
    if (entry.coverage === 'none') {
      assert.equal(entry.fiches.length, 0, entry.key + ' sans fiche');
      assert.equal(entry.topics.length, 0, entry.key + ' sans thème');
    }
  }

  // 3. Les 6 priorités du programme sont retrouvées et listées.
  assert.equal(PRIORITY_ITEM_IDS.length, 6);
  assert.equal(coverage.priorities.items.length, 6, '6 items prioritaires attendus');
  assert.deepEqual(coverage.priorities.missing, [], 'aucune priorité manquante dans le référentiel');
  assert.deepEqual(new Set(coverage.priorities.items.map((entry) => entry.id)), new Set(PRIORITY_ITEM_IDS));

  // 4. La liste "aucun contenu" correspond exactement aux items de catégorie none.
  assert.equal(coverage.missing.length, coverage.totals.none);
  assert.deepEqual(new Set(coverage.missing.map((entry) => entry.key)), new Set(coverage.items.filter((entry) => entry.coverage === 'none').map((entry) => entry.key)));

  // 5. Pourcentages bornés.
  for (const value of Object.values(coverage.percentages)) {
    assert.ok(value >= 0 && value <= 100, 'pourcentage hors bornes : ' + value);
  }

  // 6. Écriture déterministe des artefacts (JSON + Markdown) et idempotence.
  writeCoverage(coverage);
  const jsonPath = path.join(ROOT, 'docs/programme-coverage.json');
  const mdPath = path.join(ROOT, 'docs/PROGRAMME-COVERAGE.md');
  const jsonText = fs.readFileSync(jsonPath, 'utf8');
  const mdText = fs.readFileSync(mdPath, 'utf8');
  assert.deepEqual(JSON.parse(jsonText), coverage);
  assert.ok(mdText.includes('Items du programme | **' + coverage.totals.items + '**'), 'le Markdown reflète le total mesuré');
  writeCoverage(coverage);
  assert.equal(fs.readFileSync(jsonPath, 'utf8'), jsonText, 'JSON idempotent');
  assert.equal(fs.readFileSync(mdPath, 'utf8'), mdText, 'Markdown idempotent');
});
