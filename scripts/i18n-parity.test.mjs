/**
 * Parité des catalogues i18n — garde-fou d'internationalisation.
 *
 * Le français (`fr`) est la langue source : chaque autre catalogue (`en`, `es`,
 * `pt`) doit exposer exactement les mêmes clés, avec une valeur non vide, et
 * aucun catalogue ne doit porter de clé orpheline absente du français.
 *
 * Lit directement les catalogues TypeScript (exécuté par le runner node --test
 * du dépôt, qui gère le strip-types).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { fr } from '../src/i18n/messages/fr.ts';
import { en } from '../src/i18n/messages/en.ts';
import { es } from '../src/i18n/messages/es.ts';
import { pt } from '../src/i18n/messages/pt.ts';

const CATALOGS = { fr, en, es, pt };
const LOCALES = Object.keys(CATALOGS);

function summarize() {
  const base = Object.keys(fr).sort();
  const report = {};
  for (const locale of LOCALES) {
    const keys = Object.keys(CATALOGS[locale]).sort();
    const set = new Set(keys);
    const empty = keys.filter((key) => {
      const value = CATALOGS[locale][key];
      if (typeof value === 'function') return false; // messages paramétrés (p) => ...
      return typeof value !== 'string' || value.trim() === '';
    });
    report[locale] = {
      keys: keys.length,
      missing: base.filter((key) => !set.has(key)),
      extra: keys.filter((key) => !(key in fr)),
      empty,
    };
  }
  return report;
}

test('parité i18n : mêmes clés non vides dans fr, en, es, pt', () => {
  const report = summarize();
  console.log('I18N_KEYS ' + JSON.stringify(Object.fromEntries(Object.entries(report).map(([locale, entry]) => [locale, entry.keys]))));
  const problems = [];
  for (const locale of LOCALES) {
    const entry = report[locale];
    if (entry.missing.length > 0) problems.push(locale + ' — ' + entry.missing.length + ' clé(s) manquante(s) : ' + entry.missing.join(', '));
    if (entry.extra.length > 0) problems.push(locale + ' — ' + entry.extra.length + ' clé(s) en trop : ' + entry.extra.join(', '));
    if (entry.empty.length > 0) problems.push(locale + ' — ' + entry.empty.length + ' valeur(s) vide(s) : ' + entry.empty.join(', '));
  }
  assert.deepEqual(problems, [], 'Catalogues i18n non alignés :\n' + problems.join('\n'));
});

test('les 4 langues sont réellement présentes et distinctes', () => {
  assert.deepEqual(LOCALES.sort(), ['en', 'es', 'fr', 'pt']);
  assert.ok(Object.keys(fr).length > 100, 'catalogue fr non vide');
  // Une valeur anglaise identique au français pour toutes les clés signalerait un catalogue non traduit.
  const identical = Object.keys(fr).filter((key) => en[key] === fr[key]);
  assert.ok(identical.length < Object.keys(fr).length / 2, 'trop de valeurs anglaises identiques au français : ' + identical.length);
});
