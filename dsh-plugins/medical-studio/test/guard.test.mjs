import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGuard } from '../lib/guard-core.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

function exec(name, args) {
  return { name, arguments: args };
}

test('unknown tools are denied', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'qa', allowedRoot: root });
    const decision = guard.decide(exec('bash', { command: 'whoami' }));
    assert.equal(decision.info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('QA and hub cannot write', () => {
  const root = makeRepo();
  try {
    for (const mode of ['qa', 'hub']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      const decision = guard.decide(exec('write', { file_path: 'private/content/pathologies/x.json', content: '{}' }));
      assert.equal(decision.info.code, 'TOOL_NOT_ALLOWED');
    }
  } finally {
    cleanRepo(root);
  }
});

test('QA cannot write, edit, or apply a fiche', () => {
  const root = makeRepo();
  try {
    const qa = buildGuard({ mode: 'qa', allowedRoot: root });
    for (const name of ['write', 'edit', 'medical_apply_fiche']) {
      assert.equal(qa.decide(exec(name, {
        file_path: 'private/content/pathologies/paludisme.json',
        path: 'private/content/pathologies/paludisme.json',
        content: '{}',
        old_string: 'x',
        new_string: 'y',
        fiche: {},
      })).info.code, 'TOOL_NOT_ALLOWED', name);
    }
  } finally {
    cleanRepo(root);
  }
});

test('secret files cannot be read', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'qa', allowedRoot: root });
    const decision = guard.decide(exec('read', { file_path: '.env' }));
    assert.equal(decision.info.code, 'PATH_SECRET');
  } finally {
    cleanRepo(root);
  }
});

test('writes are restricted to JSON under private/content', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'content', allowedRoot: root });
    assert.equal(guard.decide(exec('medical_apply_fiche', { path: 'private/content/pathologies/new.json', fiche: {} })), undefined);
    assert.equal(guard.decide(exec('write', { file_path: 'private/content/pathologies/new.json', content: '{}' })).info.code, 'TOOL_NOT_ALLOWED');
    assert.equal(guard.decide(exec('medical_apply_fiche', { path: 'docs/new.json', fiche: {} })).info.code, 'WRITE_OUTSIDE_CONTENT');
    assert.equal(guard.decide(exec('medical_apply_fiche', { path: 'private/content/pathologies/new.txt', fiche: {} })).info.code, 'WRITE_EXTENSION');
    const qa = buildGuard({ mode: 'qa', allowedRoot: root });
    assert.equal(qa.decide(exec('medical_apply_fiche', { path: 'private/content/pathologies/new.json', fiche: {} })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('search is confined to docs, private/content, and scripts', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'qa', allowedRoot: root });
    assert.equal(guard.decide(exec('grep', { path: 'docs' })), undefined);
    assert.equal(guard.decide(exec('grep', { path: '.' })).info.code, 'SEARCH_OUTSIDE_ALLOWED');
    assert.equal(guard.decide(exec('glob', {})).info.code, 'SEARCH_PATH_REQUIRED');
  } finally {
    cleanRepo(root);
  }
});

test('fetch is HTTPS-only and host allow-listed', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'content', allowedRoot: root });
    assert.equal(guard.decide(exec('web_fetch', { url: 'http://www.who.int/x' })).info.code, 'WEB_HOST_NOT_ALLOWED');
    assert.equal(guard.decide(exec('web_fetch', { url: 'https://127.0.0.1/x' })).info.code, 'WEB_HOST_NOT_ALLOWED');
    assert.equal(guard.decide(exec('web_fetch', { url: 'https://www.who.int/x' })), undefined);
    assert.equal(guard.decide(exec('web_fetch', { url: 'https://evil.example/x' })).info.code, 'WEB_HOST_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('readonly and business modes stay read-only', () => {
  const root = makeRepo();
  try {
    const readonly = buildGuard({ mode: 'readonly', allowedRoot: root, allowWebFetch: false, allowWebSearch: false });
    assert.equal(readonly.decide(exec('read', { file_path: 'docs/README.md' })), undefined);
    assert.equal(readonly.decide(exec('write', { file_path: 'private/content/pathologies/x.json', content: '{}' })).info.code, 'TOOL_NOT_ALLOWED');
    assert.equal(readonly.decide(exec('bash', { command: 'whoami' })).info.code, 'TOOL_NOT_ALLOWED');

    const business = buildGuard({
      mode: 'business',
      allowedRoot: root,
      allowWebFetch: true,
      allowedFetchHosts: ['stripe.com'],
    });
    assert.equal(business.decide(exec('web_fetch', { url: 'https://stripe.com/pricing' })), undefined);
    assert.equal(business.decide(exec('web_fetch', { url: 'https://www.who.int/x' })).info.code, 'WEB_HOST_NOT_ALLOWED');
    assert.equal(business.decide(exec('medical_content_inventory', {})).info.code, 'TOOL_NOT_ALLOWED');
    assert.equal(business.decide(exec('write', { file_path: 'private/content/pathologies/x.json', content: '{}' })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('delegation is hub-only, target-bounded, and refuses direct spawn', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(hub.decide(exec('medical_delegate', { target: 'content', task: 'Write one fiche under private/content/pathologies/x.json.' })), undefined);
    assert.equal(hub.decide(exec('medical_delegate', { target: 'qa', task: 'Audit private/content/pathologies/x.json.' })), undefined);
    assert.equal(hub.decide(exec('medical_delegate', {
      target: 'dev',
      task: 'Modifie tests/app.test.ts pour ajouter un cas.',
      acceptance: 'Le fichier tests/app.test.ts contient le cas et rien d’autre.',
    })), undefined);
    assert.equal(hub.decide(exec('medical_delegate', { target: 'standard', task: 'Spawn a coding agent with shell access.' })).info.code, 'DELEGATE_TARGET_INVALID');
    assert.equal(hub.decide(exec('medical_delegate', { target: 'dev', task: 'Modifie tests/app.test.ts pour ajouter un cas.' })).info.code, 'DELEGATE_ACCEPTANCE_REQUIRED');
    assert.equal(hub.decide(exec('medical_delegate', { target: 'content', task: 'short' })).info.code, 'DELEGATE_TASK_REQUIRED');
    assert.equal(hub.decide(exec('subagent', {})).info.code, 'TOOL_NOT_ALLOWED');
    assert.equal(hub.decide(exec('subagent_fork', {})).info.code, 'TOOL_NOT_ALLOWED');
    const content = buildGuard({ mode: 'content', allowedRoot: root });
    assert.equal(content.decide(exec('medical_delegate', { target: 'content', task: 'Write one fiche under private/content/pathologies/x.json.' })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});
