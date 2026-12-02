/**
 * Hub dashboard: corpus inventory, per-fiche triage, and priority coverage.
 *
 * The Hub could already *count* fiches (review status, missing sources) but it
 * could not *decide*: the validation errors were only reachable one fiche at a
 * time, and nothing tied the corpus to the priorities the founder set. This
 * module turns the same validators used by `medical_content_validate` into a
 * bounded, read-only triage so the Hub can answer "what blocks the corpus, and
 * what should happen next".
 *
 * Pure functions only: no filesystem access, no network, no write path.
 */

import { validateFiche } from './validate.mjs';
import { scanFicheSecurity } from './security.mjs';

/**
 * Priority items from AGENTS.md, "CONSIGNE CONTENU" rule 6: after
 * MISSION-INTERNATIONAL, the concourse weight list — éclampsie, hémorragies de
 * la délivrance, état de choc, polytraumatisme, tuberculose, VIH. A priority is
 * a *pathology* target: a matching `signes` quiz alone keeps it `partial`.
 *
 * Matching keys are normalized (accent-free, lowercase, dashes) and compared to
 * the fiche slug and title; a key contained in the slug also matches, so
 * `preeclampsie` covers the `eclampsie` priority.
 */
export const DEFAULT_PRIORITIES = [
  { key: 'eclampsie', label: 'Éclampsie / pré-éclampsie', match: ['eclampsie', 'pre-eclampsie'] },
  { key: 'hemorragies-delivrance', label: 'Hémorragies de la délivrance', match: ['hemorragies-delivrance', 'hemorragie-de-la-delivrance'] },
  { key: 'etat-de-choc', label: 'État de choc', match: ['etat-de-choc'] },
  { key: 'polytraumatisme', label: 'Polytraumatisme', match: ['polytraumatisme', 'polytrauma'] },
  { key: 'tuberculose', label: 'Tuberculose', match: ['tuberculose'] },
  { key: 'vih', label: 'VIH', match: ['vih'] },
];

const BLOCKED_LIMIT_DEFAULT = 12;
const NEXT_ACTIONS_DEFAULT = 8;
const TOP_CODES_DEFAULT = 15;
const MAX_BLOCKED = 50;

/** Accent-free, lowercase, dash-separated form used for every comparison. */
export function normalizeKey(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function clamp(value, fallback, min, max) {
  const number = Number.isSafeInteger(value) ? value : fallback;
  return Math.min(Math.max(number, min), max);
}

function statusOf(json) {
  if (json === null || typeof json !== 'object') return 'invalid-json';
  if (typeof json.reviewStatus === 'string') return json.reviewStatus;
  if (json.editorial && typeof json.editorial.reviewStatus === 'string') return json.editorial.reviewStatus;
  if (typeof json.status === 'string') return json.status;
  return 'unknown';
}

function reviewedByOf(json) {
  if (json === null || typeof json !== 'object') return '';
  const value = typeof json.reviewedBy === 'string'
    ? json.reviewedBy
    : json.editorial && typeof json.editorial.reviewedBy === 'string'
      ? json.editorial.reviewedBy
      : '';
  return value.trim();
}

/** Build the priority list used by the analysis; keeps order and drops junk. */
export function normalizePriorities(raw) {
  const source = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_PRIORITIES;
  const out = [];
  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const key = normalizeKey(item.key);
    if (key === '') continue;
    const match = (Array.isArray(item.match) ? item.match : [key])
      .map(normalizeKey)
      .filter(value => value !== '');
    if (match.length === 0) continue;
    out.push({
      key,
      label: typeof item.label === 'string' && item.label.trim() !== '' ? item.label.trim() : key,
      match,
    });
  }
  return out;
}

function matchedPriorities(priorities, slugKey, titleKey) {
  const keys = [];
  for (const priority of priorities) {
    const matched = priority.match.some(needle => slugKey.includes(needle) || titleKey.includes(needle));
    if (matched) keys.push(priority.key);
  }
  return keys;
}

/**
 * Classify one fiche. `entry` = { relative, json, text }. Never throws on an
 * invalid fiche: it becomes a triage blocker instead of aborting the dashboard.
 */
export function classifyFiche(entry, priorities = DEFAULT_PRIORITIES) {
  const relative = String(entry.relative ?? '');
  const file = relative.split('/').pop() || relative;
  const base = file.replace(/\.json$/i, '');
  const json = entry.json;
  const kind = relative.split('/').includes('signes') ? 'signe' : 'pathologie';
  const title = json && typeof json === 'object'
    ? (typeof json.title === 'string' && json.title.trim() !== ''
      ? json.title
      : typeof json.disease === 'string' ? json.disease : '')
    : '';
  const slug = json && typeof json === 'object' && typeof json.slug === 'string' && json.slug.trim() !== ''
    ? json.slug
    : base;
  const status = statusOf(json);
  const slugKey = normalizeKey(slug);
  const titleKey = normalizeKey(title);
  const keys = matchedPriorities(priorities, slugKey, titleKey);

  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return {
      file: relative,
      title: '',
      kind,
      status,
      verdict: 'BLOCK',
      counts: { error: 1, warn: 0 },
      codes: ['INVALID_JSON'],
      errorCodes: ['INVALID_JSON'],
      warningCodes: [],
      priorities: keys,
      reviewed: false,
    };
  }

  const validation = validateFiche(json, relative);
  const security = scanFicheSecurity(String(entry.text ?? ''), relative);
  const findings = [...validation.findings, ...security];
  let error = 0;
  let warn = 0;
  for (const finding of findings) {
    if (finding.severity === 'error') error++;
    else if (finding.severity === 'warn') warn++;
  }
  const verdict = error > 0 ? 'BLOCK' : warn > 0 ? 'PASS WITH FIXES' : 'PASS';
  const codes = [...new Set(findings.filter(finding => finding.severity !== 'info').map(finding => finding.code))];
  return {
    file: relative,
    title,
    kind,
    status,
    verdict,
    counts: { error, warn },
    codes: codes.slice(0, 20),
    errorCodes: [...new Set(findings.filter(finding => finding.severity === 'error').map(finding => finding.code))],
    warningCodes: [...new Set(findings.filter(finding => finding.severity === 'warn').map(finding => finding.code))],
    priorities: keys,
    reviewed: reviewedByOf(json) !== '',
  };
}

function coverageState(matches) {
  if (matches.length === 0) return 'missing';
  if (matches.some(match => match.verdict === 'BLOCK')) return 'blocked';
  if (!matches.some(match => match.kind === 'pathologie')) return 'partial';
  if (matches.some(match => match.kind === 'pathologie' && match.reviewed)) return 'ok';
  return 'needs-review';
}

function actionForPriority(priority, matches) {
  const blocked = matches.find(match => match.verdict === 'BLOCK');
  if (blocked) {
    return {
      kind: 'fix',
      target: 'content',
      priority: priority.key,
      file: blocked.file,
      why: 'Priorité ' + priority.label + ' : fiche bloquée par la validation (' + blocked.error + ' erreur(s) : ' + blocked.codes.slice(0, 4).join(', ') + ').',
    };
  }
  if (matches.length === 0) {
    return {
      kind: 'write',
      target: 'content',
      priority: priority.key,
      why: 'Priorité ' + priority.label + ' : aucune fiche de pathologie ne couvre ce sujet.',
    };
  }
  if (!matches.some(match => match.kind === 'pathologie')) {
    return {
      kind: 'write',
      target: 'content',
      priority: priority.key,
      file: matches[0].file,
      why: 'Priorité ' + priority.label + ' : seul un quiz Signes la couvre ; il manque la fiche de pathologie.',
    };
  }
  if (!matches.some(match => match.kind === 'pathologie' && match.reviewed)) {
    return {
      kind: 'review',
      target: 'human',
      priority: priority.key,
      file: matches.find(match => match.kind === 'pathologie').file,
      why: 'Priorité ' + priority.label + ' : fiche valide mais sans relecture humaine signée.',
    };
  }
  return null;
}

/**
 * Aggregate entries into the dashboard value.
 *
 * `entries` are already-read fiches ({ relative, json, text }) so the module
 * stays pure and the caller owns the filesystem and the audit record.
 */
export function analyzeCorpus(entries, options = {}) {
  const priorities = normalizePriorities(options.priorities);
  const blockedLimit = clamp(options.limit, BLOCKED_LIMIT_DEFAULT, 1, MAX_BLOCKED);
  const nextActionLimit = clamp(options.nextActionLimit, NEXT_ACTIONS_DEFAULT, 1, 20);
  const topCodesLimit = clamp(options.topCodesLimit, TOP_CODES_DEFAULT, 1, 40);

  const classified = [];
  const byStatus = {};
  const invalid = [];
  const errorCodes = new Map();
  const warningCodes = new Map();
  let totalError = 0;
  let totalWarn = 0;

  for (const entry of entries) {
    const fiche = classifyFiche(entry, priorities);
    classified.push(fiche);
    byStatus[fiche.status] = (byStatus[fiche.status] || 0) + 1;
    if (fiche.codes.includes('INVALID_JSON')) invalid.push(fiche.file);
    totalError += fiche.counts.error;
    totalWarn += fiche.counts.warn;
    for (const code of fiche.errorCodes ?? ['INVALID_JSON']) {
      errorCodes.set(code, (errorCodes.get(code) || 0) + 1);
    }
    for (const code of fiche.warningCodes ?? []) {
      warningCodes.set(code, (warningCodes.get(code) || 0) + 1);
    }
  }

  const pathologies = classified.filter(fiche => fiche.kind === 'pathologie').length;
  const signes = classified.length - pathologies;
  const blockedAll = classified
    .filter(fiche => fiche.verdict === 'BLOCK')
    .sort((left, right) => {
      const priorityDelta = (right.priorities.length > 0 ? 1 : 0) - (left.priorities.length > 0 ? 1 : 0);
      if (priorityDelta !== 0) return priorityDelta;
      const errorDelta = right.counts.error - left.counts.error;
      if (errorDelta !== 0) return errorDelta;
      return left.file.localeCompare(right.file);
    });
  const blocked = blockedAll.slice(0, blockedLimit).map(fiche => ({
    file: fiche.file,
    kind: fiche.kind,
    status: fiche.status,
    error: fiche.counts.error,
    warn: fiche.counts.warn,
    codes: fiche.codes.slice(0, 8),
    priorities: fiche.priorities,
  }));

  const priorityMatches = new Map();
  for (const priority of priorities) {
    priorityMatches.set(priority.key, classified
      .filter(fiche => fiche.priorities.includes(priority.key))
      .map(fiche => ({
        file: fiche.file,
        kind: fiche.kind,
        status: fiche.status,
        verdict: fiche.verdict,
        error: fiche.counts.error,
        codes: fiche.codes.slice(0, 6),
        reviewed: fiche.reviewed,
      })));
  }
  const prioritiesOut = priorities.map(priority => {
    const matches = priorityMatches.get(priority.key) ?? [];
    return {
      key: priority.key,
      label: priority.label,
      state: coverageState(matches),
      matches: matches.slice(0, 8),
      matchCount: matches.length,
    };
  });

  const actions = [];
  const usedFiles = new Set();
  for (const priority of prioritiesOut) {
    const action = actionForPriority(priority, priorityMatches.get(priority.key) ?? []);
    if (action === null) continue;
    actions.push(action);
    if (action.file) usedFiles.add(action.file);
  }
  for (const fiche of blockedAll) {
    if (actions.length >= nextActionLimit) break;
    if (usedFiles.has(fiche.file)) continue;
    actions.push({
      kind: 'fix',
      target: 'content',
      file: fiche.file,
      why: 'Fiche bloquée hors priorités (' + fiche.counts.error + ' erreur(s) : ' + fiche.codes.slice(0, 4).join(', ') + ').',
    });
    usedFiles.add(fiche.file);
  }
  if (actions.length === 0) {
    actions.push({
      kind: 'review',
      target: 'qa',
      why: 'Aucun blocage de validation détecté : lancer le gate fiche par fiche avant toute publication.',
    });
  }

  const topOf = map => [...map.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, topCodesLimit)
    .map(([code, fiches]) => ({ code, fiches }));

  return {
    corpus: {
      total: classified.length,
      pathologies,
      signes,
      byStatus,
      invalidCount: invalid.length,
      invalid: invalid.slice(0, 10),
    },
    triage: {
      scanned: classified.length,
      verdicts: {
        pass: classified.filter(fiche => fiche.verdict === 'PASS').length,
        passWithFixes: classified.filter(fiche => fiche.verdict === 'PASS WITH FIXES').length,
        block: blockedAll.length,
      },
      counts: { error: totalError, warn: totalWarn },
      topErrorCodes: topOf(errorCodes),
      topWarningCodes: topOf(warningCodes),
      blocked,
      blockedTotal: blockedAll.length,
      blockedTruncated: blockedAll.length > blocked.length,
    },
    priorities: prioritiesOut,
    nextActions: actions.slice(0, nextActionLimit),
    note: 'Diagnostic automatique en lecture seule. Les codes sont des constats de validation, pas un diagnostic médical : toute correction et toute publication restent humaines.',
  };
}
