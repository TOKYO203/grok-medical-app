/**
 * Loopback preview check for the Medical Hub.
 *
 * The Hub has no browser and `web_fetch` refuses local hosts by design. This
 * module performs one HTTP GET against a fixed loopback host and reports what a
 * plain client can observe: status, content type, title, and whether expected
 * text appears in the served HTML. It does not execute JavaScript and is not a
 * visual check.
 */

const MAX_BODY_BYTES = 256 * 1024;
const MAX_SNIPPET = 400;

export function validatePreviewPath(raw) {
  const value = typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : '/';
  if (value.length > 500) throw new Error('PREVIEW_PATH_TOO_LONG: path is limited to 500 characters');
  if (!value.startsWith('/')) throw new Error('PREVIEW_PATH_INVALID: path must start with /');
  if (value.includes('\u0000') || value.includes('\n') || value.includes('\r')) {
    throw new Error('PREVIEW_PATH_INVALID: path contains a control character');
  }
  if (value.includes('..') || value.startsWith('//')) {
    throw new Error('PREVIEW_PATH_INVALID: path must not contain .. or start with //');
  }
  return value;
}

export function validatePreviewPort(raw) {
  const port = Number.isSafeInteger(raw) ? raw : 8080;
  if (port < 1 || port > 65535) throw new Error('PREVIEW_PORT_INVALID: port must be between 1 and 65535');
  return port;
}

function textOfHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {object} options
 * @param {number} [options.port] loopback port, default 8080
 * @param {string} [options.path] path starting with `/`, default `/`
 * @param {string} [options.expect] optional text expected in the HTML
 * @param {number} [options.timeoutMs]
 * @param {typeof fetch} [options.fetchImpl] injection for tests
 */
export async function checkPreview({ port, path, expect, timeoutMs = 15_000, fetchImpl = fetch } = {}) {
  const targetPort = validatePreviewPort(port);
  const targetPath = validatePreviewPath(path);
  const expected = typeof expect === 'string' && expect.trim() !== '' ? expect.trim() : null;
  const url = 'http://127.0.0.1:' + targetPort + targetPath;
  const started = Date.now();
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'user-agent': 'medical-hub-preview-check/1.0' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error('PREVIEW_UNREACHABLE: ' + url + ' — ' + message);
  }

  const raw = await response.text();
  const body = raw.length > MAX_BODY_BYTES ? raw.slice(0, MAX_BODY_BYTES) : raw;
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
  const title = titleMatch ? textOfHtml(titleMatch[1]) : '';
  const plain = textOfHtml(body);
  return {
    url,
    port: targetPort,
    path: targetPath,
    status: response.status,
    ok: response.ok,
    contentType: response.headers.get('content-type') ?? '',
    elapsedMs: Date.now() - started,
    bytes: Buffer.byteLength(raw, 'utf8'),
    title,
    snippet: plain.slice(0, MAX_SNIPPET),
    expect: expected,
    expectFound: expected === null ? null : plain.toLowerCase().includes(expected.toLowerCase()),
    note: 'HTTP/SSR check only: no JavaScript execution, no screenshot. A 200 does not prove the visual layout.',
  };
}
