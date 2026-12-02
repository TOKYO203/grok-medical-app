/**
 * Local medical library index (E:\medecine PDFs, extracted outside the repo).
 *
 * The index is built by `scripts`-side tooling and lives outside the
 * repository. This module only reads `pages.jsonl` and `manifest.json` from the
 * configured library root; it never writes, never touches the PDFs, and never
 * returns more than a bounded snippet.
 */

import fs from 'node:fs';
import path from 'node:path';

const CACHE = new Map();
const MAX_SNIPPET = 420;
const MAX_OPEN_CHARS = 12_000;
const MAX_LIMIT = 10;
const STOPWORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'dans', 'pour', 'avec', 'sur',
  'et', 'ou', 'en', 'au', 'aux', 'ce', 'cet', 'cette', 'ces', 'est', 'sont', 'par',
  'plus', 'moins', 'chez', 'que', 'qui', 'quoi', 'dont', 'comme', 'tout', 'tous',
]);

/** Accent-free, lowercase, single-spaced comparison form. */
export function normalizeForSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(query) {
  const tokens = normalizeForSearch(query)
    .split(' ')
    .filter(token => token.length >= 2 && !STOPWORDS.has(token));
  return [...new Set(tokens)];
}

export function loadLibrary(root) {
  if (typeof root !== 'string' || root.trim() === '' || !path.isAbsolute(root)) {
    throw new Error('LIBRARY_ROOT_INVALID: an absolute library root is required');
  }
  const pagesFile = path.join(root, 'pages.jsonl');
  let stat;
  try {
    stat = fs.statSync(pagesFile);
  } catch {
    throw new Error('LIBRARY_INDEX_MISSING: no pages.jsonl under ' + root);
  }
  const cached = CACHE.get(root);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached;

  const records = [];
  const text = fs.readFileSync(pagesFile, 'utf8');
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    try {
      const record = JSON.parse(line);
      if (typeof record.file === 'string' && Number.isSafeInteger(record.page) && typeof record.text === 'string') {
        records.push({
          file: record.file,
          page: record.page,
          chars: Number.isSafeInteger(record.chars) ? record.chars : record.text.length,
          text: record.text,
          norm: typeof record.norm === 'string' ? record.norm : normalizeForSearch(record.text),
        });
      }
    } catch {
      // A malformed line never blocks the rest of the index.
    }
  }

  let manifest = null;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  } catch {
    manifest = null;
  }

  const entry = { mtimeMs: stat.mtimeMs, records, manifest };
  CACHE.set(root, entry);
  return entry;
}

function countOccurrences(haystack, needle) {
  let count = 0;
  let index = 0;
  while ((index = haystack.indexOf(needle, index)) !== -1) {
    count++;
    index += needle.length;
    if (count >= 25) break;
  }
  return count;
}

/** Normalize while keeping each normalized character's source index. */
function normalizeWithMap(text) {
  let norm = '';
  const map = [];
  for (let index = 0; index < text.length; index++) {
    const folded = text[index]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    for (const character of folded) {
      if (/[a-z0-9]/.test(character)) {
        norm += character;
        map.push(index);
      } else if (norm !== '' && !norm.endsWith(' ')) {
        norm += ' ';
        map.push(index);
      }
    }
  }
  return { norm, map };
}

function snippetAround(record, tokens) {
  const { norm, map } = normalizeWithMap(record.text);
  // The most specific matched term gives the most useful excerpt: choose the
  // token that occurs least often on the page, not merely the first one.
  let best = null;
  for (const token of tokens) {
    let position = norm.indexOf(token);
    if (position === -1) continue;
    // Prefer an occurrence after the header/copyright boilerplate when one
    // exists: the first 250 normalized characters of a PDF page are often
    // running headers and legal notices.
    const later = norm.indexOf(token, 250);
    if (later !== -1) position = later;
    const count = countOccurrences(norm, token);
    if (best === null || count < best.count || (count === best.count && position < best.position)) {
      best = { token, position, count };
    }
  }
  if (best === null) return record.text.slice(0, MAX_SNIPPET).trim();

  const sourceIndex = map[best.position] ?? Math.round((best.position / Math.max(record.norm.length, 1)) * record.text.length);
  const start = Math.max(0, sourceIndex - 160);
  const end = Math.min(record.text.length, sourceIndex + 260);
  const body = record.text.slice(start, end).replace(/\s+/g, ' ').trim();
  return (start > 0 ? '… ' : '') + body + (end < record.text.length ? ' …' : '');
}

/**
 * Search one query over the page index.
 *
 * Ranking is deliberately simple and explainable: one point per matched term,
 * a capped bonus for repeated occurrences, and a phrase bonus when the whole
 * normalized query appears on the page.
 */
export function searchLibrary({ root, query, limit = 5, file = null, page = null }) {
  const value = String(query ?? '').trim();
  if (value.length < 2) throw new Error('LIBRARY_QUERY_REQUIRED: query must have at least 2 characters');
  if (value.length > 200) throw new Error('LIBRARY_QUERY_TOO_LONG: query is limited to 200 characters');
  const tokens = tokenize(value);
  if (tokens.length === 0) throw new Error('LIBRARY_QUERY_EMPTY: query has no searchable term');
  const boundedLimit = Number.isSafeInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : 5;
  const fileFilter = typeof file === 'string' && file.trim() !== '' ? file.trim().toLowerCase() : null;
  const pageFilter = Number.isSafeInteger(page) && page > 0 ? page : null;

  const { records, manifest } = loadLibrary(root);
  const normalizedQuery = normalizeForSearch(value);
  const requiredMatches = tokens.length === 1 ? 1 : Math.min(tokens.length, Math.max(2, Math.ceil(tokens.length * 0.5)));
  const scored = [];
  for (const record of records) {
    if (fileFilter !== null && !record.file.toLowerCase().includes(fileFilter)) continue;
    if (pageFilter !== null && record.page !== pageFilter) continue;
    let matched = 0;
    let occurrences = 0;
    for (const token of tokens) {
      const hits = countOccurrences(record.norm, token);
      if (hits > 0) {
        matched++;
        occurrences += Math.min(hits, 10);
      }
    }
    if (matched < requiredMatches) continue;
    let score = matched * 10 + occurrences * 0.2;
    if (record.norm.includes(normalizedQuery)) score += 5;
    scored.push({ record, score, matched });
  }
  scored.sort((left, right) => right.score - left.score
    || left.record.file.localeCompare(right.record.file)
    || left.record.page - right.record.page);

  return {
    query: value,
    tokens,
    requiredMatches,
    totalMatches: scored.length,
    results: scored.slice(0, boundedLimit).map(item => ({
      file: item.record.file,
      page: item.record.page,
      score: Math.round(item.score * 100) / 100,
      matchedTerms: item.matched,
      chars: item.record.chars,
      snippet: snippetAround(item.record, tokens),
    })),
    manifest: manifest === null ? null : {
      generatedAt: manifest.generatedAt ?? null,
      files: manifest.files ?? null,
      indexed: manifest.indexed ?? null,
      pages: manifest.pages ?? null,
      sourceRoot: manifest.sourceRoot ?? null,
    },
    note: 'Local copyrighted library: cite the file and page, reformulate, never copy. This index lives outside the repository.',
  };
}

export function openLibraryPage({ root, file, page }) {
  if (typeof file !== 'string' || file.trim() === '') throw new Error('LIBRARY_FILE_REQUIRED: file is required');
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('LIBRARY_PAGE_INVALID: page must be a positive integer');
  const normalized = file.trim().replace(/\\/g, '/');
  if (normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error('LIBRARY_FILE_INVALID: file must be a relative library path');
  }
  const { records, manifest } = loadLibrary(root);
  const record = records.find(item => item.file === normalized && item.page === page);
  if (!record) throw new Error('LIBRARY_PAGE_NOT_FOUND: no page ' + page + ' for ' + normalized);
  const sourceRoot = manifest && typeof manifest.sourceRoot === 'string' ? manifest.sourceRoot : null;
  return {
    file: record.file,
    page: record.page,
    chars: record.chars,
    text: record.text.length > MAX_OPEN_CHARS ? record.text.slice(0, MAX_OPEN_CHARS) + '\n… page truncated …' : record.text,
    source: sourceRoot === null ? record.file : path.join(sourceRoot, ...record.file.split('/')),
    note: 'Local copyrighted library: cite the file and page, reformulate, never copy.',
  };
}
