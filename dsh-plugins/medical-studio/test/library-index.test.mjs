import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadLibrary, normalizeForSearch, openLibraryPage, searchLibrary } from '../lib/library-index.mjs';
import { buildTools } from './tool-harness.mjs';
import { cleanRepo, makeRepo } from './helpers.mjs';

function makeIndex() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'medical-library-'));
  const pages = [
    {
      file: 'gynecologie/eclampsie.pdf',
      page: 2,
      chars: 120,
      text: 'Éclampsie : convulsions gravidiques. Le sulfate de magnésium est le traitement de référence.',
      norm: 'eclampsie convulsions gravidiques le sulfate de magnesium est le traitement de reference',
    },
    {
      file: 'gynecologie/eclampsie.pdf',
      page: 3,
      chars: 90,
      text: 'Surveillance maternelle et fœtale. Contrôle tensionnel strict.',
      norm: 'surveillance maternelle et foetale controle tensionnel strict',
    },
    {
      file: 'pneumologie/bpco.pdf',
      page: 1,
      chars: 80,
      text: 'BPCO : bronchodilatateurs et réhabilitation respiratoire.',
      norm: 'bpco bronchodilatateurs et rehabilitation respiratoire',
    },
  ];
  fs.writeFileSync(path.join(root, 'pages.jsonl'), pages.map(page => JSON.stringify(page)).join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
    generatedAt: '2026-12-02T00:00:00Z',
    sourceRoot: 'E:\\medecine',
    files: 2,
    indexed: 2,
    pages: 3,
  }), 'utf8');
  return root;
}

test('normalizeForSearch folds accents and punctuation', () => {
  assert.equal(normalizeForSearch('Éclampsie, pré-éclampsie !'), 'eclampsie pre eclampsie');
});

test('searchLibrary ranks pages and is accent-insensitive', () => {
  const root = makeIndex();
  try {
    const result = searchLibrary({ root, query: 'ÉCLAMPSIE magnesium' });
    assert.equal(result.totalMatches, 1);
    assert.equal(result.results[0].file, 'gynecologie/eclampsie.pdf');
    assert.equal(result.results[0].page, 2);
    assert.match(result.results[0].snippet, /sulfate de magnésium/i);
    assert.equal(result.manifest.sourceRoot, 'E:\\medecine');

    const filtered = searchLibrary({ root, query: 'surveillance', file: 'eclampsie' });
    assert.equal(filtered.results[0].page, 3);

    const paged = searchLibrary({ root, query: 'bpco', page: 1 });
    assert.equal(paged.totalMatches, 1);
    assert.equal(paged.results[0].file, 'pneumologie/bpco.pdf');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('openLibraryPage returns one page and its source path', () => {
  const root = makeIndex();
  try {
    const page = openLibraryPage({ root, file: 'gynecologie/eclampsie.pdf', page: 2 });
    assert.match(page.text, /magnésium/);
    assert.match(page.source, /eclampsie\.pdf$/);
    assert.throws(() => openLibraryPage({ root, file: '../secret.pdf', page: 1 }), /LIBRARY_FILE_INVALID/);
    assert.throws(() => openLibraryPage({ root, file: 'gynecologie/eclampsie.pdf', page: 9 }), /LIBRARY_PAGE_NOT_FOUND/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('loadLibrary fails closed without an index', () => {
  assert.throws(() => loadLibrary(''), /LIBRARY_ROOT_INVALID/);
  assert.throws(() => loadLibrary(path.join(os.tmpdir(), 'missing-library-' + Date.now())), /LIBRARY_INDEX_MISSING/);
  assert.throws(() => searchLibrary({ root: path.join(os.tmpdir(), 'missing-' + Date.now()), query: 'ab' }), /LIBRARY_INDEX_MISSING/);
});

test('the medical_library tools are registered and wired to libraryRoot', async () => {
  const repo = makeRepo();
  const library = makeIndex();
  try {
    const tools = buildTools(repo, { libraryRoot: library });
    assert.ok(tools.medical_library_search);
    assert.ok(tools.medical_library_open);
    const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal };
    const search = await tools.medical_library_search.execute({ query: 'éclampsie magnésium' }, exec);
    assert.equal(search.results[0].file, 'gynecologie/eclampsie.pdf');
    assert.equal(search.results[0].page, 2);
    const page = await tools.medical_library_open.execute({ file: 'gynecologie/eclampsie.pdf', page: 2 }, exec);
    assert.match(page.text, /magnésium/);
  } finally {
    fs.rmSync(library, { recursive: true, force: true });
    cleanRepo(repo);
  }
});
