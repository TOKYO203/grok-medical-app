import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import yaml from 'js-yaml';
import { fileURLToPath } from 'node:url';
import { MissionStore, MissionError, MISSION_SCHEMA_VERSION } from '../lib/missions.mjs';
import { buildGuard } from '../lib/guard-core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.resolve(here, '..');

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'medical-missions-'));
}

function clean(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

function storeAt(root, idFactory) {
  let index = 0;
  return new MissionStore({ root, idFactory: idFactory || (() => 'm-test-' + (++index)) });
}

function codeOf(fn) {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof MissionError, 'expected MissionError, got ' + error);
    return error.code;
  }
  assert.fail('expected a MissionError');
}

function staffed(store, id) {
  store.transition(id, 'planned');
  store.transition(id, 'in_progress');
  return store.get(id);
}

test('a mission is persisted and found again by a new store', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    const created = store.create({
      id: 'm-persist-1',
      title: 'Stabiliser le Hub',
      objective: 'Persister les missions entre deux sessions.',
      acceptance: ['une mission survit au redémarrage'],
      priority: 'high',
    });
    assert.equal(created.status, 'draft');
    assert.ok(fs.existsSync(path.join(root, '.dsh-medical-audit/missions/m-persist-1.json')));

    const reopened = storeAt(root);
    const mission = reopened.get('m-persist-1');
    assert.equal(mission.title, 'Stabiliser le Hub');
    assert.equal(mission.priority, 'high');
    assert.equal(mission.acceptance.length, 1);
    assert.equal(mission.schemaVersion, MISSION_SCHEMA_VERSION);
    assert.deepEqual(fs.readdirSync(path.join(root, '.dsh-medical-audit/missions')).filter(name => name.includes('.tmp-')), []);
  } finally {
    clean(root);
  }
});

test('a corrupted mission is reported, not deleted, and other missions still load', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-good-1', title: 'Bonne mission', objective: 'Reste lisible.' });
    const dir = path.join(root, '.dsh-medical-audit/missions');
    fs.writeFileSync(path.join(dir, 'm-broken-1.json'), '{ not json', 'utf8');

    const listing = store.list();
    assert.equal(listing.missions.some(item => item.id === 'm-good-1'), true);
    assert.equal(listing.warnings.some(item => item.code === 'MISSION_CORRUPT'), true);
    assert.equal(codeOf(() => store.get('m-broken-1')), 'MISSION_CORRUPT');
    assert.ok(fs.existsSync(path.join(dir, 'm-broken-1.json')), 'corrupt file is preserved');
  } finally {
    clean(root);
  }
});

test('an interrupted write leaves a temp file that is ignored and reported', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-temp-1', title: 'Écriture interrompue', objective: 'Le tmp est ignoré.' });
    const dir = path.join(root, '.dsh-medical-audit/missions');
    fs.writeFileSync(path.join(dir, 'm-temp-1.json.tmp-123-456'), '{"partial":', 'utf8');
    const listing = store.list();
    assert.equal(listing.missions.length, 1);
    assert.equal(listing.warnings.some(item => item.code === 'MISSION_TEMP_IGNORED'), true);
  } finally {
    clean(root);
  }
});

test('a legacy schema is backed up then migrated', () => {
  const root = tempRoot();
  try {
    const dir = path.join(root, '.dsh-medical-audit/missions');
    fs.mkdirSync(dir, { recursive: true });
    const legacy = { schemaVersion: 0, id: 'm-legacy-1', title: 'Ancienne mission', objective: 'Migrer.', status: 'draft', createdAt: '2026-12-01T00:00:00.000Z' };
    fs.writeFileSync(path.join(dir, 'm-legacy-1.json'), JSON.stringify(legacy), 'utf8');
    const store = storeAt(root);
    const mission = store.get('m-legacy-1');
    assert.equal(mission.schemaVersion, MISSION_SCHEMA_VERSION);
    assert.deepEqual(mission.tasks, []);
    assert.equal(mission.events.some(item => item.type === 'schema_migrated'), true);
    assert.equal(fs.readdirSync(dir).some(name => name.includes('.v0.bak-')), true, 'backup exists');
  } finally {
    clean(root);
  }
});

test('mission identifiers are bounded: traversal and unknown ids are refused', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    assert.equal(codeOf(() => store.create({ id: '../evil', title: 'x title', objective: 'y' })), 'MISSION_ID_INVALID');
    assert.equal(codeOf(() => store.get('m-unknown-1')), 'MISSION_NOT_FOUND');
    assert.equal(codeOf(() => new MissionStore({ root, dir: '../outside' })), 'MISSION_DIR_OUTSIDE_ROOT');
  } finally {
    clean(root);
  }
});

test('mission transitions are controlled, including blocked and clinical completion', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-flow-1', title: 'Cycle de vie', objective: 'Contrôler les transitions.' });
    assert.equal(codeOf(() => store.transition('m-flow-1', 'completed')), 'MISSION_TRANSITION_INVALID');
    store.transition('m-flow-1', 'planned');
    store.transition('m-flow-1', 'in_progress');
    store.transition('m-flow-1', 'blocked');
    assert.equal(codeOf(() => store.transition('m-flow-1', 'completed')), 'MISSION_BLOCKED_COMPLETION');
    store.transition('m-flow-1', 'in_progress');
    store.transition('m-flow-1', 'review');
    store.transition('m-flow-1', 'completed');
    assert.equal(store.get('m-flow-1').status, 'completed');

    const clinical = storeAt(root);
    clinical.create({ id: 'm-clinic-1', title: 'Mission clinique', objective: 'Validation humaine.', requiresHumanValidation: true });
    clinical.transition('m-clinic-1', 'planned');
    clinical.transition('m-clinic-1', 'in_progress');
    clinical.transition('m-clinic-1', 'review');
    assert.equal(codeOf(() => clinical.transition('m-clinic-1', 'completed')), 'MISSION_HUMAN_VALIDATION_REQUIRED');
    const done = clinical.transition('m-clinic-1', 'completed', { override: true, note: 'Revue humaine réalisée hors outil le 2026-12-09.' });
    assert.equal(done.status, 'completed');
    assert.equal(done.humanValidation.status, 'overridden');
    assert.equal(done.events.some(item => item.type === 'validation_derogation'), true);
  } finally {
    clean(root);
  }
});

test('tasks enforce dependencies, results, evidence and transitions', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-task-1', title: 'Tâches', objective: 'Suivre le plan.' });
    staffed(store, 'm-task-1');

    const first = store.addTask('m-task-1', { title: 'Auditer le corpus', acceptance: ['rapport écrit'] });
    const second = store.addTask('m-task-1', { title: 'Corriger les fiches', dependsOn: [first.task.id] });
    assert.equal(first.task.status, 'pending');
    assert.equal(second.task.dependsOn.length, 1);

    assert.equal(codeOf(() => store.updateTask('m-task-1', first.task.id, { status: 'done' })), 'MISSION_TASK_TRANSITION_INVALID');
    store.updateTask('m-task-1', first.task.id, { status: 'assigned' });
    store.updateTask('m-task-1', first.task.id, { status: 'in_progress' });
    assert.equal(codeOf(() => store.updateTask('m-task-1', first.task.id, { status: 'done' })), 'MISSION_TASK_RESULT_REQUIRED');

    store.updateTask('m-task-1', first.task.id, { result: 'Audit terminé.' });
    assert.equal(codeOf(() => store.updateTask('m-task-1', first.task.id, { status: 'done' })), 'MISSION_TASK_EVIDENCE_REQUIRED');
    store.updateTask('m-task-1', first.task.id, { evidence: ['docs/AUDIT.md'] });
    store.updateTask('m-task-1', first.task.id, { status: 'done' });

    const mission = store.get('m-task-1');
    assert.equal(mission.tasks[0].status, 'done');
    store.updateTask('m-task-1', second.task.id, { status: 'assigned' });
    store.updateTask('m-task-1', second.task.id, { status: 'in_progress' });
    store.updateTask('m-task-1', second.task.id, { status: 'blocked' });
    store.updateTask('m-task-1', second.task.id, { status: 'in_progress' });
    assert.equal(codeOf(() => store.updateTask('m-task-1', second.task.id, { status: 'done' })), 'MISSION_TASK_RESULT_REQUIRED');
  } finally {
    clean(root);
  }
});

test('a dependency that is not done blocks the next task', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-dep-1', title: 'Dépendances', objective: 'Refuser tôt.' });
    staffed(store, 'm-dep-1');
    const first = store.addTask('m-dep-1', { title: 'Préparer' });
    const second = store.addTask('m-dep-1', { title: 'Publier', dependsOn: [first.task.id] });
    store.updateTask('m-dep-1', second.task.id, { status: 'assigned' });
    assert.equal(codeOf(() => store.updateTask('m-dep-1', second.task.id, { status: 'in_progress' })), 'MISSION_DEPENDENCY_OPEN');
    assert.equal(codeOf(() => store.addTask('m-dep-1', { title: 'Orpheline', dependsOn: ['t-999'] })), 'MISSION_DEPENDENCY_UNKNOWN');
  } finally {
    clean(root);
  }
});

test('delegations are recorded, bounded and never invented', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-deleg-1', title: 'Délégations', objective: 'Tracer les agents.' });
    staffed(store, 'm-deleg-1');

    const planned = store.recordDelegation('m-deleg-1', { target: 'qa', objective: 'Auditer la fiche asthme.' });
    assert.equal(planned.delegation.status, 'planned');
    assert.equal(planned.delegation.childId, null);

    const done = store.recordDelegation('m-deleg-1', {
      target: 'dev',
      objective: 'Corriger le calcul du score.',
      childId: 'medical-dev-ab12cd34',
      verdict: 'PASS',
      summary: 'Score corrigé et testé.',
      evidence: ['tests/score.test.ts', 'exit 0'],
    });
    assert.equal(done.delegation.status, 'completed');
    assert.equal(done.delegation.verdict, 'PASS');

    assert.equal(codeOf(() => store.recordDelegation('m-deleg-1', { target: 'business', objective: 'Prioriser.', childId: 'x1', verdict: 'PASS', summary: 'ok' })), 'MISSION_DELEGATION_NOT_ROUTABLE');
    assert.equal(codeOf(() => store.recordDelegation('m-deleg-1', { target: 'hacker', objective: 'Test.' })), 'MISSION_DELEGATION_TARGET_INVALID');
    assert.equal(codeOf(() => store.recordDelegation('m-deleg-1', { target: 'qa', objective: 'Audit.', childId: 'abc12345' })), 'MISSION_DELEGATION_VERDICT_INVALID');

    for (let index = 0; index < 2; index++) {
      store.recordDelegation('m-deleg-1', { target: 'content', objective: 'Rédiger la fiche ' + index + '.' });
    }
    assert.equal(codeOf(() => store.recordDelegation('m-deleg-1', { target: 'content', objective: 'Une de trop.' })), 'MISSION_DELEGATION_LIMIT');
  } finally {
    clean(root);
  }
});

test('resume returns blockers and next actions without replaying the whole history', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-resume-1', title: 'Reprise', objective: 'Retrouver le fil.' });
    store.transition('m-resume-1', 'planned');
    store.transition('m-resume-1', 'in_progress');
    const task = store.addTask('m-resume-1', { title: 'Écrire le rapport' });
    store.updateTask('m-resume-1', task.task.id, { status: 'assigned' });
    store.updateTask('m-resume-1', task.task.id, { status: 'in_progress' });
    store.updateTask('m-resume-1', task.task.id, { status: 'blocked' });

    const resumed = store.resume('m-resume-1');
    assert.equal(resumed.mission.id, 'm-resume-1');
    assert.equal(resumed.activeTasks.length, 1);
    assert.equal(resumed.blockers.some(item => item.includes(task.task.id)), true);
    assert.equal(resumed.nextActions.length > 0, true);
    assert.equal(resumed.lastEvents.length <= 8, true);
  } finally {
    clean(root);
  }
});

test('the report is computed from persisted state and keeps the four states distinct', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-report-1', title: 'Rapport', objective: 'Produire un rapport vérifiable.' });
    store.transition('m-report-1', 'planned');
    store.transition('m-report-1', 'in_progress');
    const task = store.addTask('m-report-1', { title: 'Livrer', acceptance: ['test vert'] });
    store.updateTask('m-report-1', task.task.id, { status: 'assigned' });
    store.updateTask('m-report-1', task.task.id, { status: 'in_progress' });
    store.updateTask('m-report-1', task.task.id, { result: 'Livré.' });
    assert.equal(codeOf(() => store.updateTask('m-report-1', task.task.id, { status: 'done' })), 'MISSION_TASK_EVIDENCE_REQUIRED');
    store.updateTask('m-report-1', task.task.id, { evidence: ['npm test: 34/34'] });
    store.updateTask('m-report-1', task.task.id, { status: 'done' });

    const partial = store.report('m-report-1');
    assert.equal(partial.verdict, 'PARTIAL');
    assert.equal(partial.states.publicationAllowed, false);
    assert.equal(partial.states.technicalDone, true);
    assert.equal(partial.states.qaPassed, false);

    store.transition('m-report-1', 'review');
    store.transition('m-report-1', 'completed');
    const final = store.report('m-report-1', { verdict: undefined });
    assert.equal(final.verdict, 'PASS');
    assert.equal(fs.existsSync(path.join(root, final.reportFile)), true);
    assert.match(final.markdown, /## États distincts/);
    assert.match(final.markdown, /Publication autorisée : non/);
  } finally {
    clean(root);
  }
});

test('the dashboard aggregates missions without exposing full documents', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-dash-1', title: 'Active', objective: 'Suivre.' });
    store.transition('m-dash-1', 'planned');
    store.transition('m-dash-1', 'in_progress');
    store.create({ id: 'm-dash-2', title: 'Bloquée', objective: 'Débloquer.' });
    store.transition('m-dash-2', 'planned');
    store.transition('m-dash-2', 'in_progress');
    store.transition('m-dash-2', 'blocked');
    const dashboard = store.dashboard();
    assert.equal(dashboard.counts.total, 2);
    assert.equal(dashboard.counts.blocked, 1);
    assert.equal(dashboard.blocked.includes('m-dash-2'), true);
  } finally {
    clean(root);
  }
});

test('mission tools are exposed by the plugin and persist through a fake host', async () => {
  const root = tempRoot();
  const previous = process.cwd();
  try {
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(root, 'private/content/pathologies'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs/STANDARD-FICHES-COMPLET.md'), '# Standard', 'utf8');

    const definitions = [];
    const fakeCtx = {
      tools: { register(definition) { definitions.push(definition); } },
      effect(fn) { fn(); return () => {}; },
      get() { return undefined; },
      on() {},
    };
    const { apply } = await import('../index.js');
    apply(fakeCtx, { workspaceRoot: root, contentDirs: ['private/content/pathologies'], audit: { enabled: false } });

    const byName = Object.fromEntries(definitions.map(item => [item.name, item]));
    for (const name of ['medical_mission_create', 'medical_mission_list', 'medical_mission_get', 'medical_mission_update',
      'medical_mission_transition', 'medical_task_create', 'medical_task_update', 'medical_mission_delegate',
      'medical_mission_resume', 'medical_mission_report']) {
      assert.equal(typeof byName[name]?.execute, 'function', name);
    }

    const exec = { agent: { id: 'agent-test' } };
    const created = await byName.medical_mission_create.execute({
      id: 'm-tool-1', title: 'Mission outillée', objective: 'Passer par l\'API.', acceptance: ['état persisté'],
    }, exec);
    assert.equal(created.mission.status, 'draft');

    const listed = await byName.medical_mission_list.execute({ dashboard: true }, exec);
    assert.equal(listed.counts.total, 1);

    await byName.medical_mission_transition.execute({ id: 'm-tool-1', status: 'planned' }, exec);
    await byName.medical_mission_transition.execute({ id: 'm-tool-1', status: 'in_progress' }, exec);
    const task = await byName.medical_task_create.execute({ mission: 'm-tool-1', title: 'Vérifier la persistance' }, exec);
    await byName.medical_task_update.execute({ mission: 'm-tool-1', task: task.task.id, status: 'assigned' }, exec);
    await byName.medical_task_update.execute({ mission: 'm-tool-1', task: task.task.id, status: 'in_progress' }, exec);
    await byName.medical_task_update.execute({ mission: 'm-tool-1', task: task.task.id, result: 'Persistance vérifiée.' }, exec);
    await byName.medical_task_update.execute({ mission: 'm-tool-1', task: task.task.id, status: 'done' }, exec);

    const resumed = await byName.medical_mission_resume.execute({ id: 'm-tool-1' }, exec);
    assert.equal(resumed.mission.tasks.done, 1);

    const report = await byName.medical_mission_report.execute({ id: 'm-tool-1' }, exec);
    assert.equal(report.verdict, 'PARTIAL');
    assert.equal(report.states.publicationAllowed, false);

    const reopened = new MissionStore({ root });
    assert.equal(reopened.get('m-tool-1').tasks[0].status, 'done');
    assert.equal(process.cwd(), previous);
  } finally {
    clean(root);
  }
});

test('the Hub guard allows mission tools and bounds write to its tooling scopes, still refusing shell', () => {
  const root = tempRoot();
  try {
    for (const dir of ['docs', 'scripts', 'private/content/pathologies', 'private/content/signes', 'src', 'server', 'tests']) {
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    }
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const name of ['medical_mission_create', 'medical_mission_list', 'medical_mission_get', 'medical_mission_update',
      'medical_mission_transition', 'medical_task_create', 'medical_task_update', 'medical_mission_delegate',
      'medical_mission_resume', 'medical_mission_report']) {
      assert.equal(hub.decide({ name, arguments: {} }), undefined, name);
    }
    // Write/edit/delete are bounded to dsh-plugins/, scripts/, docs/ and package.json.
    assert.equal(hub.decide({ name: 'write', arguments: { file_path: 'docs/x.md', content: 'x' } }), undefined);
    assert.equal(hub.decide({ name: 'write', arguments: { file_path: 'src/app.ts', content: 'x' } }).info.code, 'WRITE_OUTSIDE_CONTENT');
    for (const name of ['bash', 'pwsh', 'terminal_open']) {
      assert.equal(hub.decide({ name, arguments: {} }).info.code, 'TOOL_NOT_ALLOWED', name);
    }
    for (const mode of ['qa', 'content', 'dev', 'git', 'readonly', 'business']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide({ name: 'medical_mission_create', arguments: {} }).info.code, 'TOOL_NOT_ALLOWED', mode);
    }
  } finally {
    clean(root);
  }
});

test('mission tools are registered exactly once in the hub preset composition', () => {
  const doc = yaml.load(fs.readFileSync(path.join(packageDir, 'cordis.patch.yml'), 'utf8'));
  const hub = doc[0].insert.find(row => row.id === 'preset-medical-hub');
  const tools = hub.config.plugins.find(plugin => plugin.id === 'medical-tools');
  assert.ok(tools, 'medical-tools is mounted');
  // The tools module registers through the single medical-tools row: no second mount.
  const mounts = hub.config.plugins.filter(plugin => plugin.name === '@local/dsh-medical-studio');
  assert.equal(mounts.length, 1);
});

// CASE A — a mission with blockers must report them (dependency + planned delegation).
test('CASE A: the report lists dependency and delegation blockers', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-case-a', title: 'Blocages', objective: 'Voir les blocages.' });
    store.transition('m-case-a', 'planned');
    store.transition('m-case-a', 'in_progress');
    const t1 = store.addTask('m-case-a', { title: 'Auditer', acceptance: ['verdict rendu'] });
    store.updateTask('m-case-a', t1.task.id, { status: 'assigned' });
    store.updateTask('m-case-a', t1.task.id, { status: 'in_progress' });
    store.updateTask('m-case-a', t1.task.id, { status: 'review' });
    const t2 = store.addTask('m-case-a', { title: 'Corriger', dependsOn: [t1.task.id] });
    store.updateTask('m-case-a', t2.task.id, { status: 'assigned' });
    store.recordDelegation('m-case-a', { target: 'qa', objective: 'Auditer la fiche asthme.' });

    const report = store.report('m-case-a');
    const codes = report.blockers.map(item => item.code).sort();
    assert.deepEqual(codes, ['DELEGATION_PENDING', 'TASK_DEPENDENCY_OPEN']);
    assert.match(report.markdown, /t-002 waits for dependencies: t-001/);
    assert.match(report.markdown, /delegation pending result: d-001/);
    assert.equal(report.markdown.includes('aucun blocage enregistré'), false);

    // Same source of truth as resume: no divergence between the two surfaces.
    const resumed = store.resume('m-case-a');
    assert.deepEqual([...resumed.blockers].sort(), report.blockers.map(item => item.message).sort());
  } finally {
    clean(root);
  }
});

// CASE B — a clean mission reports no blocker.
test('CASE B: a mission without blockers says so explicitly', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-case-b', title: 'Sans blocage', objective: 'Rapport propre.' });
    store.transition('m-case-b', 'planned');
    store.transition('m-case-b', 'in_progress');
    const task = store.addTask('m-case-b', { title: 'Livrer' });
    store.updateTask('m-case-b', task.task.id, { status: 'assigned' });
    store.updateTask('m-case-b', task.task.id, { status: 'in_progress' });
    store.updateTask('m-case-b', task.task.id, { result: 'Livré.' });
    store.updateTask('m-case-b', task.task.id, { status: 'done' });
    const report = store.report('m-case-b');
    assert.deepEqual(report.blockers, []);
    assert.match(report.markdown, /aucun blocage enregistré/);
  } finally {
    clean(root);
  }
});

// CASE C — dependencies are printed on the task line.
test('CASE C: the report shows t-002 → t-001', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-case-c', title: 'Dépendances', objective: 'Voir le graphe.' });
    store.transition('m-case-c', 'planned');
    store.transition('m-case-c', 'in_progress');
    const t1 = store.addTask('m-case-c', { title: 'Préparer', acceptance: ['preuve fournie'] });
    const t2 = store.addTask('m-case-c', { title: 'Publier', dependsOn: [t1.task.id] });
    const report = store.report('m-case-c');
    assert.match(report.markdown, /- \[pending\] t-002 — Publier/);
    assert.match(report.markdown, /- dépendances : t-001/);
    assert.match(report.markdown, /- \[pending\] t-001 — Préparer[\s\S]*- critères : preuve fournie/);
  } finally {
    clean(root);
  }
});

// CASE D — pending human validation is not an approval, and a derogation is not a review.
test('CASE D: human validation stays distinct from an administrative derogation', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-case-d', title: 'Validation clinique', objective: 'Jamais auto-approuvée.', requiresHumanValidation: true });
    store.transition('m-case-d', 'planned');
    store.transition('m-case-d', 'in_progress');
    const task = store.addTask('m-case-d', { title: 'Préparer la fiche' });
    store.updateTask('m-case-d', task.task.id, { status: 'assigned' });
    store.updateTask('m-case-d', task.task.id, { status: 'in_progress' });
    store.updateTask('m-case-d', task.task.id, { result: 'Brouillon prêt.' });
    store.updateTask('m-case-d', task.task.id, { status: 'done' });

    const pending = store.report('m-case-d');
    assert.equal(pending.states.humanApproved, false);
    assert.equal(pending.states.humanValidationStatus, 'pending');
    assert.equal(pending.states.publicationAllowed, false);
    assert.match(pending.markdown, /Validation médicale humaine : pending/);
    const before = store.get('m-case-d');
    assert.equal(before.humanValidation.reviewer, null);
    assert.equal(before.humanValidation.decidedAt, null);
    assert.equal(before.humanValidation.status, 'pending');

    store.transition('m-case-d', 'review');
    store.transition('m-case-d', 'completed', { override: true, note: 'Dérogation administrative documentée.' });
    const after = store.report('m-case-d');
    assert.equal(after.states.humanApproved, false);
    assert.equal(after.states.humanValidationStatus, 'overridden');
    assert.equal(after.states.publicationAllowed, false);
    assert.equal(after.markdown.includes('Validation médicale humaine : approuvée'), false);
    assert.match(after.markdown, /dérogation de validation enregistrée/);
  } finally {
    clean(root);
  }
});

test('pm, git and release accept completed delegations; business stays advisory', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-route-1', title: 'Routage', objective: 'Vérifier les cibles.' });
    staffed(store, 'm-route-1');
    for (const target of ['pm', 'git', 'release']) {
      const recorded = store.recordDelegation('m-route-1', {
        target,
        objective: 'Produis un rapport vérifiable pour la mission.',
        childId: 'medical-' + target + '-abc12345',
        verdict: 'PASS',
        summary: 'Rapport rendu avec preuves.',
        evidence: ['docs/MISSIONS-HUB.md'],
      });
      assert.equal(recorded.delegation.status, 'completed', target);
      assert.equal(recorded.delegation.delegable, true, target);
    }
    assert.equal(codeOf(() => store.recordDelegation('m-route-1', {
      target: 'business', objective: 'Analyse commerciale.', childId: 'biz-12345678', verdict: 'PASS', summary: 'ok',
    })), 'MISSION_DELEGATION_NOT_ROUTABLE');
  } finally {
    clean(root);
  }
});

test('legacy missions expose not-required without rewriting the stored status', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-legacy-val', title: 'Ancienne validation', objective: 'Compatibilité.' });
    const file = path.join(root, '.dsh-medical-audit/missions/m-legacy-val.json');
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    doc.humanValidation = { required: false, status: 'pending', reviewer: null, decidedAt: null, note: '' };
    fs.writeFileSync(file, JSON.stringify(doc, null, 2));

    const reopened = storeAt(root);
    const view = reopened.get('m-legacy-val');
    assert.equal(view.humanValidation.status, 'not-required');
    assert.equal(view.humanValidation.required, false);
    const resumed = reopened.resume('m-legacy-val');
    assert.equal(resumed.humanValidation.status, 'not-required');
    const report = reopened.report('m-legacy-val');
    assert.equal(report.states.humanValidationStatus, 'not-required');

    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(raw.humanValidation.status, 'pending', 'the stored legacy value is not rewritten by reads');
  } finally {
    clean(root);
  }
});

test('the dashboard counts tasks and lists missions awaiting human validation', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-dash-tasks', title: 'Tableau', objective: 'Compter.', requiresHumanValidation: true });
    store.transition('m-dash-tasks', 'planned');
    store.transition('m-dash-tasks', 'in_progress');
    const pending = store.addTask('m-dash-tasks', { title: 'En attente' });
    const running = store.addTask('m-dash-tasks', { title: 'En cours' });
    const finished = store.addTask('m-dash-tasks', { title: 'Terminée' });
    store.updateTask('m-dash-tasks', running.task.id, { status: 'assigned' });
    store.updateTask('m-dash-tasks', running.task.id, { status: 'in_progress' });
    store.updateTask('m-dash-tasks', finished.task.id, { status: 'assigned' });
    store.updateTask('m-dash-tasks', finished.task.id, { status: 'in_progress' });
    store.updateTask('m-dash-tasks', finished.task.id, { result: 'Fait.' });
    store.updateTask('m-dash-tasks', finished.task.id, { status: 'done' });
    const dashboard = store.dashboard();
    assert.equal(dashboard.tasks.pending, 1);
    assert.equal(dashboard.tasks.in_progress, 1);
    assert.equal(dashboard.tasks.done, 1);
    assert.deepEqual(dashboard.awaitingHumanValidation, ['m-dash-tasks']);
    assert.equal(pending.task.status, 'pending');
  } finally {
    clean(root);
  }
});

test('completion requires every task closed and every delegation recorded', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-close-1', title: 'Clôture', objective: 'Ne pas mentir.' });
    store.transition('m-close-1', 'planned');
    store.transition('m-close-1', 'in_progress');
    const task = store.addTask('m-close-1', { title: 'Terminer le travail' });
    store.transition('m-close-1', 'review');
    assert.equal(codeOf(() => store.transition('m-close-1', 'completed')), 'MISSION_INCOMPLETE_TASKS');

    store.updateTask('m-close-1', task.task.id, { status: 'assigned' });
    store.updateTask('m-close-1', task.task.id, { status: 'in_progress' });
    store.updateTask('m-close-1', task.task.id, { result: 'Fait.' });
    store.updateTask('m-close-1', task.task.id, { status: 'done' });
    const planned = store.recordDelegation('m-close-1', { target: 'qa', objective: 'Auditer le résultat.' });
    assert.equal(codeOf(() => store.transition('m-close-1', 'completed')), 'MISSION_DELEGATION_PENDING_COMPLETION');

    assert.equal(codeOf(() => store.recordDelegation('m-close-1', {
      delegationId: 'd-999', target: 'qa', objective: 'Auditer le résultat.',
      childId: 'medical-qa-abc12345', verdict: 'PASS', summary: 'PASS avec preuves.',
    })), 'MISSION_DELEGATION_NOT_FOUND');
    store.recordDelegation('m-close-1', {
      delegationId: planned.delegation.id, target: 'qa', objective: 'Auditer le résultat.',
      childId: 'medical-qa-abc12345', verdict: 'PASS', summary: 'PASS avec preuves.',
    });
    assert.equal(store.transition('m-close-1', 'completed').status, 'completed');
  } finally {
    clean(root);
  }
});

test('resume lists tasks that are ready to start', () => {
  const root = tempRoot();
  try {
    const store = storeAt(root);
    store.create({ id: 'm-ready-1', title: 'Prêtes', objective: 'Ordonner.' });
    store.transition('m-ready-1', 'planned');
    store.transition('m-ready-1', 'in_progress');
    const first = store.addTask('m-ready-1', { title: 'Préparer' });
    const second = store.addTask('m-ready-1', { title: 'Publier', dependsOn: [first.task.id] });
    let resumed = store.resume('m-ready-1');
    assert.equal(resumed.readyTasks.some(item => item.id === first.task.id), true);
    assert.equal(resumed.readyTasks.some(item => item.id === second.task.id), false);

    store.updateTask('m-ready-1', first.task.id, { status: 'assigned' });
    store.updateTask('m-ready-1', first.task.id, { status: 'in_progress' });
    store.updateTask('m-ready-1', first.task.id, { result: 'Prêt.' });
    store.updateTask('m-ready-1', first.task.id, { status: 'done' });
    resumed = store.resume('m-ready-1');
    assert.equal(resumed.readyTasks.some(item => item.id === second.task.id), true);
  } finally {
    clean(root);
  }
});
