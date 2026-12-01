import assert from 'node:assert/strict';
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
    assert.equal(calls.length, 1);
    const spec = calls[0];
    assert.equal(spec.agentPreset, 'medical-qa');
    assert.equal(spec.maxDepth, 1);
    assert.equal(spec.delivery, 'parent');
    assert.equal(spec.cwd, root);
    assert.match(spec.name, /^medical-qa-[a-f0-9]{8}$/);
    assert.match(spec.prompt[0].text, /Audit private\/content\/pathologies\/paludisme\.json/);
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

test('medical_delegate rejects an unknown target and a too-short task', async () => {
  const root = makeRepo();
  try {
    const { subagents } = delegateHarness();
    const tools = buildTools(root, { subagents });
    await assert.rejects(tools.medical_delegate.execute({ target: 'standard', task: 'Do something useful.' }, exec), /content or qa/);
    await assert.rejects(tools.medical_delegate.execute({ target: 'qa', task: 'short' }, exec), /too short/);
  } finally {
    cleanRepo(root);
  }
});
