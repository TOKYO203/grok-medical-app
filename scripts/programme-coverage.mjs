#!/usr/bin/env node
/**
 * Couverture pédagogique du programme national 2025 — générateur reproductible.
 *
 * Joint :
 *  - le référentiel officiel `src/content/data/programmes/madagascar-2025.json`
 *    (items par section : `id`, `title`, `specialty`) ;
 *  - le manifeste des fiches de nosographie `src/content/data/pathologies/_index.json`
 *    (`programmeId` = id de l'item) ;
 *  - les thèmes de diagnostic / cas `src/content/data/diagnostic-topics.json`
 *    (`programmeItemId` = id de l'item).
 *
 * Pour chaque item il calcule : fiche disponible (`status: "available"`), thème de
 * diagnostic disponible, les deux ou aucun. Écrit :
 *  - `docs/programme-coverage.json` (données déterministes) ;
 *  - `docs/PROGRAMME-COVERAGE.md` (tableaux par section/spécialité + items sans
 *    aucun contenu, les 6 priorités du programme en tête).
 *
 * Aucun contenu médical n'est créé ni modifié : ce script ne fait que lire et
 * compter. Déterministe : aucun horodatage.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PROGRAMME_PATH = path.join(ROOT, 'src/content/data/programmes/madagascar-2025.json');
const FICHES_INDEX_PATH = path.join(ROOT, 'src/content/data/pathologies/_index.json');
const TOPICS_PATH = path.join(ROOT, 'src/content/data/diagnostic-topics.json');
const JSON_OUT = path.join(ROOT, 'docs/programme-coverage.json');
const MD_OUT = path.join(ROOT, 'docs/PROGRAMME-COVERAGE.md');

/** 6 priorités du programme (AGENTS.md) : ids d'items du référentiel 2025. */
export const PRIORITY_ITEM_IDS = Object.freeze([
  'eclampsie',
  'hemorragies-delivrance',
  'etat-de-choc',
  'polytraumatisme',
  'tuberculose',
  'vih',
]);

const PRIORITY_LABELS = Object.freeze({
  eclampsie: 'Éclampsie / pré-éclampsie',
  'hemorragies-delivrance': 'Hémorragies de la délivrance',
  'etat-de-choc': 'État de choc',
  polytraumatisme: 'Polytraumatisme',
  tuberculose: 'Tuberculose',
  vih: 'VIH',
});

function byId(values, key) {
  const map = new Map();
  for (const value of values) {
    const id = value && value[key];
    if (typeof id !== 'string' || id === '') continue;
    const list = map.get(id) ?? [];
    list.push(value);
    map.set(id, list);
  }
  return map;
}

export function buildCoverage(root = ROOT) {
  const programme = JSON.parse(fs.readFileSync(path.join(root, 'src/content/data/programmes/madagascar-2025.json'), 'utf8'));
  const fichesIndex = JSON.parse(fs.readFileSync(path.join(root, 'src/content/data/pathologies/_index.json'), 'utf8'));
  const topics = JSON.parse(fs.readFileSync(path.join(root, 'src/content/data/diagnostic-topics.json'), 'utf8'));

  const fichesByProgrammeId = byId(Array.isArray(fichesIndex.fiches) ? fichesIndex.fiches : [], 'programmeId');
  const topicsByProgrammeId = byId(Array.isArray(topics) ? topics : [], 'programmeItemId');
  const allFiches = Array.isArray(fichesIndex.fiches) ? fichesIndex.fiches : [];
  const allTopics = Array.isArray(topics) ? topics : [];

  const sections = [];
  const items = [];
  const seenItemIds = new Map();
  const prioritiesFound = new Set();
  for (const section of programme.sections ?? []) {
    const sectionItems = [];
    for (const item of section.items ?? []) {
      const key = section.id + ':' + item.id;
      if (seenItemIds.has(key)) throw new Error('Item dupliqué dans le programme : ' + key);
      seenItemIds.set(key, true);
      const fiches = fichesByProgrammeId.get(item.id) ?? [];
      const itemTopics = topicsByProgrammeId.get(item.id) ?? [];
      const ficheAvailable = fiches.some((fiche) => fiche.status === 'available');
      const topicAvailable = itemTopics.some((topic) => topic.status === 'available');
      const coverage = ficheAvailable && topicAvailable ? 'both'
        : ficheAvailable ? 'fiche-only'
          : topicAvailable ? 'topic-only'
            : 'none';
      const isPriority = PRIORITY_ITEM_IDS.includes(item.id);
      if (isPriority) prioritiesFound.add(item.id);
      const entry = {
        key,
        sectionId: section.id,
        sectionLabel: section.label,
        n: item.n,
        id: item.id,
        title: item.title,
        specialty: item.specialty,
        priority: isPriority,
        priorityLabel: isPriority ? PRIORITY_LABELS[item.id] ?? null : null,
        coverage,
        fiches: fiches.map((fiche) => fiche.slug ?? fiche.file ?? '(sans slug)'),
        topics: itemTopics.map((topic) => topic.id ?? '(sans id)'),
      };
      sectionItems.push(entry);
      items.push(entry);
    }
    const counts = { total: sectionItems.length, both: 0, 'fiche-only': 0, 'topic-only': 0, none: 0 };
    for (const entry of sectionItems) counts[entry.coverage] += 1;
    sections.push({ id: section.id, label: section.label, counts });
  }

  const totals = { items: items.length, both: 0, 'fiche-only': 0, 'topic-only': 0, none: 0 };
  for (const entry of items) totals[entry.coverage] += 1;
  const ficheCovered = totals.both + totals['fiche-only'];
  const topicCovered = totals.both + totals['topic-only'];

  const specialties = new Map();
  for (const entry of items) {
    const key = entry.specialty ?? '(sans spécialité)';
    const agg = specialties.get(key) ?? { specialty: key, total: 0, both: 0, 'fiche-only': 0, 'topic-only': 0, none: 0 };
    agg.total += 1;
    agg[entry.coverage] += 1;
    specialties.set(key, agg);
  }
  const specialtyRows = [...specialties.values()].sort((a, b) => b.total - a.total || a.specialty.localeCompare(b.specialty, 'fr'));

  // Références orphelines (fiches ou thèmes pointant vers un item absent du référentiel).
  const knownItemIds = new Set(items.map((entry) => entry.id));
  const orphanFiches = allFiches
    .filter((fiche) => typeof fiche.programmeId === 'string' && fiche.programmeId !== '' && !knownItemIds.has(fiche.programmeId))
    .map((fiche) => ({ slug: fiche.slug ?? null, programmeId: fiche.programmeId }));
  const orphanTopics = allTopics
    .filter((topic) => typeof topic.programmeItemId === 'string' && topic.programmeItemId !== '' && !knownItemIds.has(topic.programmeItemId))
    .map((topic) => ({ id: topic.id ?? null, programmeItemId: topic.programmeItemId }));

  const missingPriority = PRIORITY_ITEM_IDS.filter((id) => !prioritiesFound.has(id));
  const missingItems = items
    .filter((entry) => entry.coverage === 'none')
    .sort((a, b) => Number(b.priority) - Number(a.priority)
      || String(a.sectionLabel).localeCompare(String(b.sectionLabel), 'fr')
      || Number(a.n) - Number(b.n));

  return {
    schemaVersion: 1,
    programme: {
      id: programme.programme,
      pays: programme.pays,
      annee: programme.annee,
      autorite: programme.autorite,
    },
    sources: {
      programme: 'src/content/data/programmes/madagascar-2025.json',
      fiches: 'src/content/data/pathologies/_index.json',
      topics: 'src/content/data/diagnostic-topics.json',
    },
    totals,
    percentages: {
      fiche: Math.round((ficheCovered / Math.max(1, totals.items)) * 1000) / 10,
      topic: Math.round((topicCovered / Math.max(1, totals.items)) * 1000) / 10,
      both: Math.round((totals.both / Math.max(1, totals.items)) * 1000) / 10,
      none: Math.round((totals.none / Math.max(1, totals.items)) * 1000) / 10,
    },
    priorities: {
      expected: PRIORITY_ITEM_IDS,
      missing: missingPriority,
      items: items.filter((entry) => entry.priority),
    },
    sections,
    specialties: specialtyRows,
    orphans: { fiches: orphanFiches, topics: orphanTopics },
    missing: missingItems,
    items,
  };
}

function renderMarkdown(coverage) {
  const { totals, percentages } = coverage;
  const lines = [];
  lines.push('# Couverture pédagogique du programme national 2025');
  lines.push('');
  lines.push('> Document généré par `scripts/programme-coverage.mjs` à partir du référentiel officiel,');
  lines.push('> du manifeste des fiches de nosographie et des thèmes de diagnostic. Ne pas éditer à la main :');
  lines.push('> relancer `node scripts/programme-coverage.mjs` (ou le test `scripts/programme-coverage.test.mjs`).');
  lines.push('');
  lines.push('Référentiel : **' + coverage.programme.id + '** — ' + coverage.programme.pays + ', ' + coverage.programme.annee + ' (' + coverage.programme.autorite + ').');
  lines.push('');
  lines.push('## Synthèse mesurée');
  lines.push('');
  lines.push('| Indicateur | Valeur |');
  lines.push('|---|---|');
  lines.push('| Items du programme | **' + totals.items + '** |');
  lines.push('| Items avec fiche de nosographie disponible | ' + (totals.both + totals['fiche-only']) + ' (' + percentages.fiche + ' %) |');
  lines.push('| Items avec thème de diagnostic / cas disponible | ' + (totals.both + totals['topic-only']) + ' (' + percentages.topic + ' %) |');
  lines.push('| Items avec fiche **et** thème | ' + totals.both + ' (' + percentages.both + ' %) |');
  lines.push('| Items sans **aucun** contenu | ' + totals.none + ' (' + percentages.none + ' %) |');
  lines.push('');
  lines.push('Détail des catégories : les deux ' + totals.both + ' · fiche seule ' + totals['fiche-only'] + ' · thème seul ' + totals['topic-only'] + ' · aucun ' + totals.none + '.');
  lines.push('');
  lines.push('## Priorités du programme (6 fiches AGENTS.md)');
  lines.push('');
  lines.push('| Item | Fiche | Thème / cas | Couverture |');
  lines.push('|---|---|---|---|');
  for (const entry of coverage.priorities.items) {
    lines.push('| ' + (entry.priorityLabel ?? entry.title) + ' (`' + entry.id + '`) | ' + (entry.fiches.length ? entry.fiches.join(', ') : '—') + ' | ' + (entry.topics.length ? entry.topics.join(', ') : '—') + ' | ' + entry.coverage + ' |');
  }
  if (coverage.priorities.missing.length > 0) {
    lines.push('');
    lines.push('**Priorités introuvables dans le référentiel** : ' + coverage.priorities.missing.join(', '));
  }
  lines.push('');
  lines.push('## Couverture par section');
  lines.push('');
  lines.push('| Section | Items | Les deux | Fiche seule | Thème seul | Aucun |');
  lines.push('|---|---:|---:|---:|---:|---:|');
  for (const section of coverage.sections) {
    lines.push('| ' + section.label + ' | ' + section.counts.total + ' | ' + section.counts.both + ' | ' + section.counts['fiche-only'] + ' | ' + section.counts['topic-only'] + ' | ' + section.counts.none + ' |');
  }
  lines.push('');
  lines.push('## Couverture par spécialité');
  lines.push('');
  lines.push('| Spécialité | Items | Les deux | Fiche seule | Thème seul | Aucun |');
  lines.push('|---|---:|---:|---:|---:|---:|');
  for (const row of coverage.specialties) {
    lines.push('| ' + row.specialty + ' | ' + row.total + ' | ' + row.both + ' | ' + row['fiche-only'] + ' | ' + row['topic-only'] + ' | ' + row.none + ' |');
  }
  lines.push('');
  lines.push('## Items sans aucun contenu (' + coverage.missing.length + ')');
  lines.push('');
  if (coverage.missing.length === 0) {
    lines.push('Aucun : tous les items du référentiel ont au moins une fiche ou un thème.');
  } else {
    lines.push('Priorité d\'abord (6 priorités AGENTS.md), puis par section et numéro d\'item.');
    lines.push('');
    lines.push('| Priorité | Section | N° | Item | Spécialité |');
    lines.push('|---|---|---:|---|---|');
    for (const entry of coverage.missing) {
      lines.push('| ' + (entry.priority ? '**P0**' : '') + ' | ' + entry.sectionLabel + ' | ' + entry.n + ' | ' + entry.id + ' — ' + entry.title + ' | ' + entry.specialty + ' |');
    }
  }
  lines.push('');
  lines.push('## Références orphelines');
  lines.push('');
  lines.push('- Fiches dont `programmeId` n\'est pas un item du référentiel 2025 : ' + coverage.orphans.fiches.length + (coverage.orphans.fiches.length ? ' (' + coverage.orphans.fiches.map((f) => f.slug + ' → ' + f.programmeId).join(', ') + ')' : ''));
  lines.push('- Thèmes dont `programmeItemId` n\'est pas un item du référentiel 2025 : ' + coverage.orphans.topics.length + (coverage.orphans.topics.length ? ' (' + coverage.orphans.topics.map((t) => (t.id ?? '?') + ' → ' + t.programmeItemId).join(', ') + ')' : ''));
  lines.push('');
  lines.push('## Méthode');
  lines.push('');
  lines.push('- Un item est « couvert par une fiche » si une entrée de `pathologies/_index.json` porte `programmeId` = id de l\'item et `status: "available"`.');
  lines.push('- Un item est « couvert par un thème » si une entrée de `diagnostic-topics.json` porte `programmeItemId` = id de l\'item et `status: "available"` ; les thèmes dont `programmeItemId` vaut `null` sont comptés comme orphelins uniquement s\'ils sont rattachés à un id inconnu.');
  lines.push('- Ce document mesure la **disponibilité** pédagogique (existence d\'une fiche ou d\'un thème) ; il ne dit rien de la validation clinique : toutes les fiches restent `pending-medical-review` tant qu\'un médecin n\'a pas signé (voir `docs/CLINICAL-REVIEW-PACK.md`).');
  lines.push('');
  return lines.join('\n');
}

export function writeCoverage(coverage) {
  fs.writeFileSync(JSON_OUT, JSON.stringify(coverage) + '\n', 'utf8');
  fs.writeFileSync(MD_OUT, renderMarkdown(coverage), 'utf8');
}

function main() {
  const coverage = buildCoverage();
  writeCoverage(coverage);
  const { totals, percentages } = coverage;
  console.log('Items: ' + totals.items);
  console.log('Fiche dispo: ' + (totals.both + totals['fiche-only']) + ' (' + percentages.fiche + ' %) ; thème dispo: ' + (totals.both + totals['topic-only']) + ' (' + percentages.topic + ' %) ; les deux: ' + totals.both + ' ; aucun: ' + totals.none + ' (' + percentages.none + ' %)');
  console.log('Priorités: ' + coverage.priorities.items.map((entry) => entry.id + '=' + entry.coverage).join(', ') + (coverage.priorities.missing.length ? ' ; manquantes: ' + coverage.priorities.missing.join(',') : ''));
  console.log('Orphelins: fiches ' + coverage.orphans.fiches.length + ' ; thèmes ' + coverage.orphans.topics.length);
  console.log('Écrit: docs/programme-coverage.json, docs/PROGRAMME-COVERAGE.md');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
