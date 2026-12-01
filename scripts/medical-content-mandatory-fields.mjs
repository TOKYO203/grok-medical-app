#!/usr/bin/env node
/**
 * Migration de schéma — champs éditoriaux obligatoires des fiches pathologie.
 *
 * Ajoute `disclaimer` et `dosagePolicy` aux fiches qui les ont perdus, avec le
 * texte canonique déjà utilisé par les fiches conformes. La migration est
 * strictement structurelle : elle ne touche ni au contenu clinique, ni à
 * `reviewStatus`, ni à `updatedAt`.
 *
 * Garde-fou : une fiche qui contient une posologie chiffrée (`POSOLOGY_NUMBER`)
 * est **ignorée**. Ajouter « Molécules citées sans posologies » à une fiche qui
 * contient une dose rendrait le champ faux ; ces fiches relèvent d'une décision
 * médicale humaine.
 *
 * Usage (dry-run par défaut) :
 *   node scripts/medical-content-mandatory-fields.mjs
 *   node scripts/medical-content-mandatory-fields.mjs --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { scanFicheSecurity } from '../dsh-plugins/medical-studio/lib/security.mjs';

const DISCLAIMER = 'Support pédagogique. Ne remplace ni un avis médical ni les protocoles locaux.';
const DOSAGE_POLICY = 'Molécules citées sans posologies : se référer aux protocoles locaux et au contexte du patient.';

const apply = process.argv.includes('--apply');
const root = process.cwd();
const dir = path.join(root, 'private', 'content', 'pathologies');

function relativeOf(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function isBlank(value) {
  return typeof value !== 'string' || value.trim() === '';
}

const report = {
  scanned: 0,
  complete: 0,
  skippedPosology: [],
  skippedInvalid: [],
  skippedNoAnchor: [],
  changed: [],
};

if (!fs.existsSync(dir)) {
  console.error('Dossier introuvable : ' + dir);
  process.exit(1);
}

for (const name of fs.readdirSync(dir)) {
  if (!name.toLowerCase().endsWith('.json')) continue;
  const file = path.join(dir, name);
  const relative = relativeOf(file);
  const text = fs.readFileSync(file, 'utf8');
  report.scanned++;

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    report.skippedInvalid.push(relative);
    continue;
  }

  const missing = [];
  if (isBlank(json.disclaimer)) missing.push('disclaimer');
  if (isBlank(json.dosagePolicy)) missing.push('dosagePolicy');
  if (missing.length === 0) {
    report.complete++;
    continue;
  }

  const secretFindings = scanFicheSecurity(text, relative);
  if (secretFindings.some(finding => finding.severity === 'error' && finding.code === 'POSOLOGY_NUMBER')) {
    report.skippedPosology.push(relative);
    continue;
  }

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const anchor = lines.findIndex(line => /^\s*"reviewStatus"\s*:/.test(line));
  if (anchor < 0) {
    report.skippedNoAnchor.push(relative);
    continue;
  }
  const indent = (lines[anchor].match(/^\s*/) || [''])[0];

  const additions = missing.map(key => {
    const value = key === 'disclaimer' ? DISCLAIMER : DOSAGE_POLICY;
    return indent + '"' + key + '": "' + value + '",';
  });
  lines.splice(anchor, 0, ...additions);
  const next = lines.join(eol);

  try {
    JSON.parse(next);
  } catch {
    report.skippedInvalid.push(relative);
    continue;
  }

  if (apply) fs.writeFileSync(file, next, 'utf8');
  report.changed.push({ file: relative, added: missing });
}

console.log(JSON.stringify({
  mode: apply ? 'apply' : 'dry-run',
  scanned: report.scanned,
  alreadyComplete: report.complete,
  toFix: report.changed.length,
  skippedPosology: report.skippedPosology.length,
  skippedInvalid: report.skippedInvalid.length,
  skippedNoAnchor: report.skippedNoAnchor.length,
  sample: report.changed.slice(0, 5),
  posologySample: report.skippedPosology.slice(0, 5),
  note: apply
    ? 'Fiches écrites. reviewStatus et updatedAt inchangés.'
    : 'Aucun fichier modifié. Relancer avec --apply pour écrire.',
}, null, 2));
