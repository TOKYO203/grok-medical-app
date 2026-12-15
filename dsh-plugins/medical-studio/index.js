import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAudit, sha256 } from './lib/audit.mjs';
import { DELEGATION_TARGET_IDS, buildDelegationPrompt, validateDelegationInput } from './lib/delegation.mjs';
import { DEFAULT_PRIORITIES, analyzeCorpus } from './lib/hub-status.mjs';
import { openLibraryPage, searchLibrary } from './lib/library-index.mjs';
import { checkPreview } from './lib/preview-check.mjs';
import { capturePreview } from './lib/preview-screenshot.mjs';
import { runDevServer } from './lib/dev-server.mjs';
import { assertInside, isInside, isSecretPath, normalizeRoot, resolveExistingFile, resolveNewFile } from './lib/paths.mjs';
import { readReviewRecord, REVIEW_DIR, REVIEW_PUBLIC_KEY } from './lib/reviews.mjs';
import { scanFicheSecurity, scanTextForRisks, scanTextForSecrets } from './lib/security.mjs';
import { ficheKind, validateFiche } from './lib/validate.mjs';
import { DEFAULT_PRODUCTION_URL, verifyDeployment } from './lib/deploy-verify.mjs';
import { registerMissionTools } from './lib/mission-tools.mjs';

export const inject = ['tools', 'workingDirectory', 'subagents'];

const DEFAULT_CONTENT_DIRS = ['private/content/pathologies', 'private/content/signes'];
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FILES = 500;
const MAX_FINDINGS = 200;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.cache', '.turbo', 'out']);

function resolveConfig(raw = {}) {
  const audit = raw.audit && typeof raw.audit === 'object' ? raw.audit : {};
  const contentDirs = Array.isArray(raw.contentDirs) && raw.contentDirs.length > 0
    ? raw.contentDirs.filter(value => typeof value === 'string' && value.trim() !== '')
    : DEFAULT_CONTENT_DIRS;
  return {
    workspaceRoot: typeof raw.workspaceRoot === 'string' ? raw.workspaceRoot.trim() : '',
    contentDirs,
    audit: {
      enabled: audit.enabled !== false,
      dir: typeof audit.dir === 'string' && audit.dir.trim() !== '' ? audit.dir : '.dsh-medical-audit',
      maxBytes: Number.isSafeInteger(audit.maxBytes) && audit.maxBytes > 0 ? audit.maxBytes : 5 * 1024 * 1024,
    },
    maxFileBytes: Number.isSafeInteger(raw.maxFileBytes) && raw.maxFileBytes > 0 ? Math.min(raw.maxFileBytes, 8 * 1024 * 1024) : MAX_FILE_BYTES,
    maxFiles: Number.isSafeInteger(raw.maxFiles) && raw.maxFiles > 0 ? Math.min(raw.maxFiles, 2000) : MAX_FILES,
    review: {
      dir: raw.review && typeof raw.review.dir === 'string' && raw.review.dir.trim() !== '' ? raw.review.dir : REVIEW_DIR,
      publicKey: raw.review && typeof raw.review.publicKey === 'string' && raw.review.publicKey.trim() !== '' ? raw.review.publicKey : REVIEW_PUBLIC_KEY,
    },
    priorities: Array.isArray(raw.priorities) && raw.priorities.length > 0 ? raw.priorities : DEFAULT_PRIORITIES,
    libraryRoot: typeof raw.libraryRoot === 'string' ? raw.libraryRoot.trim() : '',
    previewBrowserChannel: typeof raw.previewBrowserChannel === 'string' ? raw.previewBrowserChannel.trim() : '',
    nodeExecutable: typeof raw.nodeExecutable === 'string' ? raw.nodeExecutable.trim() : '',
    productionUrl: typeof raw.productionUrl === 'string' && raw.productionUrl.trim() !== '' ? raw.productionUrl.trim() : DEFAULT_PRODUCTION_URL,
  };
}

async function ensureRoot(ctx, config, exec) {
  if (config.workspaceRoot !== '') return normalizeRoot(config.workspaceRoot);
  const wd = ctx.get('workingDirectory');
  if (wd === undefined) throw new Error('workingDirectory service is unavailable');
  const root = exec.agent === undefined ? wd.defaultDirectory : await wd.ensure(exec.agent, exec.signal);
  return normalizeRoot(root);
}

function ensureRepository(root) {
  const marker = path.join(root, 'docs', 'STANDARD-FICHES-COMPLET.md');
  const content = path.join(root, 'private', 'content', 'pathologies');
  if (!fs.existsSync(marker) || !fs.existsSync(content)) {
    throw new Error('This is not the Optimus medical repository: docs/STANDARD-FICHES-COMPLET.md and private/content/pathologies are required');
  }
}

function contentRoots(root, config) {
  const roots = [];
  for (const relative of config.contentDirs) {
    if (path.isAbsolute(relative) || relative.split(/[\\/]+/).includes('..')) {
      throw new Error('contentDirs must contain relative paths inside the workspace');
    }
    const target = path.resolve(root, relative);
    assertInside(root, target, 'content directory');
    if (!fs.existsSync(target)) continue;
    const stats = fs.lstatSync(target);
    if (stats.isSymbolicLink()) throw new Error('content directories must not be symbolic links');
    if (!stats.isDirectory()) continue;
    const real = fs.realpathSync(target);
    assertInside(root, real, 'content directory');
    roots.push({ relative: relative.replace(/\\/g, '/'), real });
  }
  if (roots.length === 0) throw new Error('No configured content directory exists');
  return roots;
}

function relativeOf(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function textOf(buffer) {
  return buffer.toString('utf8').replace(/^\uFEFF/, '');
}

function safeRead(file, maxBytes) {
  const stats = fs.lstatSync(file);
  if (stats.isSymbolicLink()) throw new Error('symbolic links are not read');
  if (!stats.isFile()) throw new Error('not a regular file');
  if (stats.size > maxBytes) throw new Error('file exceeds the size limit');
  return fs.readFileSync(file);
}

function walkFiles(start, extensions, limit, maxBytes) {
  const files = [];
  const visit = (directory) => {
    if (files.length >= limit) return;
    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= limit) return;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(path.join(directory, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      if (!extensions.has(path.extname(entry.name).toLowerCase())) continue;
      const full = path.join(directory, entry.name);
      if (isSecretPath(full)) continue;
      try {
        const stats = fs.lstatSync(full);
        if (stats.isSymbolicLink() || !stats.isFile() || stats.size > maxBytes) continue;
      } catch {
        continue;
      }
      files.push(full);
    }
  };
  visit(start);
  return files;
}

function listFiches(root, config, includeSignes = true) {
  const roots = contentRoots(root, config);
  const results = [];
  let truncated = false;
  for (const contentRoot of roots) {
    if (!includeSignes && contentRoot.relative.includes('signes')) continue;
    const files = walkFiles(contentRoot.real, new Set(['.json']), config.maxFiles, config.maxFileBytes);
    if (files.length >= config.maxFiles) truncated = true;
    for (const file of files) {
      if (results.length >= config.maxFiles) {
        truncated = true;
        break;
      }
      results.push({ file, relative: relativeOf(root, file), contentRoot: contentRoot.relative });
    }
  }
  return { files: results, truncated };
}

function readFiche(root, relative, config) {
  const roots = contentRoots(root, config);
  const file = resolveExistingFile(root, relative, 'fiche path');
  if (!roots.some(contentRoot => isInside(contentRoot.real, file))) {
    throw new Error('fiche path must be inside a configured content directory');
  }
  if (!file.toLowerCase().endsWith('.json')) throw new Error('fiche path must end with .json');
  const buffer = safeRead(file, config.maxFileBytes);
  let json;
  try {
    json = JSON.parse(textOf(buffer));
  } catch (error) {
    throw new Error('Invalid JSON: ' + (error instanceof Error ? error.message : String(error)));
  }
  return {
    file,
    relative: relativeOf(root, file),
    hash: sha256(buffer),
    text: textOf(buffer),
    json,
  };
}

function statusOf(json) {
  if (typeof json.reviewStatus === 'string') return json.reviewStatus;
  if (json.editorial && typeof json.editorial.reviewStatus === 'string') return json.editorial.reviewStatus;
  if (typeof json.status === 'string') return json.status;
  return 'unknown';
}

function reviewedByOf(json) {
  const value = typeof json.reviewedBy === 'string' ? json.reviewedBy : json.editorial && typeof json.editorial.reviewedBy === 'string' ? json.editorial.reviewedBy : '';
  return value.trim();
}

async function recordAudit(root, config, payload) {
  if (!config.audit.enabled) return { ok: true, skipped: true };
  try {
    const audit = createAudit(root, config.audit);
    await audit.append(payload);
    return { ok: true, file: audit.file };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function auditCodes(findings) {
  return [...new Set(findings.map(finding => finding.code))].slice(0, 20);
}

function reportOutput() {
  const render = (_args, value) => {
    const text = JSON.stringify(value, null, 2);
    const bounded = text.length > 24000 ? text.slice(0, 24000) + '\n… truncated …' : text;
    return [{ type: 'text', text: bounded }];
  };
  return { schema: { type: 'object', additionalProperties: true }, render };
}

const REPORT_OUTPUT = reportOutput();

function parameters(properties, required = []) {
  return { type: 'object', properties, required, additionalProperties: false };
}

function register(ctx, definition) {
  ctx.effect(() => ctx.tools.register(definition), 'medical-studio:' + definition.name);
}

function resultCounts(findings) {
  return {
    error: findings.filter(finding => finding.severity === 'error').length,
    warn: findings.filter(finding => finding.severity === 'warn').length,
    info: findings.filter(finding => finding.severity === 'info').length,
  };
}

export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig);
  const delegationAbort = new AbortController();
  const activeDelegations = new Map();
  ctx.effect(() => () => { delegationAbort.abort(); }, 'medical-studio:delegation-abort');

  register(ctx, {
    name: 'medical_content_inventory',
    description: 'Inventory the medical fiches under private/content: counts by review status, missing sources, published fiches without a human reviewer, and the most recently updated fiches. Read-only; writes a hash-free audit summary.',
    parameters: parameters({
      includeSignes: { type: 'boolean', description: 'Include private/content/signes in addition to pathologies. Defaults to true.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Inventory medical content', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const includeSignes = args.includeSignes !== false;
      const listing = listFiches(root, config, includeSignes);
      const byStatus = {};
      const missingSources = [];
      const publishedWithoutReview = [];
      const recentAll = [];
      const invalid = [];
      let scanned = 0;
      for (const entry of listing.files) {
        scanned++;
        let json;
        try {
          json = JSON.parse(textOf(safeRead(entry.file, config.maxFileBytes)));
        } catch (error) {
          if (invalid.length < 20) invalid.push({ file: entry.relative, error: error instanceof Error ? error.message : String(error) });
          continue;
        }
        const status = statusOf(json);
        byStatus[status] = (byStatus[status] || 0) + 1;
        const sources = Array.isArray(json.sources) ? json.sources : [];
        if (sources.length === 0 && missingSources.length < 50) missingSources.push(entry.relative);
        if (['published', 'reviewed', 'fully_reviewed'].includes(status) && reviewedByOf(json).length < 3 && publishedWithoutReview.length < 50) {
          publishedWithoutReview.push(entry.relative);
        }
        recentAll.push({
          file: entry.relative,
          title: typeof json.title === 'string' ? json.title : '',
          updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : '',
          reviewStatus: status,
        });
      }
      const recent = recentAll.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).slice(0, 10);
      const value = {
        generatedAt: new Date().toISOString(),
        root,
        total: scanned,
        byStatus,
        missingSources,
        publishedWithoutReview,
        invalid,
        recent,
        truncated: listing.truncated,
      };
      value.audit = await recordAudit(root, config, {
        tool: 'medical_content_inventory',
        total: scanned,
        byStatus,
        truncated: listing.truncated,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_hub_status',
    description: 'Hub dashboard in one read-only call: corpus counts by review status, per-fiche triage (blocked fiches, top error/warning codes), coverage of the AGENTS.md priority items (éclampsie, hémorragies de la délivrance, état de choc, polytraumatisme, tuberculose, VIH), and a bounded next-actions plan. Validates every fiche with the same schema and security policy as medical_content_validate; never writes a fiche and records only counts and codes in the audit log.',
    parameters: parameters({
      includeSignes: { type: 'boolean', description: 'Include private/content/signes in addition to pathologies. Defaults to true.' },
      limit: { type: 'integer', description: 'Maximum blocked fiches to list, 1 to 50. Defaults to 12.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 60000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Hub medical status', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const includeSignes = args.includeSignes !== false;
      const listing = listFiches(root, config, includeSignes);
      const entries = [];
      for (const entry of listing.files) {
        try {
          const text = textOf(safeRead(entry.file, config.maxFileBytes));
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          entries.push({ relative: entry.relative, json, text });
        } catch {
          // Unreadable fiche (size, symlink): skipped, never fatal.
        }
      }
      const value = analyzeCorpus(entries, {
        priorities: config.priorities,
        limit: args.limit,
      });
      value.generatedAt = new Date().toISOString();
      value.root = root;
      value.corpus.truncated = listing.truncated;
      value.audit = await recordAudit(root, config, {
        tool: 'medical_hub_status',
        total: value.corpus.total,
        verdicts: value.triage.verdicts,
        blockedTotal: value.triage.blockedTotal,
        codes: value.triage.topErrorCodes.map(item => item.code).slice(0, 20),
        priorities: value.priorities.map(priority => ({ key: priority.key, state: priority.state })),
        truncated: listing.truncated,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_library_search',
    description: 'Search the local medical library (PDF text extracted outside the repository): page-level matches with file, page, score and a bounded snippet. Read-only and Hub-only. The library is copyrighted local material: cite the file and page, reformulate, never copy it into a fiche.',
    parameters: parameters({
      query: { type: 'string', description: 'Clinical question or keywords, 2 to 200 characters.' },
      limit: { type: 'integer', description: 'Number of pages to return, 1 to 10. Defaults to 5.' },
      file: { type: 'string', description: 'Optional relative file filter, for example "eclampsie".' },
      page: { type: 'integer', description: 'Optional exact page filter.' },
    }, ['query']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: true,
    presentCall: args => ({ card: 'generic', title: 'Search medical library', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      if (config.libraryRoot === '') {
        throw new Error('LIBRARY_NOT_CONFIGURED: set libraryRoot in the medical-tools config');
      }
      const value = searchLibrary({
        root: config.libraryRoot,
        query: args.query,
        limit: args.limit,
        file: args.file,
        page: args.page,
      });
      value.audit = await recordAudit(root, config, {
        tool: 'medical_library_search',
        queryHash: sha256(String(args.query ?? '')).slice(0, 16),
        queryChars: String(args.query ?? '').length,
        results: value.results.length,
        totalMatches: value.totalMatches,
        limit: value.results.length,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_library_open',
    description: 'Open one page of the local medical library index by relative file and page. Read-only and Hub-only; returns bounded text and the original PDF path. Cite and reformulate, never copy.',
    parameters: parameters({
      file: { type: 'string', description: 'Relative file path as returned by medical_library_search.' },
      page: { type: 'integer', description: 'Page number, 1-based.' },
    }, ['file', 'page']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: true,
    presentCall: args => ({ card: 'generic', title: 'Open medical library page', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      if (config.libraryRoot === '') {
        throw new Error('LIBRARY_NOT_CONFIGURED: set libraryRoot in the medical-tools config');
      }
      const value = openLibraryPage({ root: config.libraryRoot, file: args.file, page: args.page });
      value.audit = await recordAudit(root, config, {
        tool: 'medical_library_open',
        file: value.file,
        page: value.page,
        chars: value.chars,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_dev_server',
    description: 'Start, stop or inspect the managed local dev server (fixed command `node scripts/with-app-env.mjs vite dev --host 0.0.0.0 --port <port>`). PID and logs live under .dsh-medical-audit; a server not started by this tool is never stopped. Hub only.',
    parameters: parameters({
      action: { type: 'string', enum: ['start', 'stop', 'status'], description: 'start, stop or status.' },
      port: { type: 'integer', description: 'Loopback port for the dev server, default 8080.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 180000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Dev server ' + args.action, kind: 'write', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const subprocess = ctx.get('subprocess');
      let nodeExecutable = config.nodeExecutable;
      if (nodeExecutable === '' && subprocess && typeof subprocess.resolveExecutable === 'function') {
        nodeExecutable = await subprocess.resolveExecutable('node', undefined, exec.signal);
      }
      if (nodeExecutable === '') nodeExecutable = process.platform === 'win32' ? 'node.exe' : 'node';
      const value = await runDevServer({
        action: args.action,
        root,
        port: args.port,
        nodeExecutable,
        signal: exec.signal,
      });
      value.audit = await recordAudit(root, config, {
        tool: 'medical_dev_server',
        action: value.action,
        pid: value.pid,
        port: value.port,
        ready: value.ready ?? null,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_preview_check',
    description: 'Check a local DSH/app preview over loopback HTTP: status, content type, title, and whether expected text appears in the served HTML. Fixed host 127.0.0.1; path validated. With screenshot=true, also capture a headless Chromium PNG (optional, Playwright required) and report console/page errors. Hub only.',
    parameters: parameters({
      port: { type: 'integer', description: 'Loopback port, for example 8080 (dev) or 8081 (preview artifact). Defaults to 8080.' },
      path: { type: 'string', description: 'Path starting with /, for example /pathologie/eclampsie?vue=fiche. Defaults to /.' },
      expect: { type: 'string', description: 'Optional text expected in the served HTML (case-insensitive).' },
      screenshot: { type: 'boolean', description: 'Capture a PNG with headless Chromium. Requires Playwright Chromium on the host. Off by default.' },
      viewport: { type: 'string', enum: ['desktop', 'mobile'], description: 'Screenshot viewport, default desktop (1280x900); mobile is 390x844.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 90000,
    isConcurrencySafe: true,
    presentCall: args => ({ card: 'generic', title: 'Check local preview', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const value = await checkPreview({ port: args.port, path: args.path, expect: args.expect });
      if (args.screenshot === true) {
        const shot = await capturePreview({
          port: args.port,
          path: args.path,
          viewport: args.viewport,
          root,
          channel: config.previewBrowserChannel,
        });
        value.screenshot = shot;
        value.title = shot.title || value.title;
      }
      value.audit = await recordAudit(root, config, {
        tool: 'medical_preview_check',
        port: value.port,
        path: value.path,
        status: value.status,
        expectFound: value.expectFound,
        screenshot: value.screenshot ? value.screenshot.path : null,
        consoleErrors: value.screenshot ? value.screenshot.consoleErrors.length : 0,
        pageErrors: value.screenshot ? value.screenshot.pageErrors.length : 0,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_deploy_verify',
    description: 'Verify the Cloudflare Worker deployment of a merged commit: reads the latest Deploy Worker run for that commit (fixed gh argv), optionally waits up to 180 s for completion, then probes the configured production health endpoint (ready + database reachable). Read-only. Hub only.',
    parameters: parameters({
      sha: { type: 'string', description: 'Merge commit SHA to verify, 7 to 40 hexadecimal characters. Defaults to the latest Deploy Worker run.' },
      waitSeconds: { type: 'integer', description: 'Seconds to wait for the run to finish, 0 to 180. Default 0.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 240000,
    isConcurrencySafe: true,
    presentCall: args => ({ card: 'generic', title: 'Verify deployment', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const value = await verifyDeployment({
        sha: args.sha,
        waitSeconds: args.waitSeconds,
        productionUrl: config.productionUrl,
      });
      value.audit = await recordAudit(root, config, {
        tool: 'medical_deploy_verify',
        sha: value.sha ?? null,
        status: value.status,
        runId: value.run ? value.run.databaseId : null,
        healthOk: value.health ? value.health.ok : null,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_content_validate',
    description: 'Validate one pathology or signe fiche against the schema selected by its allowed content path and the content security policy: pathology schema, signe quiz schema, sources, review status, NFC, numbered dosages, secrets, forbidden sources, and prompt-injection markers. Read-only except for a hash-only audit record.',
    parameters: parameters({
      path: { type: 'string', description: 'Path relative to the repository root, for example private/content/pathologies/paludisme.json or private/content/signes/acromegalie.json' },
    }, ['path']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Validate medical fiche', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const fiche = readFiche(root, args.path, config);
      const validation = validateFiche(fiche.json, fiche.relative);
      const security = scanFicheSecurity(fiche.text, fiche.relative);
      const errors = validation.counts.error + security.filter(finding => finding.severity === 'error').length;
      const warnings = validation.counts.warn + security.filter(finding => finding.severity === 'warn').length;
      const verdict = errors > 0 ? 'BLOCK' : warnings > 0 ? 'PASS WITH FIXES' : 'PASS';
      const value = {
        file: fiche.relative,
        hash: fiche.hash,
        verdict,
        validation,
        security,
        counts: { error: errors, warn: warnings },
      };
      value.audit = await recordAudit(root, config, {
        tool: 'medical_content_validate',
        file: fiche.relative,
        hash: fiche.hash,
        verdict,
        counts: value.counts,
        codes: auditCodes([...validation.findings, ...security]),
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_apply_fiche',
    description: 'Apply one complete pathology or signe fiche JSON under private/content/pathologies or private/content/signes. Review fields are forced to pending-medical-review/null; a signe never receives an editorial block; schema and security errors reject the write. Content preset only.',
    parameters: parameters({
      path: { type: 'string', description: 'Relative path inside private/content/pathologies or private/content/signes, ending in .json.' },
      fiche: { type: 'object', additionalProperties: true, description: 'Complete fiche object. Any reviewStatus, reviewedBy, or reviewedAt field is ignored and replaced by pending/null.' },
      patch: { type: 'boolean', description: 'Partial update: the existing fiche is read from disk by the tool (no read-tool truncation), the declared top-level fields of fiche are merged over it, then the merged object is validated and written. Review fields are still forced to pending/null.' },
    }, ['path', 'fiche']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Apply medical fiche', kind: 'edit', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const relative = typeof args.path === 'string' ? args.path.trim() : '';
      if (relative === '' || path.isAbsolute(relative) || relative.split(/[\\/]+/).includes('..')) {
        throw new Error('medical_apply_fiche path must be relative and inside the repository');
      }
      if (!relative.toLowerCase().endsWith('.json')) throw new Error('medical_apply_fiche only writes .json fiches');
      const kind = ficheKind(relative);
      if (kind === null) {
        throw new Error('medical_apply_fiche path must be inside private/content/pathologies or private/content/signes');
      }
      const roots = contentRoots(root, config);
      const target = resolveNewFile(root, relative, 'fiche path');
      if (!roots.some(contentRoot => isInside(contentRoot.real, target))) {
        throw new Error('medical_apply_fiche path must be inside a configured content directory');
      }
      let input = args.fiche;
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new Error('medical_apply_fiche fiche must be a JSON object');
      }
      if (args.patch !== true && '__replacements' in input) {
        throw new Error('medical_apply_fiche __replacements is only allowed with patch: true');
      }
      // Partial update: the Atelier read tool truncates JSON string values longer
      // than 2000 characters, so rewriting a whole fiche that holds such a field
      // could corrupt it. In patch mode the existing fiche is read HERE from disk
      // (no truncation), the declared top-level fields are merged over it, and the
      // merged object goes through the same schema/security gates and forced
      // review fields as a full write.
      if (args.patch === true) {
        let existingRaw;
        try {
          existingRaw = fs.readFileSync(target, 'utf8');
        } catch {
          throw new Error('medical_apply_fiche patch requires an existing fiche at this path');
        }
        let existing;
        try {
          existing = JSON.parse(existingRaw);
        } catch {
          throw new Error('medical_apply_fiche patch cannot parse the existing fiche');
        }
        if (existing === null || typeof existing !== 'object' || Array.isArray(existing)) {
          throw new Error('medical_apply_fiche patch requires the existing fiche to be a JSON object');
        }
        // Targeted string replacements (patch mode only): some fiche fields are
        // single-line strings longer than the 2000-character read window, so the
        // Atelier cannot retype them safely. __replacements carries a bounded
        // list of {path, find, replace} edits applied to the existing fiche
        // read from disk; find must match exactly once per entry.
        const replacements = Array.isArray(input.__replacements) ? input.__replacements : null;
        const declared = { ...input };
        delete declared.__replacements;
        input = { ...existing, ...declared };
        // Never persist the edit directive, even if a previous write left it on disk.
        delete input.__replacements;
        if (replacements !== null) {
          for (const replacement of replacements) {
            if (replacement === null || typeof replacement !== 'object'
              || typeof replacement.path !== 'string' || replacement.path.length === 0
              || typeof replacement.find !== 'string' || replacement.find.length < 2
              || typeof replacement.replace !== 'string') {
              throw new Error('medical_apply_fiche __replacements entries require path, find (at least 2 characters) and replace');
            }
            const keys = replacement.path.split('.');
            let container = input;
            for (const key of keys.slice(0, -1)) {
              if (container === null || typeof container !== 'object') {
                container = null;
                break;
              }
              container = Array.isArray(container) ? container[Number(key)] : container[key];
            }
            const leaf = keys[keys.length - 1];
            if (container === null || typeof container !== 'object') {
              throw new Error('medical_apply_fiche __replacements path not found: ' + replacement.path);
            }
            const current = Array.isArray(container) ? container[Number(leaf)] : container[leaf];
            if (typeof current !== 'string') {
              throw new Error('medical_apply_fiche __replacements target must be a string: ' + replacement.path);
            }
            const parts = current.split(replacement.find);
            if (parts.length !== 2) {
              throw new Error('medical_apply_fiche __replacements find must match exactly once in '
                + replacement.path + ' (matched ' + (parts.length - 1) + ')');
            }
            const updated = parts[0] + replacement.replace + parts[1];
            if (Array.isArray(container)) container[Number(leaf)] = updated;
            else container[leaf] = updated;
          }
        }
      }
      if (kind === 'pathology' && input.schemaVersion !== 1) {
        throw new Error('medical_apply_fiche requires schemaVersion 1 for a pathology fiche');
      }
      if (kind === 'signe' && input.schemaVersion !== undefined && input.schemaVersion !== 1) {
        throw new Error('medical_apply_fiche schemaVersion must be 1 when present on a signe fiche');
      }

      const next = { ...input };
      next.reviewStatus = 'pending-medical-review';
      next.updatedAt = new Date().toISOString().slice(0, 10);
      if (kind === 'pathology') {
        next.editorial = {
          ...(next.editorial !== null && typeof next.editorial === 'object' && !Array.isArray(next.editorial) ? next.editorial : {}),
          reviewStatus: 'pending-medical-review',
          reviewedBy: null,
        };
        delete next.editorial.reviewedAt;
        delete next.editorial.publishedAt;
        delete next.editorial.published;
      } else {
        // The signe schema has no editorial block: never create or carry one.
        delete next.editorial;
      }
      delete next.reviewedBy;
      delete next.reviewedAt;
      delete next.publishedAt;
      delete next.published;
      delete next.status;

      const validation = validateFiche(next, relative);
      const text = JSON.stringify(next, null, 2) + '\n';
      const security = scanFicheSecurity(text, relative);
      const errorFindings = [
        ...validation.findings.filter(finding => finding.severity === 'error'),
        ...security.filter(finding => finding.severity === 'error'),
      ];
      if (errorFindings.length > 0) {
        throw new Error('medical_apply_fiche rejected the fiche: '
          + errorFindings.slice(0, 8).map(finding => finding.code).join(', '));
      }

      const temp = path.join(path.dirname(target), '.' + path.basename(target) + '.tmp-' + process.pid);
      fs.writeFileSync(temp, text, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temp, target);
      const hash = sha256(fs.readFileSync(target));
      const audit = await recordAudit(root, config, {
        tool: 'medical_apply_fiche',
        file: relative,
        hash,
        reviewStatus: 'pending-medical-review',
        counts: { error: 0, warn: validation.counts.warn },
        codes: auditCodes([...validation.findings, ...security]),
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return {
        file: relative,
        hash,
        reviewStatus: 'pending-medical-review',
        validation: {
          verdict: validation.verdict,
          counts: validation.counts,
          findings: validation.findings.slice(0, 30),
        },
        security: security.slice(0, 30),
        audit,
      };
    },
  });

  register(ctx, {
    name: 'medical_publish_gate',
    description: 'Pre-publication gate for one fiche. PASS requires a clean schema and security scan, a published status with a human reviewedBy, and a valid independent Ed25519-signed review record whose hash matches the current file. It never edits the fiche and cannot replace npm run content:check, npm test, or the human signature.',
    parameters: parameters({
      path: { type: 'string', description: 'Path relative to the repository root, for example private/content/pathologies/paludisme.json' },
    }, ['path']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Medical publish gate', kind: 'other', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const fiche = readFiche(root, args.path, config);
      const validation = validateFiche(fiche.json, fiche.relative);
      const security = scanFicheSecurity(fiche.text, fiche.relative);
      const securityErrors = security.filter(finding => finding.severity === 'error').length;
      const review = readReviewRecord(root, fiche.relative, fiche.hash, config.review);
      const independentReview = review.ok === true;
      const reviewerMatches = independentReview
        && review.record.reviewer.trim() === validation.reviewedBy.trim();
      const checks = [
        { name: 'schema-and-sources', ok: validation.counts.error === 0 },
        { name: 'security', ok: securityErrors === 0 },
        { name: 'independent-review', ok: independentReview },
        { name: 'human-review', ok: validation.isPublished && validation.reviewedBy.length >= 3 && reviewerMatches },
      ];
      const basePass = checks.every(check => check.ok);
      let audit = await recordAudit(root, config, {
        tool: 'medical_publish_gate',
        file: fiche.relative,
        hash: fiche.hash,
        verdict: basePass ? 'PASS' : 'BLOCK',
        checks,
        reviewHash: independentReview ? review.recordHash : null,
        reviewCode: independentReview ? 'REVIEW_OK' : review.code,
        codes: auditCodes([...validation.findings, ...security]),
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      const auditOk = audit.ok !== false;
      const verdict = basePass && auditOk ? 'PASS' : 'BLOCK';
      const reviewView = independentReview
        ? {
          ok: true,
          reviewer: review.record.reviewer,
          status: review.record.status,
          reviewedAt: review.record.reviewedAt,
          keyId: review.publicKeyId,
          recordHash: review.recordHash,
        }
        : { ok: false, code: review.code, reason: review.reason };
      return {
        file: fiche.relative,
        hash: fiche.hash,
        verdict,
        status: validation.status,
        reviewedBy: validation.reviewedBy,
        checks: [...checks, { name: 'audit-log', ok: auditOk }],
        review: reviewView,
        validation,
        security,
        audit,
        note: 'This gate is a pre-check. It does not run scripts, does not modify the fiche, and does not replace npm run content:check, npm test, or a human medical review.',
      };
    },
  });

  register(ctx, {
    name: 'medical_security_scan',
    description: 'Scan medical content, repository docs/scripts, or local medical plugin sources for secrets, dangerous executable content, prompt-injection markers, forbidden sources, and numbered dosages. Secrets are redacted and never returned; code is never executed.',
    parameters: parameters({
      scope: {
        type: 'string',
        enum: ['content', 'repo', 'plugins'],
        description: 'content scans private/content; repo scans docs, scripts, .github, and the root manifests; plugins scans dsh-plugins. Defaults to content.',
      },
      path: { type: 'string', description: 'Optional content file to scan when scope=content.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 60000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Medical security scan', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const scope = args.scope === 'repo' || args.scope === 'plugins' ? args.scope : 'content';
      const findings = [];
      let filesScanned = 0;
      let truncated = false;
      const addFindings = (list) => {
        for (const finding of list) {
          if (findings.length >= MAX_FINDINGS) {
            truncated = true;
            return;
          }
          findings.push(finding);
        }
      };

      if (scope === 'content') {
        if (typeof args.path === 'string' && args.path.trim() !== '') {
          const fiche = readFiche(root, args.path, config);
          filesScanned = 1;
          addFindings(scanFicheSecurity(fiche.text, fiche.relative));
        } else {
          const listing = listFiches(root, config, true);
          truncated = listing.truncated;
          for (const entry of listing.files) {
            if (filesScanned >= config.maxFiles) break;
            try {
              const buffer = safeRead(entry.file, config.maxFileBytes);
              filesScanned++;
              addFindings(scanFicheSecurity(textOf(buffer), entry.relative));
            } catch {
              // Unreadable or oversized files are skipped; the inventory reports them.
            }
            if (findings.length >= MAX_FINDINGS) {
              truncated = true;
              break;
            }
          }
        }
      } else {
        const startRoots = scope === 'plugins' ? ['dsh-plugins'] : ['docs', 'scripts', '.github', 'dsh-plugins'];
        for (const startRoot of startRoots) {
          const start = path.join(root, startRoot);
          if (!fs.existsSync(start)) continue;
          const stats = fs.lstatSync(start);
          if (stats.isSymbolicLink()) continue;
          const files = stats.isDirectory()
            ? walkFiles(start, new Set(['.md', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.yml', '.yaml', '.toml']), config.maxFiles - filesScanned, config.maxFileBytes)
            : [start];
          for (const file of files) {
            if (filesScanned >= config.maxFiles) {
              truncated = true;
              break;
            }
            try {
              const buffer = safeRead(file, config.maxFileBytes);
              filesScanned++;
              const text = textOf(buffer);
              const relative = relativeOf(root, file);
              addFindings(scanTextForSecrets(text, relative));
              addFindings(scanTextForRisks(text, relative));
            } catch {
              // Skip unreadable files.
            }
            if (findings.length >= MAX_FINDINGS) {
              truncated = true;
              break;
            }
          }
          if (filesScanned >= config.maxFiles) {
            truncated = true;
            break;
          }
        }
        for (const rootFile of ['AGENTS.md', 'package.json', 'README.md', 'SECURITY.md']) {
          const file = path.join(root, rootFile);
          if (!fs.existsSync(file)) continue;
          try {
            const buffer = safeRead(file, config.maxFileBytes);
            filesScanned++;
            const text = textOf(buffer);
            const relative = relativeOf(root, file);
            addFindings(scanTextForSecrets(text, relative));
            addFindings(scanTextForRisks(text, relative));
          } catch {
            // Skip unreadable files.
          }
        }
        if (fs.existsSync(path.join(root, '.env'))) {
          findings.push({
            severity: 'warn',
            code: 'ENV_FILE_PRESENT',
            file: '.env',
            line: 0,
            message: 'A .env file exists in the repository; it was not read by this scan.',
            sample: '',
          });
        }
      }

      const counts = resultCounts(findings);
      const value = {
        scope,
        filesScanned,
        findings,
        counts,
        truncated,
        note: 'Secrets are redacted. This scan is static, bounded, and does not execute repository code.',
      };
      value.audit = await recordAudit(root, config, {
        tool: 'medical_security_scan',
        scope,
        filesScanned,
        counts,
        codes: auditCodes(findings),
        truncated,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return value;
    },
  });

  register(ctx, {
    name: 'medical_delegate',
    description: 'Delegate one bounded task from the Medical Hub to one of the fixed medical-content, medical-qa or medical-dev presets. Only the Hub guard allows this tool. The child inherits the target preset and its own guard; the Hub remains read-only. Returns the child session id and name; use list_agents or wait_agent to follow it and read its result.',
    parameters: parameters({
      target: {
        type: 'string',
        enum: DELEGATION_TARGET_IDS,
        description: 'content = Atelier contenu (JSON under private/content); qa = read-only QA; dev = code/tests under src/ and tests/. No other target is allowed.',
      },
      task: {
        type: 'string',
        description: 'Concrete task for the child: objective, paths, and expected result. 10 to 4000 characters. The child guard is the final authority.',
      },
      acceptance: {
        type: 'string',
        description: 'Verifiable acceptance criteria. Required for dev tasks; strongly recommended for every target.',
      },
      missionId: {
        type: 'string',
        description: 'Optional mission identifier used to correlate the delegation audit records.',
      },
      expectedPaths: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional relative paths the child is expected to read or change. Never absolute, never containing "..".',
      },
    }, ['target', 'task']),
    output: REPORT_OUTPUT,
    timeoutMs: 30000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Delegate medical task', kind: 'other', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      if (exec.agent === undefined) throw new Error('medical_delegate requires an owning agent');

      const input = validateDelegationInput(args);
      if (!input.ok) throw new Error(input.message);
      const { target, task, acceptance, missionId, expectedPaths } = input;

      const key = exec.agent.id;
      const active = activeDelegations.get(key) || 0;
      if (active >= 3) {
        throw new Error('medical_delegate already has 3 active children for this session');
      }
      activeDelegations.set(key, active + 1);

      const prompt = buildDelegationPrompt({ target, task, acceptance, missionId, expectedPaths });
      const baseAudit = {
        tool: 'medical_delegate',
        target: args.target,
        preset: target.preset,
        kind: target.kind,
        missionId: missionId || null,
        taskHash: sha256(task),
        taskChars: task.length,
        acceptanceHash: acceptance === '' ? null : sha256(acceptance),
        acceptanceChars: acceptance.length,
        expectedPaths,
        actor: key,
      };

      let activation;
      try {
        activation = await ctx.subagents.startActivation({
          provider: 'spawn',
          label: target.label,
          name: 'medical-' + args.target + '-' + randomUUID().slice(0, 8),
          agentPreset: target.preset,
          prompt: [{ type: 'text', text: prompt }],
          parent: exec.agent,
          signal: delegationAbort.signal,
          cwd: root,
          maxDepth: 1,
          delivery: 'parent',
        });
      } catch (error) {
        activeDelegations.set(key, active);
        const message = error instanceof Error ? error.message : String(error);
        const errorCode = /^DEV_SANDBOX_(PARTIAL|UNAVAILABLE|INVALID)/.test(message)
          ? message.split(':')[0].trim()
          : 'DELEGATION_START_FAILED';
        const refusedAudit = await recordAudit(root, config, {
          ...baseAudit,
          status: 'refused',
          errorCode,
          errorMessage: message.slice(0, 500),
        });
        const auditNote = refusedAudit.ok === false ? ' [audit failed: ' + refusedAudit.error + ']' : '';
        throw new Error('Delegation refusée (' + errorCode + '): ' + message + auditNote);
      }

      activation.result.finally(() => {
        const current = activeDelegations.get(key) || 1;
        activeDelegations.set(key, Math.max(0, current - 1));
      }).catch(() => {});

      const audit = await recordAudit(root, config, {
        ...baseAudit,
        childId: activation.childId,
        name: activation.name,
        status: 'started',
      });
      if (audit.ok === false) {
        await activation.dispose().catch(() => {});
        throw new Error('Delegation could not be audited: ' + audit.error);
      }
      return {
        status: 'started',
        target: args.target,
        preset: target.preset,
        kind: target.kind,
        missionId: missionId || null,
        childId: activation.childId,
        name: activation.name,
        messageId: activation.messageId ?? null,
        expectedPaths,
        resultContract: 'json-block',
        note: 'The child runs under its own preset guard. Use list_agents or wait_agent to follow it and read its result; the Hub itself remains read-only. A started delegation is not a success: verify the child result.',
        audit,
      };
    },
  });

  register(ctx, {
    name: 'medical_delete',
    description: 'Delete one regular file inside dsh-plugins/, scripts/, docs/ or package.json. Refuses directories, symbolic links, credential-bearing files and paths outside those scopes; records an audit entry. No other path is deletable.',
    parameters: parameters({
      path: { type: 'string', description: 'Relative path of the file to delete, inside dsh-plugins/, scripts/, docs/ or package.json.' },
    }, ['path']),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: false,
    presentCall: args => ({ card: 'generic', title: 'Delete repository file', kind: 'edit', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const relative = typeof args.path === 'string' ? args.path.trim().replace(/\\/g, '/') : '';
      if (relative === '' || path.isAbsolute(relative) || relative.split('/').includes('..')) {
        throw new Error('medical_delete path must be a relative file path inside the repository');
      }
      const inScope = ['dsh-plugins', 'scripts', 'docs'].some(prefix => relative === prefix || relative.startsWith(prefix + '/'))
        || relative === 'package.json';
      if (!inScope) {
        throw new Error('medical_delete path must be inside dsh-plugins/, scripts/, docs/ or package.json');
      }
      const absolute = path.resolve(root, relative);
      if (!isInside(root, absolute)) throw new Error('medical_delete path escapes the repository');
      if (isSecretPath(absolute)) throw new Error('medical_delete refuses a credential-bearing file');
      let stats;
      try {
        stats = fs.lstatSync(absolute);
      } catch {
        throw new Error('medical_delete file does not exist: ' + relative);
      }
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new Error('medical_delete only deletes a regular file');
      }
      const real = fs.realpathSync(absolute);
      if (!isInside(root, real)) throw new Error('medical_delete path resolves outside the repository');
      fs.unlinkSync(absolute);
      const audit = await recordAudit(root, config, {
        tool: 'medical_delete',
        file: relative,
        actor: exec.agent && exec.agent.id ? exec.agent.id : null,
      });
      return { file: relative, deleted: true, audit };
    },
  });

  registerMissionTools({ ctx, config, ensureRoot, register, parameters, REPORT_OUTPUT, recordAudit });

  register(ctx, {
    name: 'medical_audit_read',
    description: 'Read the last medical-studio audit records (tool, file, hash, verdict, counts, codes). No file contents and no secrets.',
    parameters: parameters({
      limit: { type: 'integer', description: 'Number of most recent records, 1 to 100. Defaults to 20.' },
    }),
    output: REPORT_OUTPUT,
    timeoutMs: 15000,
    isConcurrencySafe: true,
    presentCall: args => ({ card: 'generic', title: 'Read medical audit log', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const root = await ensureRoot(ctx, config, exec);
      ensureRepository(root);
      const audit = createAudit(root, config.audit);
      const records = await audit.read(args.limit);
      return { file: relativeOf(root, audit.file), records };
    },
  });
}
