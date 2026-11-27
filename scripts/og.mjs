#!/usr/bin/env node
/**
 * Capture the 1200x630 social preview from the built hero.
 *
 * Runs against `vite preview`, uses the system font stack only, and fails if the
 * page makes a non-local request or logs an error/warning. No external image or
 * font service is involved.
 *
 * Usage: npm run og   (builds first, then captures public/og.png)
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4178;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = join(root, 'public', 'og.png');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

async function waitForPreview(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + '/');
      if (res.ok) return true;
    } catch {
      // Not up yet.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  return false;
}

function pngSize(path) {
  const buffer = readFileSync(path);
  const signature = buffer.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

async function main() {
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    throw new Error('dist/index.html missing; run `npm run build` first.');
  }

  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: root, stdio: 'ignore' },
  );

  let browser;
  try {
    if (!(await waitForPreview())) throw new Error(`vite preview did not answer on ${BASE}`);

    browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const external = [];
    const consoleIssues = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!/^https?:/i.test(url)) return;
      try {
        if (!LOCAL_HOSTS.has(new URL(url).hostname)) external.push(url);
      } catch {
        // Ignore unparsable URLs.
      }
    });
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        consoleIssues.push(`${message.type()}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => consoleIssues.push(`pageerror: ${error.message}`));

    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: OUT, type: 'png' });

    const size = pngSize(OUT);
    const bytes = statSync(OUT).size;
    const problems = [];
    if (external.length > 0) problems.push(`${external.length} non-local request(s)`);
    if (consoleIssues.length > 0) problems.push(`${consoleIssues.length} console issue(s)`);
    if (!size || size.width !== 1200 || size.height !== 630) {
      problems.push(`image is ${size ? `${size.width}x${size.height}` : 'not a PNG'}`);
    }
    if (bytes >= 300 * 1024) problems.push(`${Math.round(bytes / 1024)} KB is over 300 KB`);

    process.stderr.write(
      `og.png: ${size?.width ?? '?'}x${size?.height ?? '?'}, ${(bytes / 1024).toFixed(1)} KB; ` +
        `${external.length} non-local request(s), ${consoleIssues.length} console issue(s)\n`,
    );
    process.stdout.write(
      `${JSON.stringify({
        path: 'public/og.png',
        width: size?.width ?? null,
        height: size?.height ?? null,
        bytes,
        externalRequests: external.length,
        consoleIssues: consoleIssues.length,
      })}\n`,
    );

    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(`og.png capture failed: ${String(error?.message ?? error)}\n`);
  process.exitCode = 1;
}
