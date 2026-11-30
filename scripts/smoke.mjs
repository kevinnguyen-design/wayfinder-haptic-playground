#!/usr/bin/env node
/**
 * Headless browser smoke test (Playwright, dev-only) against `vite preview`.
 * DOM / timing / network assertions only — no screenshots, no visual diffing.
 *
 * Asserts:
 *   1. zero console errors+warnings, zero failed requests, zero non-local requests
 *   2. headline, subtitle, stage, body diagram and the "Hear it" button exist
 *   3. caption text and its data-cue attribute change over time; over 35 s every
 *      cue id appears at least once; the walker moves with zero clicks
 *   4. no AudioContext before a click; created and running after "Hear it"
 *   5. reducedMotion: reduce still renders and captions still change
 *   6. 390 px viewport: no horizontal scroll, every control >= 44x44 px
 *   7. axe-core: zero violations in light and dark
 *   8. document title and meta description exist
 *   9. navigator.vibrate absent: no DOM text mentions vibration / "unsupported"
 *
 * stdout: JSON report. stderr: human table. Exit 0 only when all pass.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;
const CUE_IDS = [
  'start',
  'continue',
  'slight-left',
  'slight-right',
  'turn-left',
  'turn-right',
  'u-turn',
  'off-route',
  'arrive',
];
const OBSERVE_MS = 35_000;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const assertions = [];
const record = (name, ok, detail) => assertions.push({ name, ok, detail });

// Page-level issue collectors, shared across every context.
const consoleIssues = [];
const failedRequests = [];
const externalRequests = [];

function wire(page) {
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      consoleIssues.push(`${type}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => consoleIssues.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (!/^https?:/i.test(url)) return;
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return;
    }
    if (!LOCAL_HOSTS.has(host)) externalRequests.push(url);
  });
}

/** Wraps AudioContext constructors so we can prove none exists before a click. */
const audioProbe = () => {
  window.__audioCtxs = [];
  for (const key of ['AudioContext', 'webkitAudioContext']) {
    const Orig = window[key];
    if (typeof Orig !== 'function') continue;
    window[key] = new Proxy(Orig, {
      construct(target, args) {
        const ctx = new target(...args);
        window.__audioCtxs.push(ctx);
        return ctx;
      },
    });
  }
};

async function waitForPreview(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + '/');
      if (res.ok) return true;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function main() {
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    record('build-output', false, 'dist/index.html missing — run `npm run build` first');
    return;
  }

  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: root, stdio: 'ignore' },
  );

  let browser;
  try {
    if (!(await waitForPreview())) {
      record('preview', false, `vite preview did not answer on ${BASE}`);
      return;
    }
    record('preview', true, `${BASE} serving dist/`);

    browser = await chromium.launch();

    // --- main page: existence, timeline, audio unlock, axe --------------------
    const ctx = await browser.newContext();
    await ctx.addInitScript(audioProbe);
    const page = await ctx.newPage();
    wire(page);
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });

    const present = await page.evaluate(() => ({
      headline: !!document.querySelector('#hero-title')?.textContent?.trim(),
      subtitle: !!document.querySelector('#hero-title + p')?.textContent?.trim(),
      stage: !!document.querySelector('[data-testid="stage"]'),
      bodyDiagram: !!document.querySelector('[data-testid="body-diagram"]'),
      hearIt: [...document.querySelectorAll('button')].some((b) =>
        /hear it/i.test(b.textContent ?? ''),
      ),
      title: document.title.trim().length > 0,
      metaDescription:
        (document.querySelector('meta[name="description"]')?.content ?? '').trim().length > 0,
    }));
    record(
      'elements',
      present.headline &&
        present.subtitle &&
        present.stage &&
        present.bodyDiagram &&
        present.hearIt,
      `headline=${present.headline} subtitle=${present.subtitle} stage=${present.stage} body=${present.bodyDiagram} hearIt=${present.hearIt}`,
    );
    record(
      'document-meta',
      present.title && present.metaDescription,
      `title=${present.title} description=${present.metaDescription}`,
    );

    // 35 s observation with zero clicks: cues, caption text, walker movement.
    const seenCues = new Set();
    const seenTexts = new Set();
    let firstWalker = null;
    let walkerChanged = false;
    const deadline = Date.now() + OBSERVE_MS;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(() => {
        const cap = document.querySelector('[data-testid="caption"]');
        const walker = [...document.querySelectorAll('[data-testid="stage"] span')]
          .map((s) => s.textContent ?? '')
          .find((t) => /^X\s*\d/.test(t));
        return {
          cue: cap ? cap.getAttribute('data-cue') : null,
          text: cap ? cap.textContent : null,
          walker: walker ?? null,
        };
      });
      if (snap.cue) seenCues.add(snap.cue);
      if (snap.text) seenTexts.add(snap.text);
      if (snap.walker) {
        if (firstWalker === null) firstWalker = snap.walker;
        else if (snap.walker !== firstWalker) walkerChanged = true;
      }
      await page.waitForTimeout(150);
    }

    record(
      'caption-changes',
      seenCues.size >= 2 && seenTexts.size >= 2 && walkerChanged,
      `${seenCues.size} cue ids, ${seenTexts.size} captions, walker moved=${walkerChanged} (zero clicks)`,
    );

    const missing = CUE_IDS.filter((cue) => !seenCues.has(cue));
    record(
      'all-cues-35s',
      missing.length === 0,
      `${CUE_IDS.length - missing.length}/${CUE_IDS.length} cue ids observed in 35 s${missing.length ? `; missing: ${missing.join(', ')}` : ''}`,
    );

    const preClick = await page.evaluate(() => window.__audioCtxs.length);
    record('audio-before-click', preClick === 0, `${preClick} AudioContext(s) before click`);

    await page.locator('button', { hasText: /hear it/i }).click();
    let audioDetail = '';
    let audioOk = false;
    try {
      await page.waitForFunction(
        () =>
          window.__audioCtxs.length > 0 && window.__audioCtxs.some((c) => c.state === 'running'),
        null,
        { timeout: 8000 },
      );
      audioOk = true;
      audioDetail = await page.evaluate(
        () =>
          `after click: ${window.__audioCtxs.length} ctx, states=${window.__audioCtxs.map((c) => c.state).join('/')}`,
      );
    } catch {
      audioDetail = await page.evaluate(
        () =>
          `after click: ${window.__audioCtxs.length} ctx, states=${window.__audioCtxs.map((c) => c.state).join('/') || 'none running'}`,
      );
    }
    record('audio-unlock', audioOk, audioDetail);

    // Settle the button's 150ms color transition caused by the click above.
    await page.waitForTimeout(500);
    const axeLight = await new AxeBuilder({ page }).analyze();
    const describe = (r) =>
      r.violations.length === 0
        ? '0 violations'
        : r.violations
            .map((v) =>
              `${v.id}(${v.nodes.length}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`.slice(
                0,
                160,
              ),
            )
            .join('; ');
    record('axe-light', axeLight.violations.length === 0, describe(axeLight));

    await page.emulateMedia({ colorScheme: 'dark' });
    // Let `transition-colors` (150ms) settle after the scheme flip; otherwise
    // axe samples mid-transition blended colors and reports a phantom
    // color-contrast failure on the sound-toggle button.
    await page.waitForTimeout(500);
    const axeDark = await new AxeBuilder({ page }).analyze();
    record('axe-dark', axeDark.violations.length === 0, describe(axeDark));
    await ctx.close();

    // --- reduced motion ------------------------------------------------------
    const rmCtx = await browser.newContext({ reducedMotion: 'reduce' });
    const rmPage = await rmCtx.newPage();
    wire(rmPage);
    await rmPage.goto(BASE, { waitUntil: 'load' });
    await rmPage.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });
    const rmHeadline = await rmPage.locator('#hero-title').isVisible();
    const rmInitial = await rmPage.getAttribute('[data-testid="caption"]', 'data-cue');
    let rmChanged = false;
    try {
      await rmPage.waitForFunction(
        (start) =>
          document.querySelector('[data-testid="caption"]')?.getAttribute('data-cue') !== start,
        rmInitial,
        { timeout: 15_000 },
      );
      rmChanged = true;
    } catch {
      rmChanged = false;
    }
    record(
      'reduced-motion',
      rmHeadline && rmChanged,
      `headline visible=${rmHeadline}, caption changed=${rmChanged}`,
    );
    await rmCtx.close();

    // --- 390 px mobile portrait --------------------------------------------
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mCtx.newPage();
    wire(mPage);
    await mPage.goto(BASE, { waitUntil: 'load' });
    await mPage.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });
    const mobile = await mPage.evaluate(() => {
      const doc = document.documentElement;
      const controls = [
        ...document.querySelectorAll('button, a, [role="button"], input, select, textarea'),
      ]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            label: `${el.tagName}${(el.textContent ?? '').trim().slice(0, 16)}`,
            w: Math.round(r.width),
            h: Math.round(r.height),
            // Visually hidden helpers (the sr-only skip link) are clipped away
            // until focused, so they are not touch targets to measure.
            clipped: getComputedStyle(el).clipPath !== 'none',
          };
        })
        .filter((c) => c.w > 0 && c.h > 0 && !c.clipped);
      const small = controls.filter((c) => c.w < 44 || c.h < 44);
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        controlCount: controls.length,
        small,
      };
    });
    record(
      'mobile-390',
      mobile.scrollWidth <= mobile.clientWidth && mobile.small.length === 0,
      `scrollW=${mobile.scrollWidth}/${mobile.clientWidth}, ${mobile.controlCount} controls, ${mobile.small.length} under 44px${mobile.small.length ? `: ${mobile.small.map((c) => `${c.label} ${c.w}x${c.h}`).join('; ')}` : ''}`,
    );
    await mCtx.close();

    // --- navigator.vibrate absent -------------------------------------------
    const vCtx = await browser.newContext();
    await vCtx.addInitScript(() => {
      try {
        delete Navigator.prototype.vibrate;
      } catch {
        // Non-configurable in this engine; the DOM check below still applies.
      }
    });
    const vPage = await vCtx.newPage();
    wire(vPage);
    await vPage.goto(BASE, { waitUntil: 'load' });
    await vPage.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });
    const vCheck = await vPage.evaluate(() => {
      const html = document.documentElement.innerHTML.toLowerCase();
      return {
        vibrateAbsent: typeof navigator.vibrate === 'undefined',
        mentions: html.includes('vibrat') || html.includes('unsupported'),
      };
    });
    record(
      'vibrate-absent',
      vCheck.vibrateAbsent && !vCheck.mentions,
      `navigator.vibrate undefined=${vCheck.vibrateAbsent}, DOM mention=${vCheck.mentions}`,
    );
    await vCtx.close();

    // --- cross-context checks ------------------------------------------------
    record(
      'console-clean',
      consoleIssues.length === 0,
      `${consoleIssues.length} error/warning(s)${consoleIssues.length ? `: ${consoleIssues.slice(0, 3).join(' | ')}` : ''}`,
    );
    record(
      'requests-clean',
      failedRequests.length === 0 && externalRequests.length === 0,
      `${failedRequests.length} failed, ${externalRequests.length} non-local${failedRequests.length ? `; failed: ${failedRequests.slice(0, 2).join(', ')}` : ''}${externalRequests.length ? `; external: ${externalRequests.slice(0, 2).join(', ')}` : ''}`,
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

async function run() {
  try {
    await main();
  } catch (err) {
    record('smoke-crash', false, String(err?.message ?? err));
  }

  const total = assertions.length;
  const passed = assertions.filter((a) => a.ok).length;
  const failed = assertions.filter((a) => !a.ok);
  const detail =
    failed.length === 0
      ? `${passed}/${total} assertions passed`
      : `failed: ${failed.map((a) => `${a.name} (${a.detail})`).join(' | ')}`.slice(0, 220);

  const width = Math.max(6, ...assertions.map((a) => a.name.length));
  process.stderr.write(`\n${'STEP'.padEnd(width)}  RESULT  DETAIL\n${'-'.repeat(width + 60)}\n`);
  for (const a of assertions) {
    process.stderr.write(`${a.name.padEnd(width)}  ${a.ok ? 'PASS' : 'FAIL'}    ${a.detail}\n`);
  }
  process.stderr.write(`\nSmoke: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${detail})\n`);

  process.stdout.write(
    JSON.stringify({
      summary: { total, passed, failed: failed.length, detail },
      assertions,
    }) + '\n',
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
}

await run();
