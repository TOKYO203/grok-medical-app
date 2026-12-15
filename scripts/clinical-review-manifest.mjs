#!/usr/bin/env node
/**
 * Manifeste de relecture clinique — générateur reproductible.
 *
 * Pourquoi : 346 fiches sont en `pending-medical-review` et la publication
 * exige une revue humaine signée Ed25519 (medical_publish_gate). Le relecteur
 * a besoin d'une file d'attente ordonnée, avec l'empreinte exacte de chaque
 * fiche (celle que vérifie le gate), son statut et les contrôles automatiques.
 *
 * Ce script ne valide ni ne publie rien : il LIT `private/content`, calcule le
 * SHA-256 de chaque fichier et écrit `docs/clinical-review-manifest.json`.
 *
 * Priorités (objectif master, AGENTS.md « Priorisation ») :
 *   P0 — fiches des 6 priorités du programme (éclampsie/pré-éclampsie,
 *        hémorragies de la délivrance, état de choc, polytraumatisme,
 *        tuberculose, VIH) : relecture en premier.
 *   P1 — autres pathologies à forte densité de redFlags (>= 6 signes d'alarme).
 *   P2 — autres pathologies.
 *   P3 — fiches signes (raisonnement inversé), relues après les pathologies.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFiche } from '../dsh-plugins/medical-studio/lib/validate.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CONTENT_DIR = path.join(ROOT, 'private/content');
const MANIFEST_PATH = path.join(ROOT, 'docs/clinical-review-manifest.json');

/** 6 priorités du programme (AGENTS.md) : 7 fiches. */
export const P0_FILES = Object.freeze([
  'private/content/pathologies/eclampsie.json',
  'private/content/signes/preeclampsie.json',
  'private/content/pathologies/hemorragies-delivrance.json',
  'private/content/pathologies/etat-de-choc.json',
  'private/content/pathologies/polytraumatisme.json',
  'private/content/pathologies/tuberculose.json',
  'private/content/pathologies/vih.json',
]);

const PRIORITY_ORDER = Object.freeze({ P0: 0, P1: 1, P2: 2, P3: 3 });

function listJson(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => path.join(directory, name));
}

function priorityFor(relative, kind, redFlagsCount) {
  if (P0_FILES.includes(relative)) return 'P0';
  if (kind === 'signes') return 'P3';
  if (redFlagsCount >= 6) return 'P1';
  return 'P2';
}

/**
 * Construit le manifeste depuis le disque. Déterministe : aucun horodatage,
 * ordre stable par priorité puis par chemin.
 */
export function buildManifest(root = ROOT) {
  const entries = [];
  const totals = { pathologies: 0, signes: 0, total: 0 };
  for (const kind of ['pathologies', 'signes']) {
    const directory = path.join(root, 'private/content', kind);
    for (const absolute of listJson(directory)) {
      const relative = path.relative(root, absolute).replace(/\\/g, '/');
      const raw = fs.readFileSync(absolute);
      const text = raw.toString('utf8');
      let json;
      try {
        json = JSON.parse(text);
      } catch (error) {
        throw new Error('JSON invalide dans ' + relative + ' : ' + error.message);
      }
      const validation = validateFiche(json, relative);
      const redFlags = Array.isArray(json.redFlags) ? json.redFlags.length : 0;
      const branches = Array.isArray(json.mindmap?.branches) ? json.mindmap.branches : [];
      const sources = Array.isArray(json.sources) ? json.sources.length : 0;
      const editorial = json.editorial !== null && typeof json.editorial === 'object' ? json.editorial : {};
      const reviewStatus = typeof json.reviewStatus === 'string' ? json.reviewStatus : '';
      const reviewedBy = typeof json.reviewedBy === 'string' ? json.reviewedBy : '';
      entries.push({
        id: kind + '/' + path.basename(absolute, '.json'),
        file: relative,
        kind: kind === 'pathologies' ? 'pathologie' : 'signe',
        title: typeof json.title === 'string' ? json.title : '',
        specialty: typeof json.specialty === 'string' ? json.specialty : '',
        sha256: crypto.createHash('sha256').update(raw).digest('hex'),
        reviewStatus,
        reviewedBy,
        priority: priorityFor(relative, kind, redFlags),
        counts: {
          sources,
          redFlags,
          mindmapBranches: branches.length,
          safetyBranch: branches.some((branch) => /s[ée]cur|gravit|danger/i.test(String(branch.label ?? ''))),
        },
        attestations: {
          sourceReproductionVerifiedAt: typeof json.sourceReproductionVerifiedAt === 'string' ? json.sourceReproductionVerifiedAt : null,
          thresholdsVerifiedAt: typeof json.thresholdsVerifiedAt === 'string' ? json.thresholdsVerifiedAt : null,
        },
        validate: {
          verdict: validation.verdict,
          errors: validation.counts?.error ?? 0,
          warnings: validation.counts?.warn ?? 0,
          reviewedByEditorial: typeof editorial.reviewedBy === 'string' ? editorial.reviewedBy : null,
        },
      });
    }
  }
  entries.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    || a.file.localeCompare(b.file));
  for (const entry of entries) {
    if (entry.kind === 'pathologie') totals.pathologies += 1;
    else totals.signes += 1;
  }
  totals.total = entries.length;
  const byPriority = {};
  for (const entry of entries) byPriority[entry.priority] = (byPriority[entry.priority] ?? 0) + 1;
  return {
    schemaVersion: 1,
    description: 'File de relecture clinique humaine — généré par scripts/clinical-review-manifest.mjs depuis private/content. Aucune validation médicale n\'est automatisée : reviewStatus reste pending-medical-review tant que la revue humaine signée n\'est pas produite.',
    root: 'private/content',
    totals,
    byPriority,
    errors: entries.reduce((sum, entry) => sum + entry.validate.errors, 0),
    warnings: entries.reduce((sum, entry) => sum + entry.validate.warnings, 0),
    entries,
  };
}

export function writeManifest(manifest, target = MANIFEST_PATH) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  // Sérialisation compacte : un manifeste d'environ 120 Ko en une ligne reste
  // vérifiable par les outils de diff bornés (le diff complet est la nouvelle ligne).
  fs.writeFileSync(target, JSON.stringify(manifest) + '\n', 'utf8');
  return target;
}

function main() {
  const manifest = buildManifest();
  writeManifest(manifest);
  const byStatus = {};
  for (const entry of manifest.entries) byStatus[entry.reviewStatus] = (byStatus[entry.reviewStatus] ?? 0) + 1;
  console.log('Fiches: ' + manifest.totals.total + ' (' + manifest.totals.pathologies + ' pathologies, ' + manifest.totals.signes + ' signes)');
  console.log('Priorités: ' + JSON.stringify(manifest.byPriority));
  console.log('Statuts: ' + JSON.stringify(byStatus));
  console.log('Contrôles: ' + manifest.errors + ' erreur(s), ' + manifest.warnings + ' avertissement(s)');
  console.log('Écrit: docs/clinical-review-manifest.json');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
