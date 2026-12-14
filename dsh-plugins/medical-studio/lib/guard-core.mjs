import fs from 'node:fs';
import path from 'node:path';
import { validateDelegationInput } from './delegation.mjs';
import { GIT_ACTIONS, READONLY_GIT_ACTIONS, normalizeRelativePath } from './git-policy.mjs';
import { assertInside, isInside, isSecretPath, normalizeRoot, PathGuardError } from './paths.mjs';
import { hostAllowed } from './security.mjs';

export const MODES = ['hub', 'content', 'qa', 'readonly', 'business', 'dev', 'git'];

const COMMON_TOOLS = [
  'read',
  'read_image',
  'grep',
  'glob',
  'todo_write',
  'ask_user_question',
  'web_search',
  'web_fetch',
  'medical_content_inventory',
  'medical_content_validate',
  'medical_publish_gate',
  'medical_security_scan',
  'medical_audit_read',
  // Dashboard: read-only, and useful to every role that must prioritise or
  // audit. Only the Git actions below stay restricted.
  'medical_hub_status',
];

const MISSION_TOOLS = [
  'medical_mission_create',
  'medical_mission_list',
  'medical_mission_get',
  'medical_mission_update',
  'medical_mission_transition',
  'medical_task_create',
  'medical_task_update',
  'medical_mission_delegate',
  'medical_mission_resume',
  'medical_mission_report',
];

const HUB_TOOLS = [
  ...COMMON_TOOLS,
  // Persistent mission backlog: the Hub's own memory across sessions.
  ...MISSION_TOOLS,
  // Bounded write/edit/delete for the tooling, scripts and documentation:
  // without them every plugin or CI-contract fix waits for a human. The guard
  // below confines them to dsh-plugins/, scripts/, docs/ and package.json.
  'write',
  'edit',
  'medical_delete',
  // Dashboard and triage are shared; deciding what to delegate is not.
  'medical_delegate',
  // Managed local dev server: fixed command, PID and log, Hub only.
  'medical_dev_server',
  // Local loopback preview check: HTTP/SSR only, no browser.
  'medical_preview_check',
  // Bounded Git: status/diff/log/checks/sync/branch/commit/unstage/push/pr/merge.
  'medical_git',
  // Post-merge proof: Deploy Worker run + production health, read-only.
  'medical_deploy_verify',
  // Local library index (extracted PDFs, outside the repo): read-only, Hub only.
  'medical_library_search',
  'medical_library_open',
  // Explicit test files only; no glob, no directory, no npm.
  'medical_test_run',
  // Fixed verification command (content:check only — it writes nothing). The
  // Hub cannot reach a shell, npm, or the typecheck, which rewrites the
  // generated route tree.
  'medical_dev_run',
  // A goal lets the Hub hold one objective across continuation rounds instead
  // of losing the thread at the end of a single turn.
  'create_goal',
  'get_goal',
  'update_goal',
  // The Hub may follow and steer children, but it cannot spawn them directly:
  // medical_delegate is the only controlled creation path.
  'list_agents',
  'wait_agent',
  'send_message',
];

/** Fixed commands a read-only preset may run: they must not write to the repository. */
const READONLY_VERIFICATION_COMMANDS = ['content-check', 'lint'];
const DEV_VERIFICATION_COMMANDS = ['typecheck', 'lint'];

const BUSINESS_TOOLS = [
  'read',
  'grep',
  'glob',
  'todo_write',
  'ask_user_question',
  'web_search',
  'web_fetch',
];

const DEV_TOOLS = [
  'read',
  'grep',
  'glob',
  'todo_write',
  'ask_user_question',
  'write',
  'edit',
  'medical_dev_run',
  'medical_test_run',
];

const ALLOWED = {
  hub: HUB_TOOLS,
  qa: [...COMMON_TOOLS, 'medical_dev_run'],
  readonly: COMMON_TOOLS,
  business: BUSINESS_TOOLS,
  // The Atelier can run the corpus lint (content-check) on its own output
  // instead of reporting "not-run" on every delegated fiche.
  content: [...COMMON_TOOLS, 'medical_dev_run', 'medical_apply_fiche'],
  dev: DEV_TOOLS,
  git: [...COMMON_TOOLS, 'medical_git'],
};

const DEFAULT_WRITE_PREFIXES = ['private/content/pathologies', 'private/content/signes'];
const DEFAULT_DEV_WRITE_PREFIXES = ['src', 'tests', 'scripts'];
const DEFAULT_HUB_WRITE_PREFIXES = ['dsh-plugins', 'scripts', 'docs'];
/** Exact files writable outside the directory roots above. */
const DEFAULT_HUB_WRITE_FILES = ['package.json'];
const DEFAULT_DEV_WRITE_FILES = ['package.json'];
const DEFAULT_SEARCH_PREFIXES = ['docs', 'private/content', 'scripts', 'dsh-plugins'];
const DEFAULT_DEV_SEARCH_PREFIXES = ['src', 'scripts', 'tests', 'server', 'docs', 'dsh-plugins'];
const DEFAULT_DEV_READ_DENY = ['private', '.dsh-medical-audit', '.dsh-medical-reviews'];
const DEFAULT_DEV_PROTECTED_WRITE = [
  'src/lib/ecg',
  'src/lib/auscultation',
  'src/lib/auth',
  'src/lib/security',
  'src/lib/checkout',
  'src/lib/cloud',
  'src/server',
  'src/content/data',
  'src/content/calculators',
];
const DEFAULT_DEV_WRITE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
const DEFAULT_HUB_WRITE_EXTENSIONS = [...DEFAULT_DEV_WRITE_EXTENSIONS, '.md', '.yml', '.yaml'];

const DEFAULT_FETCH_HOSTS = [
  // Reference institutions and organisations.
  'who.int',
  'iris.who.int',
  'afro.who.int',
  'paho.org',
  'has-sante.fr',
  'sante.gouv.fr',
  'nice.org.uk',
  'pubmed.ncbi.nlm.nih.gov',
  'pmc.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'europepmc.org',
  'doi.org',
  'cochrane.org',
  'www.cochrane.org',
  'cdc.gov',
  'ecdc.europa.eu',
  'nhs.uk',
  'gov.uk',
  // Image sources whose licence must be verifiable before an image is
  // referenced: Wikimedia Commons / upload (Special:FilePath redirects).
  'wikimedia.org',
  'pasteur.fr',
  'santepubliquefrance.fr',
  'ameli.fr',
  'orpha.net',
  'vidal.fr',
  // Reference manuals where the "red flags" sections live (the corpus debt
  // RED_FLAGS needs them): MSD/Merck Manuals and Pedia-univ.
  'msdmanuals.com',
  'merckmanuals.com',
  'pedia-univ.fr',
  // Learned societies cited by the corpus. Verifying a recommendation against
  // the society that issued it is the point of the allow-list; these are the
  // issuers of the priority items (obstetrics, shock, trauma, TB, HIV).
  'escardio.org',
  'cngof.fr',
  'reseau-naissance.fr',
  'sfar.org',
  'sfmu.org',
  'splf.fr',
  'sfcardio.fr',
  'sfdermato.org',
  'sfdiabete.org',
  'sfed.org',
  'sfendocrino.org',
  'snfge.org',
  'snfmi.org',
  'sforl.org',
  'srlf.org',
  'infectiologie.com',
  'spilf.asso.fr',
  'urofrance.org',
  'uroweb.org',
  'lecofer.org',
  'ginasthma.org',
  'goldcopd.org',
  'kdigo.org',
  'idsociety.org',
  'sccm.org',
  'ispad.org',
  'cps.ca',
  'diabetes.org',
  'endocrine.org',
  'esmo.org',
  'figo.org',
  'rcog.org.uk',
  'worldgastroenterology.org',
  'malariajournal.biomedcentral.com',
  'severe-malaria-observatory.org',
  'cochranelibrary.com',
  'wanfangdata.com.cn',
];

function relativePrefix(prefix) {
  return typeof prefix === 'string' && prefix.trim() !== '' && !path.isAbsolute(prefix) && !prefix.split(/[\\/]+/).includes('..');
}

function existingDirectories(root, prefixes, label, { allowMissing = false } = {}) {
  const out = [];
  for (const prefix of prefixes) {
    if (!relativePrefix(prefix)) throw new Error(label + ' must contain relative paths only');
    const target = path.resolve(root, prefix);
    assertInside(root, target, label);
    let stats;
    try {
      stats = fs.lstatSync(target);
    } catch {
      if (allowMissing) continue;
      throw new Error(label + ' directory does not exist: ' + prefix);
    }
    if (stats.isSymbolicLink()) throw new Error(label + ' must not contain symbolic links: ' + prefix);
    if (!stats.isDirectory()) throw new Error(label + ' is not a directory: ' + prefix);
    const real = fs.realpathSync(target);
    assertInside(root, real, label);
    out.push(real);
  }
  return out;
}

function denial(reason, code) {
  return { reason, info: { name: 'medical-studio-guard', code } };
}

function isWithinPrefix(base, target) {
  const relative = path.relative(base, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

/** Case-insensitive on Windows, so SRC/LIB/ECG cannot bypass a lowercase deny. */
function isWithinAnyPrefix(prefixes, target) {
  const lowerTarget = target.toLowerCase();
  return prefixes.some(prefix => isWithinPrefix(prefix.toLowerCase(), lowerTarget));
}

function samePath(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function isWritableTarget(options, target) {
  const roots = Array.isArray(options.writeRoots) ? options.writeRoots : [];
  const files = Array.isArray(options.writeFiles) ? options.writeFiles : [];
  return roots.some(base => isInside(base, target)) || files.some(file => samePath(file, target));
}

function resolveTarget(root, value, options) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new PathGuardError(options.label + ' is required', 'PATH_REQUIRED');
  }
  const target = path.resolve(root, value);
  assertInside(root, target, options.label);
  if (isSecretPath(target)) {
    throw new PathGuardError(options.label + ' names a credential-bearing file', 'PATH_SECRET');
  }
  if (options.readDenyRoots && options.readDenyRoots.length > 0 && isWithinAnyPrefix(options.readDenyRoots, target)) {
    throw new PathGuardError(options.label + ' is outside the readable scope for this preset', 'READ_DENIED_PATH');
  }
  if (options.write) {
    if (!isWritableTarget(options, target)) {
      throw new PathGuardError(options.label + ' is outside the writable directories for this preset', 'WRITE_OUTSIDE_CONTENT');
    }
    const extensions = Array.isArray(options.extensions) && options.extensions.length > 0 ? options.extensions : ['.json'];
    if (!extensions.includes(path.extname(target).toLowerCase())) {
      throw new PathGuardError('Only ' + extensions.join(', ') + ' files may be written', 'WRITE_EXTENSION');
    }
    if (options.protectedWritePaths && options.protectedWritePaths.length > 0 && isWithinAnyPrefix(options.protectedWritePaths, target)) {
      throw new PathGuardError(options.label + ' is a protected path', 'WRITE_PROTECTED_PATH');
    }
    const parent = path.dirname(target);
    let realParent;
    try {
      realParent = fs.realpathSync(parent);
    } catch {
      throw new PathGuardError('The target directory does not exist', 'PATH_PARENT_MISSING');
    }
    assertInside(root, realParent, options.label);
    if (fs.existsSync(target)) {
      const stats = fs.lstatSync(target);
      if (stats.isSymbolicLink()) throw new PathGuardError(options.label + ' is a symbolic link', 'PATH_SYMLINK');
      if (stats.isDirectory()) throw new PathGuardError(options.label + ' is a directory', 'PATH_NOT_FILE');
      const real = fs.realpathSync(target);
      assertInside(root, real, options.label);
      if (!isWritableTarget(options, real)) {
        throw new PathGuardError(options.label + ' resolves outside the writable directories', 'WRITE_OUTSIDE_CONTENT');
      }
      if (options.protectedWritePaths && options.protectedWritePaths.length > 0 && isWithinAnyPrefix(options.protectedWritePaths, real)) {
        throw new PathGuardError(options.label + ' is a protected path', 'WRITE_PROTECTED_PATH');
      }
      return real;
    }
    return target;
  }
  let stats;
  try {
    stats = fs.lstatSync(target);
  } catch {
    throw new PathGuardError(options.label + ' does not exist', 'PATH_MISSING');
  }
  if (stats.isSymbolicLink()) throw new PathGuardError(options.label + ' is a symbolic link', 'PATH_SYMLINK');
  if (options.kind === 'file' && !stats.isFile()) {
    throw new PathGuardError(options.label + ' is not a regular file', 'PATH_NOT_FILE');
  }
  const real = fs.realpathSync(target);
  assertInside(root, real, options.label);
  if (options.readDenyRoots && options.readDenyRoots.length > 0 && isWithinAnyPrefix(options.readDenyRoots, real)) {
    throw new PathGuardError(options.label + ' is outside the readable scope for this preset', 'READ_DENIED_PATH');
  }
  if (options.protectedWritePaths && options.write && options.protectedWritePaths.length > 0 && isWithinAnyPrefix(options.protectedWritePaths, real)) {
    throw new PathGuardError(options.label + ' is a protected path', 'WRITE_PROTECTED_PATH');
  }
  return real;
}

/** Build the synchronous policy used by the preset guard. */
export function buildGuard(raw = {}) {
  const mode = raw.mode;
  if (!MODES.includes(mode)) throw new Error('medical-studio guard mode must be one of ' + MODES.join(', '));
  const root = normalizeRoot(raw.allowedRoot);
  const defaultWritePrefixes = mode === 'content'
    ? DEFAULT_WRITE_PREFIXES
    : mode === 'dev'
      ? DEFAULT_DEV_WRITE_PREFIXES
      : mode === 'hub'
        ? DEFAULT_HUB_WRITE_PREFIXES
        : [];
  const writePrefixesExplicit = Array.isArray(raw.allowedWritePrefixes) && raw.allowedWritePrefixes.length > 0;
  const writePrefixes = writePrefixesExplicit
    ? raw.allowedWritePrefixes
    : defaultWritePrefixes;
  const defaultSearchPrefixes = mode === 'dev' ? DEFAULT_DEV_SEARCH_PREFIXES : DEFAULT_SEARCH_PREFIXES;
  const searchPrefixesExplicit = Array.isArray(raw.allowedSearchPrefixes) && raw.allowedSearchPrefixes.length > 0;
  const searchPrefixes = searchPrefixesExplicit
    ? raw.allowedSearchPrefixes
    : defaultSearchPrefixes;
  const readDenyPrefixes = Array.isArray(raw.readDenyPrefixes)
    ? raw.readDenyPrefixes
    : mode === 'dev'
      ? DEFAULT_DEV_READ_DENY
      : [];
  const protectedWritePrefixes = Array.isArray(raw.protectedWritePrefixes)
    ? raw.protectedWritePrefixes
    : mode === 'dev'
      ? DEFAULT_DEV_PROTECTED_WRITE
      : [];
  const writeExtensions = Array.isArray(raw.allowedWriteExtensions) && raw.allowedWriteExtensions.length > 0
    ? raw.allowedWriteExtensions.map(value => String(value).toLowerCase())
    : mode === 'dev'
      ? DEFAULT_DEV_WRITE_EXTENSIONS
      : mode === 'hub'
        ? DEFAULT_HUB_WRITE_EXTENSIONS
        : ['.json'];
  const writeRoots = writePrefixes.length > 0 ? existingDirectories(root, writePrefixes, 'allowedWritePrefixes', { allowMissing: !writePrefixesExplicit }) : [];
  const searchRoots = existingDirectories(root, searchPrefixes, 'allowedSearchPrefixes', { allowMissing: !searchPrefixesExplicit });
  const readDenyRoots = readDenyPrefixes.map(value => {
    if (!relativePrefix(value)) throw new Error('readDenyPrefixes must contain relative paths only');
    const target = path.resolve(root, value);
    assertInside(root, target, 'readDenyPrefixes');
    return target;
  });
  const protectedWritePaths = protectedWritePrefixes.map(value => {
    if (!relativePrefix(value)) throw new Error('protectedWritePrefixes must contain relative paths only');
    const target = path.resolve(root, value);
    assertInside(root, target, 'protectedWritePrefixes');
    return target;
  });
  const providedHosts = Array.isArray(raw.allowedFetchHosts) ? raw.allowedFetchHosts : [];
  const fetchHosts = (providedHosts.length > 0 ? providedHosts : DEFAULT_FETCH_HOSTS)
    .map(value => String(value).toLowerCase())
    .filter(value => /^[a-z0-9.-]+$/.test(value));
  const allowWebFetch = raw.allowWebFetch !== false;
  const allowWebSearch = raw.allowWebSearch !== false;
  const defaultWritePrefixesForMode = mode === 'content'
    ? DEFAULT_WRITE_PREFIXES
    : mode === 'dev'
      ? DEFAULT_DEV_WRITE_PREFIXES
      : mode === 'hub'
        ? DEFAULT_HUB_WRITE_PREFIXES
        : [];
  const defaultWriteFilesForMode = mode === 'hub'
    ? DEFAULT_HUB_WRITE_FILES
    : mode === 'dev'
      ? DEFAULT_DEV_WRITE_FILES
      : [];
  const writeFileValues = Array.isArray(raw.allowedWriteFiles) && raw.allowedWriteFiles.length > 0
    ? raw.allowedWriteFiles
    : defaultWriteFilesForMode;
  const writeFiles = writeFileValues.map(value => {
    if (!relativePrefix(value)) throw new Error('allowedWriteFiles must contain relative paths only');
    const target = path.resolve(root, value);
    assertInside(root, target, 'allowedWriteFiles');
    if (isSecretPath(target)) throw new Error('allowedWriteFiles must not name a credential-bearing file');
    return target;
  });
  const allowed = new Set(ALLOWED[mode]);
  const prompt = mode === 'dev'
    ? 'Dev guard: tools are limited to read/search, code writes under src/, tests/, scripts/ and package.json, the fixed typecheck/lint and explicit test files. '
      + 'Shells, web, medical content, private data and docs are denied. Some modules (ECG, auscultation, content data, calculators) are protected by the preset; auth, payments, cloud and server code are writable only when the preset allows them. '
      + 'Never claim a test passed without running it.'
    : mode === 'hub'
      ? 'Hub guard: tool use is restricted to hub mode. '
        + 'Write, edit and delete are confined to dsh-plugins/, scripts/, docs/ and package.json; JSON fiches are written only through the Atelier. '
        + 'Reads are confined to the configured repository; web fetches must use the allowed HTTPS source hosts. '
        + 'There is no shell and no npm; fixed commands are available through medical_dev_run and explicit test files through medical_test_run. '
        + 'Never try to bypass these limits by changing tools, paths, or presets.'
      : 'Medical Studio guard: tool use is restricted to ' + mode + ' mode. '
        + 'Reads and searches are confined to the configured repository and content directories; '
        + 'writes are limited to JSON fiches under private/content; web fetches must use the allowed '
        + 'HTTPS source hosts. The fixed commands are content-check (read-only corpus lint) and lint (read-only ESLint); there is no shell and no npm; explicit test files may be run through the fixed test runner. '
        + 'Never try to bypass these limits by changing tools, paths, or presets.';

  function guarded(exec) {
    const name = exec.name;
    if (!allowed.has(name)) {
      return denial('Tool "' + name + '" is not permitted in the medical ' + mode + ' preset', 'TOOL_NOT_ALLOWED');
    }
    const args = exec.arguments && typeof exec.arguments === 'object' ? exec.arguments : {};

    if (name === 'read' || name === 'read_image') {
      try {
        resolveTarget(root, args.file_path, {
          label: name === 'read_image' ? 'image path' : 'read path',
          kind: 'file',
          write: false,
          writeRoots,
          readDenyRoots,
        });
      } catch (error) {
        return denial(error instanceof Error ? error.message : 'read path rejected', error.code ?? 'PATH_REJECTED');
      }
    } else if (name === 'grep' || name === 'glob') {
      if (typeof args.path !== 'string' || args.path.trim() === '') {
        return denial('A search path is required inside ' + searchPrefixes.join(', '), 'SEARCH_PATH_REQUIRED');
      }
      try {
        const target = resolveTarget(root, args.path, {
          label: 'search path',
          kind: 'any',
          write: false,
          writeRoots,
          readDenyRoots,
        });
        if (!searchRoots.some(base => isInside(base, target))) {
          return denial('Search path is outside ' + searchPrefixes.join(', '), 'SEARCH_OUTSIDE_ALLOWED');
        }
      } catch (error) {
        return denial(error instanceof Error ? error.message : 'search path rejected', error.code ?? 'PATH_REJECTED');
      }
    } else if (name === 'medical_apply_fiche') {
      try {
        resolveTarget(root, args.path, {
          label: 'fiche path',
          kind: 'file',
          write: true,
          writeRoots,
          extensions: ['.json'],
          protectedWritePaths: [],
        });
      } catch (error) {
        return denial(error instanceof Error ? error.message : 'fiche path rejected', error.code ?? 'PATH_REJECTED');
      }
    } else if (name === 'write' || name === 'edit') {
      try {
        resolveTarget(root, args.file_path, {
          label: 'write path',
          kind: 'file',
          write: true,
          writeRoots,
          writeFiles,
          extensions: writeExtensions,
          protectedWritePaths,
        });
      } catch (error) {
        return denial(error instanceof Error ? error.message : 'write path rejected', error.code ?? 'PATH_REJECTED');
      }
    } else if (name === 'medical_delete') {
      try {
        resolveTarget(root, args.path, {
          label: 'delete path',
          kind: 'file',
          write: true,
          writeRoots,
          writeFiles,
          extensions: writeExtensions,
          protectedWritePaths,
        });
      } catch (error) {
        return denial(error instanceof Error ? error.message : 'delete path rejected', error.code ?? 'PATH_REJECTED');
      }
    } else if (name === 'medical_dev_run') {
      // The Hub may run the typecheck too: it commits code and must be able to
      // verify types. The command rewrites src/routeTree.gen.ts, so the commit
      // that follows must declare that file when it changed. QA and the other
      // read-only presets stay on the corpus lint.
      const permitted = mode === 'dev'
        ? DEV_VERIFICATION_COMMANDS
        : mode === 'hub'
          ? [...READONLY_VERIFICATION_COMMANDS, 'typecheck']
          : READONLY_VERIFICATION_COMMANDS;
      if (!permitted.includes(args.command)) {
        return denial(
          'medical_dev_run in the ' + mode + ' preset only accepts ' + permitted.join(', ')
            + '; the typecheck rewrites src/routeTree.gen.ts, so only Dev and the Hub may run it',
          'DEV_COMMAND_NOT_ALLOWED',
        );
      }
    } else if (name === 'web_fetch') {
      if (!allowWebFetch) return denial('web_fetch is disabled for this preset', 'WEB_FETCH_DISABLED');
      const check = hostAllowed(args.url, fetchHosts);
      if (!check.ok) return denial(check.reason, 'WEB_HOST_NOT_ALLOWED');
    } else if (name === 'web_search') {
      if (!allowWebSearch) return denial('web_search is disabled for this preset', 'WEB_SEARCH_DISABLED');
      // The DSH web_search tool takes `queries` (array); some callers still
      // send the singular `query`. Accept both instead of refusing a call the
      // tool itself would have accepted.
      const queries = Array.isArray(args.queries)
        ? args.queries
        : typeof args.query === 'string'
          ? [args.query]
          : [];
      if (queries.length === 0 || queries.some(value => typeof value !== 'string' || value.trim().length < 2)) {
        return denial('web_search query is required', 'WEB_QUERY_REQUIRED');
      }
      if (queries.some(value => value.length > 500)) {
        return denial('web_search query is too long', 'WEB_QUERY_TOO_LONG');
      }
    } else if (name === 'medical_delegate') {
      const delegation = validateDelegationInput(args);
      if (!delegation.ok) return denial(delegation.message, delegation.code);
    } else if (name === 'medical_git') {
      const action = typeof args.action === 'string' ? args.action : '';
      // Hub: every bounded Git action. Git preset: read-only inspection so it
      // can review real diffs without becoming a second committer.
      const allowedActions = mode === 'hub' ? GIT_ACTIONS : READONLY_GIT_ACTIONS;
      if (!allowedActions.includes(action)) {
        return denial('medical_git action "' + action + '" is not permitted in the ' + mode + ' preset', 'GIT_ACTION_NOT_ALLOWED');
      }
      if (args.paths !== undefined) {
        if (!Array.isArray(args.paths) || args.paths.length > 50) {
          return denial('medical_git paths must be an array of at most 50 entries', 'GIT_PATHS_INVALID');
        }
        for (const value of args.paths) {
          if (normalizeRelativePath(value) === null) {
            return denial('medical_git path rejected: ' + String(value), 'GIT_PATH_INVALID');
          }
        }
      }
    } else if (name === 'medical_test_run') {
      if (!Array.isArray(args.paths) || args.paths.length === 0) {
        return denial('medical_test_run requires an explicit paths array', 'TEST_PATHS_REQUIRED');
      }
      if (args.paths.length > 10) {
        return denial('medical_test_run accepts at most 10 explicit test files', 'TEST_PATHS_TOO_MANY');
      }
      for (const value of args.paths) {
        const relative = normalizeRelativePath(value);
        if (relative === null) {
          return denial('medical_test_run path must be an explicit relative test file', 'TEST_PATH_OUTSIDE_SCOPE');
        }
        if (!/\.test\.(ts|tsx|mjs|js)$/i.test(relative)) {
          return denial('medical_test_run path must end with .test.ts, .test.tsx, .test.mjs, or .test.js', 'TEST_PATH_NOT_TEST');
        }
        const inScope = relative.startsWith('src/')
          || relative.startsWith('tests/')
          || relative.startsWith('scripts/')
          || relative.startsWith('dsh-plugins/medical-studio/test/');
        if (!inScope) {
          return denial('medical_test_run path must be an explicit test file under src/, tests/, scripts/ or dsh-plugins/medical-studio/test/', 'TEST_PATH_OUTSIDE_SCOPE');
        }
      }
    }
    return undefined;
  }

  return {
    mode,
    root,
    writeRoots,
    writeFiles,
    searchRoots,
    fetchHosts,
    allowWebFetch,
    allowWebSearch,
    readDenyRoots,
    protectedWritePaths,
    writeExtensions,
    prompt,
    decide: guarded,
  };
}
