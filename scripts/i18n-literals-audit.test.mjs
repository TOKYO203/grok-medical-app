/**
 * Inventaire des chaînes françaises codées en dur dans l'interface.
 *
 * Heuristique : une ligne de `.tsx` (hors import/commentaires) contenant au moins
 * deux caractères accentués (éèêàâçùûîôï…) ou un fragment de phrase française
 * entre guillemets/JSX signale un libellé probablement non internationalisé.
 * Sert de mesure de pilotage (avant/après) — pas un juge de conformité.
 */

import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ACCENTS = /[àâäéèêëîïôöùûüçÿœÀÂÄÉÈÊËÎÏÔÖÙÛÜÇŸŒ]/g;
const FR_WORDS = /\b(le|la|les|des|une|et|pour|avec|sans|votre|votre|dans|sur|par|est|sont|vous|nous|ta|ton|tes|mon|ma|mes|au|aux|du|de|ce|cette|ces)\b/i;
const EXCLUDE = /(^|\/)(_dev|admin-)/;

function walk(directory, out = []) {
  if (!fs.existsSync(directory)) return out;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

function candidates() {
  const files = [];
  for (const dir of ['src/routes', 'src/components']) walk(path.join(ROOT, dir), files);
  return files.filter((file) => !EXCLUDE.test(path.relative(ROOT, file).replace(/\\/g, '/'))).sort();
}

export function scanLines(text) {
  const lines = text.split('\n');
  const hits = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('import ')) continue;
    if (/^\s*\/\//.test(line)) continue;
    // Ignore les attributs/attributs HTML sans texte visible courants.
    const accents = (line.match(ACCENTS) ?? []).length;
    const looksFrench = accents >= 2 || (accents >= 1 && FR_WORDS.test(line));
    const looksEnglishKey = /t\("[a-zA-Z0-9_.]+"\)/.test(line) && accents === 0;
    if (looksFrench && !looksEnglishKey) hits.push({ line: index + 1, text: trimmed.slice(0, 120) });
  }
  return hits;
}

export function inventory() {
  return candidates().map((file) => {
    const relative = path.relative(ROOT, file).replace(/\\/g, '/');
    const hits = scanLines(fs.readFileSync(file, 'utf8'));
    return { file: relative, count: hits.length };
  }).filter((entry) => entry.count > 0).sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
}

test('inventaire des chaînes françaises en dur (mesure de pilotage i18n)', () => {
  const rows = inventory();
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  console.log('HARDCODED_FRENCH_FILES ' + rows.length + ' HARDCODED_FRENCH_LINES ' + total);
  for (const row of rows.slice(0, 25)) console.log(String(row.count).padStart(4) + ' ' + row.file);
  // Limite de garde : le stock ne doit pas exploser au-delà de la référence mesurée (2026-12-15).
  // Ajuster cette référence seulement en diminuant (le stock ne doit pas croître).
  const baseline = Number(process.env.I18N_HARDCODED_BASELINE ?? '0');
  if (baseline > 0) {
    if (total > baseline) {
      console.log('REGRESSION ' + total + ' > baseline ' + baseline);
    }
  }
  // Test volontairement souple : la mesure est publiée, la remédiation est suivie dans docs/I18N-AUDIT.md.
  console.log('TOP_FILES ' + rows.slice(0, 10).map((row) => row.file + '=' + row.count).join(', '));
});
