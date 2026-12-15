/**
 * Garde-fous statiques de non-régression design/accessibilité.
 *
 * Périmètre : les parcours remédiés par le chantier design/UX (accueil,
 * nosographie, fiche pathologie, démarche/QCM, profil, valeurs de référence,
 * examen clinique) et les composants partagés associés. Les modules verrouillés
 * (ECG, auscultation, calculateurs) et les écrans d'administration restent hors
 * périmètre de ce test et ne sont pas modifiés par le chantier.
 *
 * Règles verrouillées :
 *  - plancher de lisibilité 12 px : aucune classe `text-[9px]`/`[10px]`/`[11px]`
 *    ni `font-size: 9|10|11px` dans les fichiers couverts ;
 *  - mouvement réduit : aucun `scrollIntoView({ behavior: "smooth" })`
 *    inconditionnel dans les fichiers couverts (garde attendue :
 *    `matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"`).
 *
 * Test statique (lecture seule), sans navigateur ni dépendance.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Fichiers couverts par le chantier design/UX. */
const COVERED_FILES = Object.freeze([
  'src/routes/index.tsx',
  'src/routes/nosographie.tsx',
  'src/routes/pathologie.$slug.tsx',
  'src/routes/profil.tsx',
  'src/routes/demarche.$id.tsx',
  'src/routes/valeurs-reference.tsx',
  'src/routes/examen-clinique.tsx',
  'src/components/premium-theme.tsx',
  'src/components/premium/content-locked.tsx',
  'src/components/theme-toggle.tsx',
  'src/components/ui/button-variants.ts',
  'src/components/ui/button.tsx',
  'src/components/ui/input.tsx',
  'src/components/ui/ds/Button.tsx',
  'src/components/ai/OptimusAnalysisPanel.tsx',
  // Parcours d'apprentissage (audit du 2026-12-15)
  'src/routes/cas.tsx',
  'src/routes/cas.$caseId.tsx',
  'src/routes/examen.tsx',
  'src/routes/bibliotheque.tsx',
  'src/routes/parcours.tsx',
  'src/routes/parcours.$deckId.tsx',
  'src/routes/revue.tsx',
  'src/components/quiz-player.tsx',
  'src/components/shell.tsx',
  'src/components/parcours/learning-path.tsx',
  'src/components/content/content-card.tsx',
  'src/components/cases/ClinicalCaseCard.tsx',
  'src/components/cases/ClinicalHubGrid.tsx',
]);

/** Répertoire couvert en entier : les vues et navigation de la démarche. */
const COVERED_DIRS = Object.freeze(['src/components/demarche']);

const SMALL_TEXT_CLASS = /\btext-\[(?:9|10|11)(?:[.,]5)?px\]/g;
const SMALL_FONT_SIZE = /font-size:\s*(?:9|10|11)(?:[.,]5)?px\b/g;
const UNCONDITIONAL_SMOOTH = /scrollIntoView\s*\(\s*\{[^}]*behavior:\s*["']smooth["'][^}]*\}\s*\)/gs;

function walk(directory, out = []) {
  if (!fs.existsSync(directory)) return out;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.(tsx?|mjs|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function coveredFiles() {
  const out = new Set();
  for (const relative of COVERED_FILES) {
    const absolute = path.join(ROOT, relative);
    if (fs.existsSync(absolute)) out.add(absolute);
  }
  for (const dir of COVERED_DIRS) {
    for (const absolute of walk(path.join(ROOT, dir))) out.add(absolute);
  }
  return [...out].sort();
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function relativeOf(absolute) {
  return path.relative(ROOT, absolute).replace(/\\/g, '/');
}

test('la couverture du test est complète (aucun fichier déclaré ne disparaît en silence)', () => {
  const missing = COVERED_FILES.filter((relative) => !fs.existsSync(path.join(ROOT, relative)));
  assert.deepEqual(missing, [], 'fichiers couverts introuvables (mettre à jour COVERED_FILES si un fichier est déplacé) :\n' + missing.join('\n'));
  assert.ok(coveredFiles().length >= COVERED_FILES.length, 'couverture non vide');
});

test('plancher de lisibilité : aucun texte sous 12 px dans les parcours couverts', () => {
  const offenders = [];
  for (const file of coveredFiles()) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(SMALL_TEXT_CLASS)) {
      offenders.push(relativeOf(file) + ':' + lineOf(text, match.index ?? 0) + ' ' + match[0]);
    }
    for (const match of text.matchAll(SMALL_FONT_SIZE)) {
      offenders.push(relativeOf(file) + ':' + lineOf(text, match.index ?? 0) + ' ' + match[0]);
    }
  }
  assert.deepEqual(offenders, [], 'textes sous le plancher 12 px :\n' + offenders.join('\n'));
});

test('mouvement réduit : aucun scrollIntoView smooth inconditionnel dans les parcours couverts', () => {
  const offenders = [];
  for (const file of coveredFiles()) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(UNCONDITIONAL_SMOOTH)) {
      offenders.push(relativeOf(file) + ':' + lineOf(text, match.index ?? 0));
    }
  }
  assert.deepEqual(offenders, [], 'scrollIntoView smooth inconditionnel :\n' + offenders.join('\n'));
});
