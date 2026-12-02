/**
 * Optional screenshot capture for the Medical Hub preview check.
 *
 * Playwright and Chromium are host dependencies, not bundle dependencies. The
 * module is loaded only when `medical_preview_check` is called with
 * `screenshot: true`; a missing browser fails with an explicit code instead of
 * breaking the HTTP check.
 */

import fs from 'node:fs';
import path from 'node:path';
import { validatePreviewPath, validatePreviewPort } from './preview-check.mjs';

export const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  mobile: { width: 390, height: 844 },
};

export function validateViewport(raw) {
  if (raw === undefined || raw === null || raw === '') return 'desktop';
  if (raw === 'desktop' || raw === 'mobile') return raw;
  throw new Error('PREVIEW_VIEWPORT_INVALID: viewport must be desktop or mobile');
}

function screenshotPath(root, viewport) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(root, '.dsh-medical-audit');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'preview-' + stamp + '-' + viewport + '.png');
}

/**
 * @param {object} options
 * @param {number} [options.port]
 * @param {string} [options.path]
 * @param {'desktop'|'mobile'} [options.viewport]
 * @param {string} options.root repository root, where the screenshot is written
 * @param {number} [options.timeoutMs]
 * @param {object} [options.chromium] injection for tests
 */
export async function capturePreview({ port, path, viewport, root, timeoutMs = 30_000, chromium, channel } = {}) {
  const targetPort = validatePreviewPort(port);
  const targetPath = validatePreviewPath(path);
  const targetViewport = validateViewport(viewport);
  if (typeof root !== 'string' || root === '') throw new Error('PREVIEW_ROOT_INVALID: repository root is required');
  const url = 'http://127.0.0.1:' + targetPort + targetPath;
  const outPath = screenshotPath(root, targetViewport);

  let launcher = chromium;
  if (!launcher) {
    try {
      ({ chromium: launcher } = await import('playwright'));
    } catch {
      throw new Error('PREVIEW_BROWSER_MISSING: Playwright is not available; run `npx playwright install chromium`');
    }
  }

  let browser;
  try {
    browser = await launcher.launch({ headless: true, ...(channel ? { channel } : {}) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error('PREVIEW_BROWSER_MISSING: cannot launch Chromium (' + message + '); run `npx playwright install chromium`');
  }

  const consoleErrors = [];
  const pageErrors = [];
  try {
    const page = await browser.newPage({ viewport: VIEWPORTS[targetViewport] });
    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
    });
    page.on('pageerror', error => pageErrors.push(String(error.message ?? error).slice(0, 300)));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForTimeout(3_000);
    const title = await page.title();
    const text = (await page.locator('body').innerText()).slice(0, 800);
    await page.screenshot({ path: outPath, fullPage: false });
    return {
      path: outPath,
      viewport: targetViewport,
      browserChannel: channel || 'playwright-chromium',
      width: VIEWPORTS[targetViewport].width,
      height: VIEWPORTS[targetViewport].height,
      title,
      text,
      consoleErrors: consoleErrors.slice(0, 10),
      pageErrors: pageErrors.slice(0, 10),
      note: 'Screenshot of an anonymous headless session; authentication and client state are not shared with the founder browser.',
    };
  } finally {
    await browser.close().catch(() => {});
  }
}
