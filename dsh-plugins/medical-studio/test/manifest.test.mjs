import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import yaml from 'js-yaml';
import { HUB_SKILL_ALLOWLIST } from '../lib/guard-core.mjs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.resolve(here, '..');
const patchFile = path.join(packageDir, 'cordis.patch.yml');
const manifestFile = path.join(packageDir, 'package.json');

test('the bundle manifest declares version 0.7.5 and the git export', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  assert.equal(manifest.name, '@local/dsh-medical-studio');
  assert.equal(manifest.version, '0.7.5');
  assert.equal(manifest.exports['./dev'], './dev-runner.js');
  assert.equal(manifest.exports['./git'], './git-runner.js');
  assert.equal(manifest.files.includes('dev-runner.js'), true);
  assert.equal(manifest.files.includes('git-runner.js'), true);
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
});

test('the preset inventory keeps the seven existing presets and adds medical-dev', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  assert.equal(Array.isArray(doc), true);
  const rows = doc[0].insert;
  const ids = rows.map(row => row.id);
  for (const existing of [
    'preset-medical-hub',
    'preset-medical-content',
    'preset-medical-qa',
    'preset-medical-pm',
    'preset-medical-business',
    'preset-medical-git',
    'preset-medical-release',
  ]) {
    assert.equal(ids.includes(existing), true, existing);
  }
  assert.equal(ids.includes('preset-medical-dev'), true);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 8);
});

test('medical-dev has a dedicated guard, typecheck runner, and no shell/test tools', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  const row = doc[0].insert.find(item => item.id === 'preset-medical-dev');
  assert.ok(row);
  assert.equal(row.config.id, 'medical-dev');
  assert.equal(row.config.name, 'Grok Medical Dev');
  assert.equal(row.config.order, 47);

  const plugins = Object.fromEntries(row.config.plugins.map(plugin => [plugin.id, plugin]));
  assert.equal(plugins['medical-guard'].config.mode, 'dev');
  assert.equal(plugins['dev-runner'].name, '@local/dsh-medical-studio/dev');
  assert.equal(plugins['tool-fs'].config.write, true);
  assert.equal(plugins['tool-fs'].config.edit, true);
  assert.equal(plugins['tool-fs'].config.applyPatch, false);
  assert.equal(plugins['tool-fs'].config.readImage, false);

  for (const forbidden of ['tool-web', 'tool-bash', 'tool-pwsh', 'tool-terminal', 'medical-tools', 'tool-subagent']) {
    assert.equal(Object.hasOwn(plugins, forbidden), false, forbidden);
  }

  for (const protectedPath of ['src/lib/ecg', 'src/lib/auscultation', 'src/content/data', 'src/content/calculators']) {
    assert.equal(plugins['medical-guard'].config.protectedWritePrefixes.includes(protectedPath), true, protectedPath);
  }
  for (const openedPath of ['src/lib/auth', 'src/lib/security', 'src/lib/checkout', 'src/lib/cloud', 'src/server']) {
    assert.equal(plugins['medical-guard'].config.protectedWritePrefixes.includes(openedPath), false, openedPath);
    assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('src'), true);
  }
  for (const deniedRead of ['.env', '.env.local', '.dev.vars']) {
    assert.equal(plugins['medical-guard'].config.readDenyPrefixes.includes(deniedRead), true, deniedRead);
  }
  assert.equal(plugins['dev-runner'].config.allowPartialSandbox, true);
  assert.equal(plugins['medical-guard'].config.allowWebFetch, false);
  assert.equal(plugins['medical-guard'].config.allowWebSearch, false);
  assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('src'), true);
  assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('tests'), true);
  assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('private'), false);
  assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('dsh-plugins'), false);
  assert.equal(plugins['medical-guard'].config.allowedWritePrefixes.includes('server'), false);
});

test('medical-hub delegates through the fixed targets and never spawns directly', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  const row = doc[0].insert.find(item => item.id === 'preset-medical-hub');
  assert.ok(row);
  assert.equal(row.config.id, 'medical-hub');
  const plugins = Object.fromEntries(row.config.plugins.map(plugin => [plugin.id, plugin]));

  assert.equal(plugins['medical-guard'].config.mode, 'hub');
  assert.equal(plugins['medical-tools'].name, '@local/dsh-medical-studio');
  assert.equal(plugins['tool-fs'].config.read, true);
  assert.equal(plugins['tool-fs'].config.write, false);
  assert.equal(plugins['tool-fs'].config.edit, false);

  const delegation = plugins['delegation'];
  assert.ok(delegation);
  const nested = delegation.config.map(plugin => plugin.id);
  assert.equal(nested.includes('tool-subagent-control'), true);
  assert.equal(nested.includes('tool-subagent'), false);
  assert.equal(nested.includes('tool-subagent-fork'), false);

  const persona = plugins['persona'].config.prefix;
  assert.match(persona, /medical_hub_status/);
  assert.match(persona, /medical_git/);
  assert.match(persona, /target dev/);
  assert.match(persona, /Rapport final obligatoire/);
  assert.match(persona, /tests réellement lancés/);
  assert.match(persona, /Jamais main/);
});

test('the Hub and Git presets mount the bounded git runner', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  const hub = doc[0].insert.find(item => item.id === 'preset-medical-hub');
  const hubPlugins = Object.fromEntries(hub.config.plugins.map(plugin => [plugin.id, plugin]));
  assert.equal(hubPlugins['git-runner'].name, '@local/dsh-medical-studio/git');
  assert.equal(hubPlugins['git-runner'].config.workspaceRoot, hubPlugins['medical-tools'].config.workspaceRoot);

  const git = doc[0].insert.find(item => item.id === 'preset-medical-git');
  const gitPlugins = Object.fromEntries(git.config.plugins.map(plugin => [plugin.id, plugin]));
  assert.equal(gitPlugins['medical-guard'].config.mode, 'git');
  assert.equal(gitPlugins['git-runner'].name, '@local/dsh-medical-studio/git');
  assert.equal(gitPlugins['medical-guard'].config.allowedSearchPrefixes.includes('src'), true);
  assert.equal(gitPlugins['tool-fs'].config.write, false);
  assert.equal(Object.hasOwn(gitPlugins, 'verification'), false);
});

test('the Hub can verify and analyse the repository without gaining a write path', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  const row = doc[0].insert.find(item => item.id === 'preset-medical-hub');
  const plugins = Object.fromEntries(row.config.plugins.map(plugin => [plugin.id, plugin]));

  // Fixed verification command, mounted through the same runner as Dev.
  assert.equal(plugins['verification'].name, '@local/dsh-medical-studio/dev');
  assert.equal(plugins['verification'].config.workspaceRoot, plugins['medical-tools'].config.workspaceRoot);
  // A goal survives continuation rounds instead of ending at the first turn.
  assert.equal(plugins['tool-goal'].name, '@deepseek-ai/dsh-tool-goal');
  // Project analysis: search reaches the code, images can be opened.
  assert.equal(plugins['medical-guard'].config.allowedSearchPrefixes.includes('src'), true);
  assert.equal(plugins['medical-guard'].config.allowedSearchPrefixes.includes('tests'), true);
  assert.equal(plugins['tool-fs'].config.readImage, true);
  // ...and none of it opens a write path.
  assert.equal(plugins['tool-fs'].config.write, false);
  assert.equal(plugins['tool-fs'].config.edit, false);
  assert.equal(Object.hasOwn(plugins, 'tool-bash'), false);
  assert.equal(Object.hasOwn(plugins, 'tool-pwsh'), false);
  assert.equal(Object.hasOwn(plugins, 'tool-workflow'), false);
});

test('every preset root is an absolute native path, never a WSL mount', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  for (const row of doc[0].insert) {
    if (!row.id.startsWith('preset-medical-')) continue;
    for (const plugin of row.config.plugins) {
      const root = plugin.config && plugin.config.allowedRoot;
      if (typeof root !== 'string') continue;
      assert.equal(root.includes('/mnt/'), false, row.id + ' allowedRoot is a WSL path: ' + root);
      assert.equal(path.isAbsolute(root), true, row.id + ' allowedRoot is not absolute: ' + root);
    }
  }
});

test('medical-hub mounts one isolated skill registry with exactly three plugins', () => {
  const doc = yaml.load(fs.readFileSync(patchFile, 'utf8'));
  const hub = doc[0].insert.find(row => row.id === 'preset-medical-hub');
  const labels = hub.config.plugins.map(plugin => plugin.id);
  assert.equal(labels.filter(id => id === 'skills').length, 1);
  for (const flat of ['skill', 'skill-filesystem', 'tool-skill']) {
    assert.equal(labels.includes(flat), false, flat);
  }
  const group = hub.config.plugins.find(plugin => plugin.id === 'skills');
  assert.equal(group.name, 'cordis:group');
  assert.equal(group.group, true);
  assert.deepEqual(group.isolate, { skills: true });
  const nested = Object.fromEntries(group.config.map(plugin => [plugin.id, plugin]));
  assert.deepEqual(Object.keys(nested).sort(), ['skill', 'skill-filesystem', 'tool-skill']);
  assert.equal(nested.skill.name, '@deepseek-ai/dsh-skill');
  assert.equal(nested['skill-filesystem'].name, '@deepseek-ai/dsh-skill-filesystem');
  assert.equal(nested['skill-filesystem'].config.includeDefaultRoots, false);
  assert.equal(nested['skill-filesystem'].config.watch, true);
  assert.equal(nested['skill-filesystem'].config.customSkillDirs.length, 1);
  assert.match(nested['skill-filesystem'].config.customSkillDirs[0], /[\\/]\.dsh[\\/]skills$/);
  assert.equal(nested['tool-skill'].name, '@deepseek-ai/dsh-tool-skill');
  for (const row of doc[0].insert) {
    if (row.id === 'preset-medical-hub') continue;
    const ids = (row.config.plugins || []).map(plugin => plugin.id);
    for (const forbidden of ['skills', 'skill', 'skill-filesystem', 'tool-skill']) {
      assert.equal(ids.includes(forbidden), false, row.id + ':' + forbidden);
    }
  }
});

test('the Hub skill allow-list matches the project skills exactly', () => {
  const skillsDir = path.resolve(packageDir, '..', '..', '.dsh', 'skills');
  if (!fs.existsSync(skillsDir)) return; // dependency checkout without the workspace skills
  const onDisk = fs.readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && fs.existsSync(path.join(skillsDir, entry.name, 'SKILL.md')))
    .map(entry => entry.name)
    .sort();
  const allowed = [...HUB_SKILL_ALLOWLIST].sort();
  assert.deepEqual(allowed, onDisk);
});
