/**
 * Fixed delegation targets and the task/result contract shared by the
 * medical_delegate tool and the preset guard.
 *
 * The Hub never selects a preset directly: it names one of these fixed
 * targets. The child is spawned with the matching preset and its own guard.
 * Only content, qa and dev can mutate anything; pm, git and release are
 * read-only targets (plan, review, checklist) and never commit, push, deploy
 * or publish.
 */

export const DELEGATION_TARGETS = Object.freeze({
  content: Object.freeze({
    preset: 'medical-content',
    label: 'Contenu médical',
    kind: 'content',
    scope: 'private/content/pathologies/**/*.json et private/content/signes/**/*.json',
  }),
  qa: Object.freeze({
    preset: 'medical-qa',
    label: 'QA médicale',
    kind: 'review',
    scope: 'lecture seule du dépôt et des fiches',
  }),
  dev: Object.freeze({
    preset: 'medical-dev',
    label: 'Développement',
    kind: 'code',
    scope: 'src/** et tests/** (extensions autorisées), hors chemins protégés',
  }),
  pm: Object.freeze({
    preset: 'medical-pm',
    label: 'Projet médical',
    kind: 'plan',
    scope: 'lecture seule : backlog, priorisation, découpage, risques',
  }),
  git: Object.freeze({
    preset: 'medical-git',
    label: 'Git médical',
    kind: 'git',
    scope: 'lecture seule : status, diff, log, checks ; suggestion de commit/PR ; aucune mutation',
  }),
  release: Object.freeze({
    preset: 'medical-release',
    label: 'Release médicale',
    kind: 'release',
    scope: 'lecture seule : checklist de release, risques, rollback ; aucun déploiement',
  }),
});

export const DELEGATION_TARGET_IDS = Object.freeze(Object.keys(DELEGATION_TARGETS));

export const DELEGATION_KINDS = Object.freeze(['content', 'review', 'code', 'plan', 'git', 'release']);

export const MAX_TASK_CHARS = 4000;
export const MAX_ACCEPTANCE_CHARS = 2000;
export const MAX_MISSION_ID_CHARS = 120;
export const MAX_EXPECTED_PATHS = 20;

export const DELEGATION_RESULT_CONTRACT = [
  'Termine par un unique bloc ```json ... ``` avec exactement ces clés :',
  '{"status":"completed|blocked|failed","summary":"...","filesChanged":[{"path":"relative/path","action":"created|modified|deleted"}],"commandsRun":[{"command":"...","exitCode":0,"result":"PASS|FAIL"}],"testsRun":[{"name":"...","status":"passed|failed|not-run"}],"evidence":["..."],"blockedReason":null}',
  'Si une information est inconnue, utilise [] ou "not-run" ; ne l’invente jamais.',
].join('\n');

export function delegationTarget(value) {
  return typeof value === 'string' && Object.hasOwn(DELEGATION_TARGETS, value)
    ? DELEGATION_TARGETS[value]
    : null;
}

function fail(code, message) {
  return { ok: false, code, message };
}

/**
 * Validate one delegation request without touching the filesystem.
 * @param {Record<string, unknown>} raw - model-supplied tool arguments.
 * @returns {{ok: true, target: object, task: string, acceptance: string, missionId: string, expectedPaths: string[]} | {ok: false, code: string, message: string}}
 */
export function validateDelegationInput(raw = {}) {
  const target = delegationTarget(raw.target);
  if (target === null) {
    return fail('DELEGATE_TARGET_INVALID', 'medical_delegate target must be one of ' + DELEGATION_TARGET_IDS.join(', '));
  }

  const task = typeof raw.task === 'string' ? raw.task.trim() : '';
  if (task.length < 10) return fail('DELEGATE_TASK_REQUIRED', 'medical_delegate task is required (at least 10 characters)');
  if (task.length > MAX_TASK_CHARS) return fail('DELEGATE_TASK_TOO_LONG', 'medical_delegate task is too long');
  if (task.includes('\u0000')) return fail('DELEGATE_TASK_INVALID', 'medical_delegate task contains a NUL character');

  if (raw.acceptance !== undefined && typeof raw.acceptance !== 'string') {
    return fail('DELEGATE_ACCEPTANCE_INVALID', 'medical_delegate acceptance must be a string');
  }
  const acceptance = typeof raw.acceptance === 'string' ? raw.acceptance.trim() : '';
  if (acceptance.length > MAX_ACCEPTANCE_CHARS) {
    return fail('DELEGATE_ACCEPTANCE_TOO_LONG', 'medical_delegate acceptance is too long');
  }
  // A code change without verifiable acceptance criteria is not a controlled task.
  if (target.kind === 'code' && acceptance.length < 10) {
    return fail('DELEGATE_ACCEPTANCE_REQUIRED', 'medical_delegate acceptance criteria are required for dev tasks');
  }

  if (raw.missionId !== undefined && typeof raw.missionId !== 'string') {
    return fail('DELEGATE_MISSION_INVALID', 'medical_delegate missionId must be a string');
  }
  const missionId = typeof raw.missionId === 'string' ? raw.missionId.trim() : '';
  if (missionId.length > MAX_MISSION_ID_CHARS) {
    return fail('DELEGATE_MISSION_TOO_LONG', 'medical_delegate missionId is too long');
  }

  const expectedPaths = [];
  if (raw.expectedPaths !== undefined) {
    if (!Array.isArray(raw.expectedPaths)) {
      return fail('DELEGATE_PATHS_INVALID', 'medical_delegate expectedPaths must be an array');
    }
    if (raw.expectedPaths.length > MAX_EXPECTED_PATHS) {
      return fail('DELEGATE_PATHS_TOO_MANY', 'medical_delegate expectedPaths has too many entries');
    }
    for (const value of raw.expectedPaths) {
      const normalized = typeof value === 'string' ? value.trim().replace(/\\/g, '/') : '';
      if (normalized === '' || normalized.startsWith('/') || normalized.split('/').includes('..')) {
        return fail('DELEGATE_PATH_INVALID', 'medical_delegate expectedPaths must be relative paths without ..');
      }
      expectedPaths.push(normalized);
    }
  }

  return { ok: true, target, task, acceptance, missionId, expectedPaths };
}

/**
 * Build the child prompt. It names the fixed target, restates the guard
 * boundaries, and requires a machine-readable result block.
 */
export function buildDelegationPrompt({ target, task, acceptance, missionId, expectedPaths }) {
  const lines = [
    'Mission déléguée par le Hub médical.',
    'Mission: ' + (missionId || 'non fournie'),
    'Cible fixe: ' + target.preset + ' (' + target.label + ')',
    'Type: ' + target.kind,
    'Périmètre: ' + target.scope,
    'Objectif: ' + task,
    'Critères d’acceptation: ' + (acceptance || 'à expliciter et vérifier avant de conclure'),
  ];
  if (expectedPaths.length > 0) lines.push('Chemins attendus: ' + expectedPaths.join(', '));
  lines.push(
    'Contraintes communes:',
    '- Reste strictement dans le périmètre et le guard de ton preset.',
    '- Aucun commit, push, publish, déploiement ou changement de branche.',
    '- Ne prétends jamais qu’un fichier a été modifié ou qu’un test a réussi sans preuve réelle.',
  );

  if (target.kind === 'code') {
    lines.push(
      '- Modifie uniquement les fichiers autorisés sous src/ et tests/ ; respecte les chemins protégés.',
      '- Aucun shell, aucun npm test, aucun glob. Tu peux lancer medical_dev_run typecheck et medical_test_run sur des fichiers de test explicites (maximum 10).',
      '- Si une vérification de test est nécessaire mais impossible, marque testsRun.status="not-run" et explique.',
      '- Ne touche ni à private/, ni à dsh-plugins/, ni aux docs, ni aux secrets.',
      '- Aucun commit ni push : le Hub livre via medical_git après relecture.',
    );
  } else if (target.kind === 'review') {
    lines.push(
      '- Tu es en lecture seule : aucun write, edit, apply, commit ou publish.',
      '- Vérifie les affirmations du demandeur et rends PASS, PASS WITH FIXES ou BLOCK avec preuves.',
      '- filesChanged doit rester vide.',
    );
  } else if (target.kind === 'plan') {
    lines.push(
      '- Tu es en lecture seule : aucun write, edit, apply, commit ou publish.',
      '- Produis un plan priorisé : objectifs, tâches, dépendances, risques, ordre d’exécution.',
      '- Ne prétends pas avoir exécuté une tâche ; cite les documents réellement lus.',
    );
  } else if (target.kind === 'git') {
    lines.push(
      '- Tu es en lecture seule : aucun commit, push, merge, checkout ou changement de branche.',
      '- Inspecte le vrai dépôt (medical_git status/diff/log/checks) et propose un message de commit et un body de PR.',
      '- Signale les secrets, fichiers hors périmètre et changements risqués ; ne modifie rien.',
    );
  } else if (target.kind === 'release') {
    lines.push(
      '- Tu es en lecture seule : aucun déploiement, aucune publication, aucun changement de configuration.',
      '- Rends une checklist PASS/BLOCK, les risques et un plan de rollback.',
    );
  } else {
    lines.push(
      '- Écris uniquement via medical_apply_fiche dans private/content/pathologies ou private/content/signes.',
      '- reviewStatus reste pending-medical-review ; reviewedBy reste null ; aucune publication.',
    );
  }

  lines.push('', DELEGATION_RESULT_CONTRACT);
  return lines.join('\n');
}
