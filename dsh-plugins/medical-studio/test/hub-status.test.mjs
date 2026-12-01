import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { analyzeCorpus, normalizeKey, normalizePriorities } from '../lib/hub-status.mjs';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo, validFiche, validSigne } from './helpers.mjs';

const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal };

function entry(relative, json) {
  return { relative, json, text: JSON.stringify(json, null, 2) };
}

function published(fiche, reviewer = 'Dr Test') {
  return {
    ...fiche,
    reviewStatus: 'published',
    reviewedBy: reviewer,
    editorial: { ...(fiche.editorial ?? {}), reviewStatus: 'published', reviewedBy: reviewer },
  };
}

test('normalizeKey folds accents and separators', () => {
  assert.equal(normalizeKey('Hémorragies de la délivrance'), 'hemorragies-de-la-delivrance');
  assert.equal(normalizeKey('Pré-éclampsie'), 'pre-eclampsie');
  assert.equal(normalizeKey('  VIH  '), 'vih');
});

test('normalizePriorities keeps the six AGENTS.md items and drops junk', () => {
  const priorities = normalizePriorities(DEFAULT_PRIORITY_FIXTURE);
  assert.deepEqual(priorities.map(item => item.key), ['eclampsie', 'vih']);
  assert.deepEqual(priorities[0].match, ['eclampsie', 'pre-eclampsie']);
  assert.equal(normalizePriorities(null).length, 6);
});

const DEFAULT_PRIORITY_FIXTURE = [
  { key: 'Éclampsie', label: 'Éclampsie', match: ['Éclampsie', 'Pré-éclampsie'] },
  { key: '' },
  { key: 'vih', match: [] },
  { key: 'vih', label: 'VIH', match: ['VIH'] },
];

test('analyzeCorpus reports counts, blocked fiches, and priority gaps', () => {
  const priorities = [
    { key: 'eclampsie', label: 'Éclampsie', match: ['eclampsie', 'pre-eclampsie'] },
    { key: 'tuberculose', label: 'Tuberculose', match: ['tuberculose'] },
    { key: 'polytraumatisme', label: 'Polytraumatisme', match: ['polytraumatisme'] },
    { key: 'vih', label: 'VIH', match: ['vih'] },
  ];
  const valid = validFiche({ slug: 'eclampsie', title: 'Éclampsie' });
  const blocked = validFiche({
    slug: 'tuberculose',
    title: 'Tuberculose',
    disclaimer: '',
    dosagePolicy: '',
    sources: [],
  });
  const signe = validSigne({ id: 'preeclampsie', disease: 'Pré-éclampsie' });
  const pending = validFiche({ slug: 'polytraumatisme', title: 'Polytraumatisme' });
  const plain = validFiche({ slug: 'autre', title: 'Autre pathologie' });
  const entries = [
    entry('private/content/pathologies/eclampsie.json', published(valid)),
    entry('private/content/pathologies/tuberculose.json', blocked),
    entry('private/content/pathologies/polytraumatisme.json', pending),
    entry('private/content/pathologies/autre.json', plain),
    entry('private/content/signes/preeclampsie.json', signe),
  ];

  const value = analyzeCorpus(entries, { priorities, limit: 10 });
  assert.equal(value.corpus.total, 5);
  assert.equal(value.corpus.pathologies, 4);
  assert.equal(value.corpus.signes, 1);
  assert.equal(value.triage.verdicts.block, 1);
  assert.equal(value.triage.counts.error > 0, true);

  // A priority fiche is sorted before an ordinary blocked fiche.
  assert.equal(value.triage.blocked[0].file, 'private/content/pathologies/tuberculose.json');
  assert.equal(value.triage.blocked[0].priorities.includes('tuberculose'), true);

  const disclaimer = value.triage.topErrorCodes.find(item => item.code === 'DISCLAIMER');
  assert.ok(disclaimer);
  assert.equal(disclaimer.fiches, 1);

  const eclipse = value.priorities.find(item => item.key === 'eclampsie');
  assert.equal(eclipse.state, 'ok');
  const tuberculose = value.priorities.find(item => item.key === 'tuberculose');
  assert.equal(tuberculose.state, 'blocked');
  const polytraumatisme = value.priorities.find(item => item.key === 'polytraumatisme');
  assert.equal(polytraumatisme.state, 'needs-review');
  const vih = value.priorities.find(item => item.key === 'vih');
  assert.equal(vih.state, 'missing');

  const kinds = value.nextActions.map(action => action.kind);
  assert.equal(kinds.includes('fix'), true);
  assert.equal(kinds.includes('write'), true);
  assert.equal(kinds.includes('review'), true);
  assert.equal(value.nextActions.some(action => action.priority === 'vih' && action.kind === 'write'), true);
});

test('analyzeCorpus marks a priority covered only by a signe as partial', () => {
  const priorities = [{ key: 'eclampsie', label: 'Éclampsie', match: ['eclampsie'] }];
  const value = analyzeCorpus(
    [entry('private/content/signes/preeclampsie.json', validSigne({ disease: 'Pré-éclampsie' }))],
    { priorities },
  );
  assert.equal(value.priorities[0].state, 'partial');
  assert.equal(value.nextActions[0].kind, 'write');
});

test('analyzeCorpus never throws on invalid JSON and flags it', () => {
  const value = analyzeCorpus([
    { relative: 'private/content/pathologies/broken.json', json: null, text: '{not json' },
    { relative: 'private/content/pathologies/array.json', json: [], text: '[]' },
  ], { priorities: [] });
  assert.equal(value.corpus.invalidCount, 2);
  assert.equal(value.triage.verdicts.block, 2);
  assert.equal(value.triage.topErrorCodes[0].code, 'INVALID_JSON');
});

test('analyzeCorpus caps blocked fiches and next actions', () => {
  const entries = Array.from({ length: 20 }, (_, index) => entry(
    'private/content/pathologies/blocked-' + index + '.json',
    validFiche({ slug: 'blocked-' + index, disclaimer: '' }),
  ));
  const value = analyzeCorpus(entries, { priorities: [], limit: 3, nextActionLimit: 2 });
  assert.equal(value.triage.blocked.length, 3);
  assert.equal(value.triage.blockedTruncated, true);
  assert.equal(value.nextActions.length, 2);
});

test('medical_hub_status is read-only and returns the dashboard', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root);
    assert.ok(tools.medical_hub_status);

    const file = path.join(root, 'private/content/pathologies/paludisme.json');
    const before = fs.readFileSync(file, 'utf8');
    const result = await tools.medical_hub_status.execute({}, exec);

    assert.equal(result.corpus.total >= 1, true);
    assert.equal(Array.isArray(result.priorities), true);
    assert.equal(result.priorities.length, 6);
    assert.equal(typeof result.triage.verdicts.block, 'number');
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  } finally {
    cleanRepo(root);
  }
});

test('medical_hub_status audits counts and codes, never fiche content', async () => {
  const root = makeRepo();
  try {
    const tools = buildTools(root, { audit: { enabled: true, dir: '.dsh-medical-audit' } });
    const blocked = validFiche({
      slug: 'tuberculose',
      title: 'Tuberculose',
      disclaimer: '',
      sources: [],
    });
    fs.writeFileSync(
      path.join(root, 'private/content/pathologies/tuberculose.json'),
      JSON.stringify(blocked, null, 2),
      'utf8',
    );
    await tools.medical_hub_status.execute({}, exec);

    const auditPath = path.join(root, '.dsh-medical-audit', 'audit.jsonl');
    const record = JSON.parse(fs.readFileSync(auditPath, 'utf8').trim().split(/\r?\n/).at(-1));
    assert.equal(record.tool, 'medical_hub_status');
    assert.equal(record.total >= 2, true);
    assert.equal(Array.isArray(record.codes), true);
    assert.equal(Array.isArray(record.priorities), true);
    const serialized = JSON.stringify(record);
    assert.equal(serialized.includes('Tuberculose'), false);
    assert.equal(serialized.includes('Une introduction clinique'), false);
  } finally {
    cleanRepo(root);
  }
});
