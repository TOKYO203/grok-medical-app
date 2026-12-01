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

test('read_image is confined exactly like read', () => {
  const root = makeRepo();
  try {
    const guard = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(guard.decide(exec('read_image', { file_path: '.env' })).info.code, 'PATH_SECRET');
    assert.equal(guard.decide(exec('read_image', { file_path: '../../outside.png' })).info.code.startsWith('PATH_'), true);
    assert.equal(guard.decide(exec('read_image', { file_path: 'docs/image.png' })).info.code, 'PATH_MISSING');
    // Dev has no image tool at all: the deny-list is not the only thing protecting private/.
    const dev = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(dev.decide(exec('read_image', { file_path: 'private/content/x.png' })).info.code, 'TOOL_NOT_ALLOWED');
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

test('medical_dev_run is bounded by mode: read-only presets never reach the typecheck', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'content-check' })), undefined);
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'typecheck' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'test' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');

    const qa = buildGuard({ mode: 'qa', allowedRoot: root });
    assert.equal(qa.decide(exec('medical_dev_run', { command: 'content-check' })), undefined);
    assert.equal(qa.decide(exec('medical_dev_run', { command: 'typecheck' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');

    const dev = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(dev.decide(exec('medical_dev_run', { command: 'typecheck' })), undefined);
    assert.equal(dev.decide(exec('medical_dev_run', { command: 'content-check' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');

    const content = buildGuard({ mode: 'content', allowedRoot: root });
    assert.equal(content.decide(exec('medical_dev_run', { command: 'content-check' })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('the Hub can hold a goal, no other preset can', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const name of ['create_goal', 'get_goal', 'update_goal']) {
      assert.equal(hub.decide(exec(name, {})), undefined, name);
    }
    for (const mode of ['qa', 'content', 'dev', 'readonly']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('create_goal', {})).info.code, 'TOOL_NOT_ALLOWED', mode);
    }
  } finally {
    cleanRepo(root);
  }
});

test('the Hub searches the code only when the preset grants it', () => {
  const root = makeRepo();
  try {
    const confined = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(confined.decide(exec('grep', { path: 'src' })).info.code, 'SEARCH_OUTSIDE_ALLOWED');

    const analysing = buildGuard({
      mode: 'hub',
      allowedRoot: root,
      allowedSearchPrefixes: ['docs', 'private/content', 'scripts', 'src', 'server', 'tests'],
    });
    assert.equal(analysing.decide(exec('grep', { path: 'src' })), undefined);
    assert.equal(analysing.decide(exec('grep', { path: 'server' })), undefined);
    assert.equal(analysing.decide(exec('grep', { path: 'dsh-plugins' })).info.code, 'SEARCH_OUTSIDE_ALLOWED');
    // Widening the search never widens the write path.
    assert.equal(analysing.decide(exec('write', { file_path: 'src/x.ts', content: 'x' })).info.code, 'TOOL_NOT_ALLOWED');
  } finally {
    cleanRepo(root);
  }
});

test('the fetch allow-list reaches the issuing societies but stays closed', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const url of [
      'https://www.escardio.org/Guidelines',
      'https://www.cngof.fr/recommandations',
      'https://www.sfar.org/article',
      'https://www.has-sante.fr/jcms/p_123',
    ]) {
      assert.equal(hub.decide(exec('web_fetch', { url })), undefined, url);
    }
    for (const url of [
      'https://evil.example/x',
      'https://www.em-consulte.com/article',
      'http://www.who.int/x',
    ]) {
      assert.equal(hub.decide(exec('web_fetch', { url })).info.code, 'WEB_HOST_NOT_ALLOWED', url);
    }
  } finally {
    cleanRepo(root);
  }
});
