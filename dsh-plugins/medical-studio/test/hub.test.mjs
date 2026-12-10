import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal };

function delegateHarness() {
  const calls = [];
  const subagents = {
    async startActivation(spec) {
      calls.push(spec);
      return {
        childId: 'child-' + calls.length,
        name: spec.name,
        messageId: 'message-' + calls.length,
        result: new Promise(() => {}),
        dispose: async () => {},
      };
    },
  };
  return { calls, subagents };
}

test('medical_delegate targets the fixed QA preset with bounded options', async () => {
  const root = makeRepo();
  try {
    const { calls, subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    const result = await tools.medical_delegate.execute({
      target: 'qa',
      task: 'Audit private/content/pathologies/paludisme.json en lecture seule.',
    }, exec);
    assert.equal(result.status, 'started');
    assert.equal(result.preset, 'medical-qa');
    assert.equal(result.kind, 'review');
    assert.equal(calls.length, 1);
    const spec = calls[0];
    assert.equal(spec.agentPreset, 'medical-qa');
    assert.equal(spec.maxDepth, 1);
    assert.equal(spec.delivery, 'parent');
    assert.equal(spec.cwd, root);
    assert.match(spec.name, /^medical-qa-[a-f0-9]{8}$/);
    assert.match(spec.prompt[0].text, /Audit private\/content\/pathologies\/paludisme\.json/);
    assert.match(spec.prompt[0].text, /lecture seule/);
  } finally {
    cleanRepo(root);
  }
});

test('medical_delegate targets the fixed Content preset and caps active children', async () => {
  const root = makeRepo();
  try {
    const { calls, subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    const content = await tools.medical_delegate.execute({
      target: 'content',
      task: 'Écris une fiche de test sous private/content/pathologies/test.json.',
    }, exec);
    assert.equal(content.preset, 'medical-content');
    assert.equal(calls[0].agentPreset, 'medical-content');

    await tools.medical_delegate.execute({ target: 'qa', task: 'Audit de la fiche de test, lecture seule.' }, exec);
    await tools.medical_delegate.execute({ target: 'qa', task: 'Audit de la fiche de test, lecture seule.' }, exec);
    await assert.rejects(
      tools.medical_delegate.execute({ target: 'qa', task: 'Audit de la fiche de test, lecture seule.' }, exec),
      /3 active children/,
    );
  } finally {
    cleanRepo(root);
  }
});

test('medical_delegate targets the fixed Dev preset with acceptance and a result contract', async () => {
  const root = makeRepo();
  try {
    const { calls, subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    const result = await tools.medical_delegate.execute({
      target: 'dev',
      missionId: 'mission-42',
      task: 'Modifie tests/app.test.ts pour ajouter un cas de test.',
      acceptance: 'Le fichier tests/app.test.ts contient le nouveau cas et aucun autre fichier n’est modifié.',
      expectedPaths: ['tests/app.test.ts'],
    }, exec);

    assert.equal(result.status, 'started');
    assert.equal(result.target, 'dev');
    assert.equal(result.preset, 'medical-dev');
    assert.equal(result.kind, 'code');
    assert.equal(result.missionId, 'mission-42');
    assert.equal(result.resultContract, 'json-block');
    assert.notEqual(result.status, 'completed');
    assert.match(result.note, /wait_agent/);
    assert.deepEqual(result.expectedPaths, ['tests/app.test.ts']);

    assert.equal(calls.length, 1);
    const spec = calls[0];
    assert.equal(spec.agentPreset, 'medical-dev');
    assert.equal(spec.label, 'Développement');
    assert.equal(spec.maxDepth, 1);
    assert.equal(spec.delivery, 'parent');
    assert.equal(spec.cwd, root);
    assert.match(spec.name, /^medical-dev-[a-f0-9]{8}$/);
    assert.match(spec.prompt[0].text, /medical-dev/);
    assert.match(spec.prompt[0].text, /tests\/app\.test\.ts/);
    assert.match(spec.prompt[0].text, /Critères d’acceptation/);
    assert.match(spec.prompt[0].text, /"status":"completed/);
    assert.match(spec.prompt[0].text, /Aucun shell/);
    assert.match(spec.prompt[0].text, /medical_dev_run typecheck/);
    assert.match(spec.prompt[0].text, /Aucun commit, push, publish/);
  } finally {
    cleanRepo(root);
  }
});

test('a dev delegation can be followed by a read-only QA review delegation', async () => {
  const root = makeRepo();
  try {
    const { calls, subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    await tools.medical_delegate.execute({
      target: 'dev',
      task: 'Modifie tests/app.test.ts pour ajouter un cas de test.',
      acceptance: 'Le fichier tests/app.test.ts contient le nouveau cas et rien d’autre.',
    }, exec);
    const qa = await tools.medical_delegate.execute({
      target: 'qa',
      task: 'Relis le diff de tests/app.test.ts et rends PASS ou BLOCK en lecture seule.',
      acceptance: 'Le rapport QA cite le fichier contrôlé et ne modifie rien.',
    }, exec);
    assert.equal(qa.preset, 'medical-qa');
    assert.deepEqual(calls.map(call => call.agentPreset), ['medical-dev', 'medical-qa']);
    assert.match(calls[1].prompt[0].text, /lecture seule/);
    assert.match(calls[1].prompt[0].text, /filesChanged doit rester vide/);
  } finally {
    cleanRepo(root);
  }
});

test('medical_delegate rejects an unknown target, dev without acceptance, and a too-short task', async () => {
  const root = makeRepo();
  try {
    const { subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    await assert.rejects(
      tools.medical_delegate.execute({ target: 'standard', task: 'Do something useful.' }, exec),
      /one of content, qa, dev, pm, git, release/,
    );
    await assert.rejects(
      tools.medical_delegate.execute({ target: 'dev', task: 'Modifie tests/app.test.ts.' }, exec),
      /acceptance/i,
    );
    await assert.rejects(
      tools.medical_delegate.execute({ target: 'qa', task: 'short' }, exec),
      /task is required/,
    );
  } finally {
    cleanRepo(root);
  }
});

test('medical_delegate audits a refused child start and never reports success', async () => {
  const root = makeRepo();
  try {
    const subagents = {
      async startActivation() {
        throw new Error('DEV_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement');
      },
    };
    const tools = buildTools(root, {
      subagents,
      audit: { enabled: true, dir: '.dsh-medical-audit' },
    });
    await assert.rejects(
      tools.medical_delegate.execute({
        target: 'dev',
        missionId: 'mission-refused',
        task: 'Modifie tests/app.test.ts pour ajouter un cas de test.',
        acceptance: 'Le fichier tests/app.test.ts contient le nouveau cas et rien d’autre.',
      }, exec),
      /DEV_SANDBOX_PARTIAL/,
    );

    const auditPath = path.join(root, '.dsh-medical-audit', 'audit.jsonl');
    assert.equal(fs.existsSync(auditPath), true);
    const lines = fs.readFileSync(auditPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    const record = JSON.parse(lines.at(-1));
    assert.equal(record.tool, 'medical_delegate');
    assert.equal(record.target, 'dev');
    assert.equal(record.preset, 'medical-dev');
    assert.equal(record.kind, 'code');
    assert.equal(record.missionId, 'mission-refused');
    assert.equal(record.status, 'refused');
    assert.equal(record.errorCode, 'DEV_SANDBOX_PARTIAL');
    assert.match(record.errorMessage, /^DEV_SANDBOX_PARTIAL/);
  } finally {
    cleanRepo(root);
  }
});
