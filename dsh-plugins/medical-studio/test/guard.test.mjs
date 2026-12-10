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

test('medical_dev_run is bounded by mode: only Dev and the Hub reach the typecheck', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'content-check' })), undefined);
    // The Hub commits code, so it must be able to verify types. The command
    // rewrites src/routeTree.gen.ts; the following commit declares it.
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'typecheck' })), undefined);
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'lint' })), undefined);
    assert.equal(hub.decide(exec('medical_dev_run', { command: 'test' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');

    const qa = buildGuard({ mode: 'qa', allowedRoot: root });
    assert.equal(qa.decide(exec('medical_dev_run', { command: 'content-check' })), undefined);
    assert.equal(qa.decide(exec('medical_dev_run', { command: 'lint' })), undefined);
    assert.equal(qa.decide(exec('medical_dev_run', { command: 'typecheck' })).info.code, 'DEV_COMMAND_NOT_ALLOWED');

    const dev = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(dev.decide(exec('medical_dev_run', { command: 'typecheck' })), undefined);
    assert.equal(dev.decide(exec('medical_dev_run', { command: 'lint' })), undefined);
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

test('the dashboard is read-only for every preset that mounts medical tools', () => {
  const root = makeRepo();
  try {
    for (const mode of ['hub', 'qa', 'readonly', 'content', 'git']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('medical_hub_status', {})), undefined, mode);
    }
    // Dev mounts no medical-tools plugin, and Business has its own allow-list.
    for (const mode of ['dev', 'business']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('medical_hub_status', {})).info.code, 'TOOL_NOT_ALLOWED', mode);
    }
  } finally {
    cleanRepo(root);
  }
});

test('git actions are bounded by mode and never expose a shell', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const action of ['status', 'diff', 'log', 'checks', 'sync', 'branch', 'commit', 'push', 'pr', 'merge']) {
      assert.equal(hub.decide(exec('medical_git', { action })), undefined, action);
    }
    assert.equal(hub.decide(exec('medical_git', { action: 'shell' })).info.code, 'GIT_ACTION_NOT_ALLOWED');
    assert.equal(hub.decide(exec('medical_git', { action: 'commit', paths: ['../outside'] })).info.code, 'GIT_PATH_INVALID');

    // The Git preset reviews real diffs and CI status, but never becomes a
    // second committer and never mutates refs.
    const git = buildGuard({ mode: 'git', allowedRoot: root });
    for (const action of ['status', 'diff', 'log', 'checks']) {
      assert.equal(git.decide(exec('medical_git', { action })), undefined, action);
    }
    for (const action of ['sync', 'branch', 'commit', 'push', 'pr', 'merge']) {
      assert.equal(git.decide(exec('medical_git', { action })).info.code, 'GIT_ACTION_NOT_ALLOWED', action);
    }

    for (const mode of ['qa', 'content', 'dev', 'readonly', 'business']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('medical_git', { action: 'status' })).info.code, 'TOOL_NOT_ALLOWED', mode);
    }

    // No preset gains a generic shell or terminal next to Git.
    for (const name of ['bash', 'pwsh', 'terminal', 'shell']) {
      assert.equal(hub.decide(exec(name, {})).info.code, 'TOOL_NOT_ALLOWED', name);
    }
  } finally {
    cleanRepo(root);
  }
});

test('scoped tests are hub/dev only and refuse a glob or a directory', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(hub.decide(exec('medical_test_run', { paths: ['tests/app.test.ts'] })), undefined);
    assert.equal(hub.decide(exec('medical_test_run', { paths: ['tests/*.test.ts'] })).info.code, 'TEST_PATH_OUTSIDE_SCOPE');
    assert.equal(hub.decide(exec('medical_test_run', { paths: ['tests'] })).info.code, 'TEST_PATH_NOT_TEST');
    assert.equal(hub.decide(exec('medical_test_run', { paths: ['docs/app.test.ts'] })).info.code, 'TEST_PATH_OUTSIDE_SCOPE');
    assert.equal(hub.decide(exec('medical_test_run', { paths: Array.from({ length: 11 }, (_, i) => 'tests/' + i + '.test.ts') })).info.code, 'TEST_PATHS_TOO_MANY');

    const dev = buildGuard({ mode: 'dev', allowedRoot: root });
    assert.equal(dev.decide(exec('medical_test_run', { paths: ['tests/app.test.ts'] })), undefined);

    for (const mode of ['qa', 'content', 'readonly', 'business', 'git']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('medical_test_run', { paths: ['tests/app.test.ts'] })).info.code, 'TOOL_NOT_ALLOWED', mode);
    }
  } finally {
    cleanRepo(root);
  }
});

test('the local library and merge tools are hub-only', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    assert.equal(hub.decide(exec('medical_library_search', { query: 'eclampsie' })), undefined);
    assert.equal(hub.decide(exec('medical_library_open', { file: 'a.pdf', page: 1 })), undefined);
    assert.equal(hub.decide(exec('medical_preview_check', { port: 8080, path: '/' })), undefined);
    for (const mode of ['qa', 'content', 'dev', 'readonly', 'business', 'git']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('medical_library_search', { query: 'eclampsie' })).info.code, 'TOOL_NOT_ALLOWED', mode);
      assert.equal(guard.decide(exec('medical_library_open', { file: 'a.pdf', page: 1 })).info.code, 'TOOL_NOT_ALLOWED', mode);
      assert.equal(guard.decide(exec('medical_preview_check', { port: 8080, path: '/' })).info.code, 'TOOL_NOT_ALLOWED', mode);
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

test('the Hub loads only the seven project skills', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const name of [
      'soap-note-structurer',
      'health-literacy-reviewer',
      'learning-objectives-designer',
      'mindmap',
      'flashcard-generator',
      'web-design-guidelines',
      'vercel-composition-patterns',
    ]) {
      assert.equal(hub.decide(exec('skill', { name })), undefined, name);
    }
    for (const args of [
      { name: 'rust-testing' },
      { name: 'swiftui-patterns' },
      { name: 'hipaa-compliance' },
      { name: 'x-api' },
      { name: '' },
      {},
      { name: 42 },
      { name: null },
      { name: 'health-literacy-reviewer ' },
      { name: 'Health-Literacy-Reviewer' },
      { name: 'health-literacy' },
    ]) {
      assert.equal(hub.decide(exec('skill', args)).info.code, 'SKILL_NOT_ALLOWED', JSON.stringify(args));
    }
    for (const mode of ['qa', 'content', 'dev', 'git', 'readonly', 'business']) {
      const guard = buildGuard({ mode, allowedRoot: root });
      assert.equal(guard.decide(exec('skill', { name: 'mindmap' })).info.code, 'TOOL_NOT_ALLOWED', mode);
    }
  } finally {
    cleanRepo(root);
  }
});

test('medical-hub keeps its business tools and its denials', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    const allowed = [
      ['medical_hub_status', {}],
      ['medical_delegate', { target: 'qa', task: 'Audit private/content/pathologies/paludisme.json.' }],
      ['medical_content_inventory', {}],
      ['medical_content_validate', {}],
      ['medical_publish_gate', {}],
      ['medical_security_scan', {}],
      ['medical_audit_read', {}],
      ['medical_git', { action: 'status' }],
      ['medical_test_run', { paths: ['tests/app.test.ts'] }],
      ['medical_dev_run', { command: 'content-check' }],
      ['medical_library_search', { query: 'eclampsie' }],
      ['medical_library_open', { file: 'a.pdf', page: 1 }],
    ];
    for (const [name, args] of allowed) assert.equal(hub.decide(exec(name, args)), undefined, name);
    for (const name of ['write', 'edit', 'bash', 'pwsh', 'terminal_list', 'terminal_open', 'graphify_status']) {
      assert.equal(hub.decide(exec(name, {})).info.code, 'TOOL_NOT_ALLOWED', name);
    }
  } finally {
    cleanRepo(root);
  }
});

test('read-only agents are delegable and business is refused', () => {
  const root = makeRepo();
  try {
    const hub = buildGuard({ mode: 'hub', allowedRoot: root });
    for (const target of ['content', 'qa', 'dev', 'pm', 'git', 'release']) {
      assert.equal(hub.decide(exec('medical_delegate', { target, task: 'Analyse ce dépôt et rends un rapport vérifiable.', acceptance: 'Rapport écrit avec preuves citées.' })), undefined, target);
    }
    assert.equal(hub.decide(exec('medical_delegate', { target: 'business', task: 'Analyse ce dépôt et rends un rapport.' })).info.code, 'DELEGATE_TARGET_INVALID');
    assert.equal(hub.decide(exec('medical_delegate', { target: 'standard', task: 'Analyse ce dépôt et rends un rapport.' })).info.code, 'DELEGATE_TARGET_INVALID');
  } finally {
    cleanRepo(root);
  }
});
