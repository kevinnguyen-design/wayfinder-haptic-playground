#!/usr/bin/env node
/**
 * Phase 4 acceptance (Playwright, dev-only) against `vite preview`.
 * DOM / timing / storage / network assertions only — no screenshots or visual diff.
 *
 * Covers: 9 cue rows and playback, lazy picker assignment, presets, ambiguity
 * warnings, share round trip, hostile hash fallback, storage restore, hash
 * priority, throwing storage, JSON export/import, keyboard focus, axe, 390 px
 * layout, 44 px targets, console/network hygiene, and the separate picker chunk.
 *
 * stdout: JSON report. stderr: human table. Exit 0 only when all pass.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4175;
const BASE = `http://127.0.0.1:${PORT}`;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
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
const DEFAULT_ASSIGNMENTS = {
  start: 'soft-double-arm',
  continue: 'tick-soft',
  'slight-left': 'tick-L',
  'slight-right': 'tick-R',
  'turn-left': 'double-L',
  'turn-right': 'double-R',
  'u-turn': 'alternate-feet',
  'off-route': 'alarm-all',
  arrive: 'rising-three',
};

const assertions = [];
const record = (name, ok, detail) => assertions.push({ name, ok, detail });
const consoleIssues = [];
const failedRequests = [];
const externalRequests = [];

function wire(page) {
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') consoleIssues.push(`${type}: ${msg.text()}`);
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

async function openPage(browser, url = BASE, contextOptions = {}, initScript) {
  const context = await browser.newContext(contextOptions);
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  wire(page);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
  return { context, page };
}

async function rowPattern(page, cue) {
  return page.getAttribute(`[data-testid="cue-row"][data-cue="${cue}"]`, 'data-pattern-id');
}

async function allRows(page) {
  return page.$$eval('[data-testid="cue-row"]', (rows) =>
    Object.fromEntries(
      rows.map((row) => [row.getAttribute('data-cue'), row.getAttribute('data-pattern-id')]),
    ),
  );
}

async function waitForRow(page, cue, patternId, timeout = 8000) {
  await page.waitForFunction(
    ([cueId, pattern]) =>
      document
        .querySelector(`[data-testid="cue-row"][data-cue="${cueId}"]`)
        ?.getAttribute('data-pattern-id') === pattern,
    [cue, patternId],
    { timeout },
  );
}

async function openPicker(page, cue) {
  await page
    .locator(`[data-testid="cue-row"][data-cue="${cue}"] [data-testid="cue-change"]`)
    .click();
  await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'visible' });
}

async function assign(page, cue, patternId) {
  await openPicker(page, cue);
  await page.locator(`[data-testid="pattern-assign"][data-pattern-id="${patternId}"]`).click();
  await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'hidden' });
  await waitForRow(page, cue, patternId);
}

async function selectPreset(page, presetId) {
  await page.locator(`[data-testid="preset-button"][data-preset-id="${presetId}"]`).click();
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`[data-testid="preset-button"][data-preset-id="${id}"]`)
        ?.getAttribute('aria-pressed') === 'true',
    presetId,
    { timeout: 3000 },
  );
}

async function waitForStatus(page, text, timeout = 8000) {
  await page.waitForFunction(
    (needle) =>
      (document.querySelector('[data-testid="vocabulary-status"]')?.textContent ?? '').includes(
        needle,
      ),
    text,
    { timeout },
  );
}

async function waitForShare(page) {
  await page.waitForFunction(
    () =>
      location.hash.startsWith('#v=') ||
      !!document.querySelector('[data-testid="share-url"]'),
    undefined,
    { timeout: 8000 },
  );
  return page.evaluate(() => location.href);
}

function detail(err) {
  return String(err?.message ?? err).slice(0, 160);
}

async function runScenario(name, fn) {
  try {
    await fn();
  } catch (err) {
    record(name, false, detail(err));
  }
}

async function main() {
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    record('build-output', false, 'dist/index.html missing — run `npm run build` first');
    return;
  }

  const assets = readdirSync(join(root, 'dist', 'assets'));
  record(
    'picker-chunk',
    assets.some((name) => /^PatternPicker-[^/]+\.js$/.test(name)),
    assets.filter((name) => name.endsWith('.js')).join(', '),
  );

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

    await runScenario('rows-play', async () => {
      const { context, page } = await openPage(browser);
      try {
        const shape = await page.$$eval('[data-testid="cue-row"]', (rows) =>
          rows.map((row) => ({
            cue: row.getAttribute('data-cue'),
            pattern: row.getAttribute('data-pattern-id'),
            play: !!row.querySelector('[data-testid="cue-play"]'),
          })),
        );
        const okShape =
          shape.length === 9 &&
          CUE_IDS.every(
            (cue) =>
              shape.some((row) => row.cue === cue && row.pattern && row.play) &&
              shape.filter((row) => row.cue === cue).length === 1,
          );

        await page
          .locator('[data-testid="cue-row"][data-cue="off-route"] [data-testid="cue-play"]')
          .click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('[data-testid="vocabulary-list"]')
              ?.getAttribute('data-last-played') === 'off-route',
          undefined,
          { timeout: 3000 },
        );
        await page.waitForFunction(
          () =>
            ['insole-l', 'insole-r', 'armband'].every(
              (id) =>
                document
                  .querySelector(`[data-testid="channel-${id}"]`)
                  ?.getAttribute('data-active') === 'true',
            ),
          undefined,
          { timeout: 3000 },
        );
        const played = await page.getAttribute(
          '[data-testid="cue-row"][data-cue="off-route"]',
          'data-last-played',
        );

        // Every row's play button must be wired, not just the first one clicked.
        const deadButtons = [];
        for (const cue of CUE_IDS) {
          await page.locator(`[data-testid="cue-row"][data-cue="${cue}"] [data-testid="cue-play"]`).click();
          const observed = await page.evaluate(() => ({
            list: document
              .querySelector('[data-testid="vocabulary-list"]')
              ?.getAttribute('data-last-played'),
            row: document
              .querySelector('[data-testid="cue-row"][data-last-played="true"]')
              ?.getAttribute('data-cue'),
          }));
          if (observed.list !== cue || observed.row !== cue) deadButtons.push(cue);
        }
        record(
          'rows-play',
          okShape && played === 'true' && deadButtons.length === 0,
          `${shape.length} rows; last played=${played}; all three channels activated; dead play buttons=${deadButtons.length}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('picker-assign', async () => {
      const { context, page } = await openPage(browser);
      try {
        await openPicker(page, 'turn-left');
        const chips = await page.locator('[data-testid="pattern-chip"]').count();
        await page.locator('[data-testid="pattern-chip"][data-pattern-id="long-L"]').click();
        await page.locator('[data-testid="pattern-assign"][data-pattern-id="long-L"]').click();
        await waitForRow(page, 'turn-left', 'long-L');
        const customLabel = await page
          .locator('[data-testid="vocabulary-custom-label"]')
          .textContent();
        await page.waitForFunction(
          () => {
            const caption = document.querySelector('[data-testid="caption"]');
            return (
              caption?.getAttribute('data-cue') === 'turn-left' &&
              (caption.textContent ?? '').includes('one long pulse on the left foot')
            );
          },
          undefined,
          { timeout: 40_000 },
        );
        record(
          'picker-assign',
          chips === 16 && customLabel?.includes('Custom, based on'),
          `${chips} built-in chips; row=${await rowPattern(
            page,
            'turn-left',
          )}; hero caption used long-L`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('presets', async () => {
      const { context, page } = await openPage(browser);
      try {
        const presetIds = ['wayfinder-default', 'armband-only', 'insoles-only', 'echo'];
        const results = [];
        for (const presetId of presetIds) {
          await selectPreset(page, presetId);
          const warnings = await page.locator('[data-testid="cue-warning"]').count();
          const custom = await page.locator('[data-testid="vocabulary-custom-label"]').count();
          results.push({ presetId, warnings, custom });
        }
        const ok = results.every((item) => item.warnings === 0 && item.custom === 0);
        record(
          'presets',
          ok,
          results.map((item) => `${item.presetId}:${item.warnings}w`).join(', '),
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('ambiguity', async () => {
      const { context, page } = await openPage(browser);
      try {
        await assign(page, 'turn-right', 'double-L');
        const warnings = await page.$$eval('[data-testid="cue-warning"]', (nodes) =>
          nodes.map((node) => ({
            text: node.textContent ?? '',
            cue: node.closest('[data-cue]')?.getAttribute('data-cue') ?? '',
          })),
        );
        const both =
          warnings.some((w) => w.cue === 'turn-left' && /Right turn/.test(w.text)) &&
          warnings.some((w) => w.cue === 'turn-right' && /Left turn/.test(w.text));
        await assign(page, 'turn-right', 'double-R');
        const cleared = await page.locator('[data-testid="cue-warning"]').count();
        record(
          'ambiguity',
          warnings.length === 2 && both && cleared === 0,
          `${warnings.length} warning(s) on both rows, ${cleared} after fix`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('share', async () => {
      const context = await browser.newContext({
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      const page = await context.newPage();
      wire(page);
      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
      try {
        await assign(page, 'turn-left', 'long-L');
        await assign(page, 'arrive', 'tick-soft');
        const expected = await allRows(page);
        await page.locator('[data-testid="share"]').click();
        const href = await waitForShare(page);
        const clipboard = await page.evaluate(async () => {
          try {
            return await navigator.clipboard.readText();
          } catch {
            return '';
          }
        });
        const copiedOk = href.includes('#v=') && clipboard.includes('#v=');

        const other = await browser.newContext();
        const target = await other.newPage();
        wire(target);
        await target.goto(href, { waitUntil: 'load' });
        await target.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await target.waitForFunction(
          (rows) =>
            Object.entries(rows).every(
              ([cue, pattern]) =>
                document
                  .querySelector(`[data-testid="cue-row"][data-cue="${cue}"]`)
                  ?.getAttribute('data-pattern-id') === pattern,
            ),
          expected,
          { timeout: 10_000 },
        );
        const reproduced = await allRows(target);
        const equal =
          Object.keys(expected).length === 9 &&
          CUE_IDS.every((cue) => expected[cue] === reproduced[cue]);
        record(
          'share',
          copiedOk && equal,
          `copied=${clipboard.includes('#v=')}, href has #v=${href.includes(
            '#v=',
          )}, ${Object.keys(reproduced).length} rows reproduced`,
        );
        await other.close();
      } finally {
        await context.close();
      }
    });

    await runScenario('garbage-hash', async () => {
      const { context, page } = await openPage(browser, `${BASE}/#v=garbage`);
      try {
        const rows = await allRows(page);
        const status = await page.locator('[data-testid="vocabulary-status"]').count();
        const equal = CUE_IDS.every((cue) => rows[cue] === DEFAULT_ASSIGNMENTS[cue]);
        record(
          'garbage-hash',
          equal && status === 0,
          `default rows=${equal}, status nodes=${status}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('reload-and-hash-priority', async () => {
      const { context, page } = await openPage(browser);
      try {
        await assign(page, 'turn-left', 'long-L');
        await page.reload({ waitUntil: 'load' });
        await page.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await waitForRow(page, 'turn-left', 'long-L');
        const restored = await rowPattern(page, 'turn-left');

        const helper = await browser.newContext();
        const helperPage = await helper.newPage();
        wire(helperPage);
        await helperPage.goto(BASE, { waitUntil: 'load' });
        await helperPage.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await selectPreset(helperPage, 'echo');
        await helperPage.locator('[data-testid="share"]').click();
        const echoUrl = await waitForShare(helperPage);
        await helper.close();

        // A fresh document in the same context keeps storage but reloads hydration.
        const hashPage = await context.newPage();
        wire(hashPage);
        await hashPage.goto(echoUrl, { waitUntil: 'load' });
        await hashPage.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await waitForRow(hashPage, 'turn-left', 'echo-L');
        const hashWon = await rowPattern(hashPage, 'turn-left');
        record(
          'reload-and-hash-priority',
          restored === 'long-L' && hashWon === 'echo-L',
          `reload=${restored}, hash wins=${hashWon}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('throwing-storage', async () => {
      const { context, page } = await openPage(browser, BASE, {}, () => {
        Storage.prototype.getItem = function blocked() {
          throw new Error('storage blocked');
        };
        Storage.prototype.setItem = function blocked() {
          throw new Error('storage blocked');
        };
        Storage.prototype.removeItem = function blocked() {
          throw new Error('storage blocked');
        };
      });
      try {
        const count = await page.locator('[data-testid="cue-row"]').count();
        await page
          .locator('[data-testid="cue-row"][data-cue="start"] [data-testid="cue-play"]')
          .click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('[data-testid="vocabulary-list"]')
              ?.getAttribute('data-last-played') === 'start',
          undefined,
          { timeout: 3000 },
        );
        record('throwing-storage', count === 9, `${count} rows; play works with storage blocked`);
      } finally {
        await context.close();
      }
    });

    await runScenario('export-import', async () => {
      const { context, page } = await openPage(browser);
      try {
        await assign(page, 'turn-left', 'long-L');
        const before = await allRows(page);
        const downloadPromise = page.waitForEvent('download');
        await page.locator('[data-testid="export"]').click();
        const download = await downloadPromise;
        const downloadPath = await download.path();
        if (!downloadPath) throw new Error('download path missing');
        const exported = readFileSync(downloadPath, 'utf8');

        await selectPreset(page, 'echo');
        await page.locator('[data-testid="import-input"]').setInputFiles({
          name: 'wayfinder-vocabulary.json',
          mimeType: 'application/json',
          buffer: Buffer.from(exported),
        });
        await waitForStatus(page, 'Vocabulary imported.');
        await waitForRow(page, 'turn-left', 'long-L');
        const roundTrip = await allRows(page);

        const beforeInvalid = await allRows(page);
        await page.locator('[data-testid="import-input"]').setInputFiles({
          name: 'broken.json',
          mimeType: 'application/json',
          buffer: Buffer.from('{ not json'),
        });
        // Deterministic friendly message from the codec, not just "something changed".
        await waitForStatus(page, 'File is not a valid JSON vocabulary.');
        const afterInvalid = await allRows(page);
        const unchanged = CUE_IDS.every((cue) => beforeInvalid[cue] === afterInvalid[cue]);
        const equal = CUE_IDS.every((cue) => before[cue] === roundTrip[cue]);
        record(
          'export-import',
          equal && unchanged,
          `round trip=${equal}, invalid import unchanged=${unchanged}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('picker-keyboard', async () => {
      const { context, page } = await openPage(browser);
      try {
        const opener = page.locator(
          '[data-testid="cue-row"][data-cue="turn-left"] [data-testid="cue-change"]',
        );
        await opener.focus();
        await page.keyboard.press('Enter');
        await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'visible' });
        const firstFocus = await page.evaluate(
          () => document.activeElement?.getAttribute('data-testid') ?? '',
        );
        await page.keyboard.press('Tab');
        const tabFocus = await page.evaluate(
          () => document.activeElement?.getAttribute('data-testid') ?? '',
        );
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'hidden' });
        await page.waitForFunction(
          () => {
            const active = document.activeElement;
            return (
              active?.getAttribute('data-testid') === 'cue-change' &&
              active.closest('[data-cue]')?.getAttribute('data-cue') === 'turn-left'
            );
          },
          undefined,
          { timeout: 3000 },
        );
        record(
          'picker-keyboard',
          firstFocus.startsWith('pattern-') && tabFocus.startsWith('pattern-'),
          `opened focus=${firstFocus}, Tab focus=${tabFocus}, Escape returned to opener`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('picker-responsive-axe', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 390, height: 844 },
      });
      try {
        await openPicker(page, 'turn-left');
        const layout = await page.evaluate(() => {
          const dialog = document.querySelector('[data-testid="pattern-picker"]');
          const rect = dialog?.getBoundingClientRect();
          const controls = [...(dialog?.querySelectorAll('button, input, select, textarea') ?? [])]
            .map((el) => {
              const r = el.getBoundingClientRect();
              return { label: (el.textContent ?? el.getAttribute('aria-label') ?? '').slice(0, 18), w: Math.round(r.width), h: Math.round(r.height) };
            })
            .filter((c) => c.w > 0 && c.h > 0);
          return {
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            dialogWidth: Math.round(rect?.width ?? 0),
            small: controls.filter((c) => c.w < 44 || c.h < 44),
          };
        });
        const light = await new AxeBuilder({ page }).analyze();
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(400);
        const dark = await new AxeBuilder({ page }).analyze();
        const describe = (result) =>
          result.violations.length === 0
            ? '0'
            : result.violations.map((v) => `${v.id}:${v.nodes.length}`).join(',');
        record(
          'picker-responsive-axe',
          layout.scrollWidth <= layout.clientWidth &&
            layout.dialogWidth <= 390 &&
            layout.small.length === 0 &&
            light.violations.length === 0 &&
            dark.violations.length === 0,
          `390px scroll=${layout.scrollWidth}/${layout.clientWidth}, dialog=${layout.dialogWidth}px, small=${layout.small.length}, axe light=${describe(light)} dark=${describe(dark)}`,
        );
      } finally {
        await context.close();
      }
    });

    record(
      'console-clean',
      consoleIssues.length === 0,
      `${consoleIssues.length} error/warning(s)${
        consoleIssues.length ? `: ${consoleIssues.slice(0, 3).join(' | ')}` : ''
      }`,
    );
    record(
      'requests-clean',
      failedRequests.length === 0 && externalRequests.length === 0,
      `${failedRequests.length} failed, ${externalRequests.length} non-local`,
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
    record('phase4-crash', false, detail(err));
  }

  const total = assertions.length;
  const failed = assertions.filter((a) => !a.ok);
  const detailText =
    failed.length === 0
      ? `${assertions.length}/${total} assertions passed`
      : `failed: ${failed.map((a) => `${a.name} (${a.detail})`).join(' | ')}`.slice(0, 240);

  const width = Math.max(6, ...assertions.map((a) => a.name.length));
  process.stderr.write(`\n${'STEP'.padEnd(width)}  RESULT  DETAIL\n${'-'.repeat(width + 60)}\n`);
  for (const a of assertions) {
    process.stderr.write(`${a.name.padEnd(width)}  ${a.ok ? 'PASS' : 'FAIL'}    ${a.detail}\n`);
  }
  process.stderr.write(
    `\nPhase 4: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${detailText})\n`,
  );

  process.stdout.write(
    JSON.stringify({
      summary: { total, passed: total - failed.length, failed: failed.length, detail: detailText },
      assertions,
    }) + '\n',
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
}

await run();
