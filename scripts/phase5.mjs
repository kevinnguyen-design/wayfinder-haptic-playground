#!/usr/bin/env node
/**
 * Phase 5 acceptance (Playwright, dev-only) against `vite preview`.
 * DOM / timing / storage / network assertions only — no screenshots or visual diff.
 *
 * Covers: built-in duplicate-and-assign, live validation (gap and over-length),
 * pointer drag/resize/snap, keyboard editing with aria-live, custom pattern
 * persistence and share, waypoint limits, seeded random routes, cue sequencing,
 * wander/recovery, speed/pause/reset, 390 px layout and 44 px hit areas, axe in
 * light and dark with the editor open and closed, and the lazy editor chunk.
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
const PORT = 4176;
const BASE = `http://127.0.0.1:${PORT}`;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const ROUTE_MAX = 12;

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

async function waitForRow(page, cue, patternId, timeout = 10_000) {
  await page.waitForFunction(
    ([cueId, pattern]) =>
      document
        .querySelector(`[data-testid="cue-row"][data-cue="${cueId}"]`)
        ?.getAttribute('data-pattern-id') === pattern,
    [cue, patternId],
    { timeout },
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

async function openNewEditor(page) {
  await page.locator('[data-testid="new-pattern"]').click();
  await page.waitForSelector('[data-testid="pattern-editor"]', { state: 'visible' });
}

async function openEditorForCue(page, cue) {
  await page
    .locator(`[data-testid="cue-row"][data-cue="${cue}"] [data-testid="cue-edit"]`)
    .click();
  await page.waitForSelector('[data-testid="pattern-editor"]', { state: 'visible' });
}

async function closeEditor(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="pattern-editor"]', { state: 'hidden' });
}

async function tapLane(page, channel, fraction) {
  const lane = page.locator(`[data-testid="lane-${channel}"]`);
  await lane.scrollIntoViewIfNeeded();
  const box = await lane.boundingBox();
  if (!box) throw new Error(`lane ${channel} has no box`);
  await page.mouse.click(box.x + box.width * fraction, box.y + box.height * 0.7);
  await page.waitForTimeout(80);
}

async function dragBlock(page, locator, dx) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('block has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(120);
}

async function dragHandle(page, locator, dx) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('handle has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(120);
}

async function eventAttr(page, index, attr) {
  const value = await page
    .locator('[data-testid="event-block"]')
    .nth(index)
    .getAttribute(attr);
  return Number(value);
}

async function issueTexts(page) {
  return page.locator('[data-testid="editor-issues"] li').allTextContents();
}

async function setRunning(page, running) {
  const current =
    (await page.getAttribute('[data-testid="route-builder"]', 'data-running')) === 'true';
  if (current !== running) {
    await page.locator('[data-testid="route-play-pause"]').click();
  }
  await page.waitForFunction(
    (want) =>
      document.querySelector('[data-testid="route-builder"]')?.getAttribute('data-running') ===
      (want ? 'true' : 'false'),
    running,
    { timeout: 3000 },
  );
}

async function clearRoute(page) {
  await page.locator('[data-testid="route-clear"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="route-builder"]')?.getAttribute('data-waypoints') ===
      '0',
    undefined,
    { timeout: 3000 },
  );
}

async function stageScreenPoint(page, x, y) {
  return page.evaluate(
    ([vx, vy]) => {
      const svg = document.querySelector('[data-testid="stage"] svg');
      if (!(svg instanceof SVGSVGElement)) throw new Error('stage svg missing');
      const ctm = svg.getScreenCTM();
      if (!ctm) throw new Error('stage svg has no screen CTM');
      const point = new DOMPoint(vx, vy).matrixTransform(ctm);
      return { x: point.x, y: point.y };
    },
    [x, y],
  );
}

async function waypointCentre(page, index) {
  return page.evaluate((idx) => {
    const marker = document.querySelector(
      `[data-testid="waypoint-marker"][data-waypoint-index="${idx}"]`,
    );
    if (!marker) throw new Error(`waypoint marker ${idx} missing`);
    const rect = marker.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, index);
}

async function waypointViewBoxCentre(page, index) {
  return page.evaluate((idx) => {
    const svg = document.querySelector('[data-testid="stage"] svg');
    const marker = document.querySelector(
      `[data-testid="waypoint-marker"][data-waypoint-index="${idx}"]`,
    );
    if (!(svg instanceof SVGSVGElement) || !marker) {
      throw new Error(`waypoint marker ${idx} missing`);
    }
    const ctm = svg.getScreenCTM();
    if (!ctm) throw new Error('stage svg has no screen CTM');
    const rect = marker.getBoundingClientRect();
    const point = new DOMPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    ).matrixTransform(ctm.inverse());
    return { x: point.x, y: point.y };
  }, index);
}

async function waitForWaypointCount(page, count) {
  await page.waitForFunction(
    (want) =>
      document.querySelector('[data-testid="route-builder"]')?.getAttribute('data-waypoints') ===
      String(want),
    count,
    { timeout: 3000 },
  );
}

async function stageMarginPoint(page) {
  return page.evaluate(() => {
    const svg = document.querySelector('[data-testid="stage"] svg');
    if (!(svg instanceof SVGSVGElement)) throw new Error('stage svg missing');
    const ctm = svg.getScreenCTM();
    if (!ctm) throw new Error('stage svg has no screen CTM');
    const rect = svg.getBoundingClientRect();
    const topLeft = new DOMPoint(0, 0).matrixTransform(ctm);
    const bottomRight = new DOMPoint(360, 480).matrixTransform(ctm);
    const gaps = [
      {
        name: 'left',
        gap: topLeft.x - rect.left,
        x: rect.left + (topLeft.x - rect.left) / 2,
        y: (topLeft.y + bottomRight.y) / 2,
      },
      {
        name: 'right',
        gap: rect.right - bottomRight.x,
        x: rect.right - (rect.right - bottomRight.x) / 2,
        y: (topLeft.y + bottomRight.y) / 2,
      },
      {
        name: 'top',
        gap: topLeft.y - rect.top,
        x: (topLeft.x + bottomRight.x) / 2,
        y: rect.top + (topLeft.y - rect.top) / 2,
      },
      {
        name: 'bottom',
        gap: rect.bottom - bottomRight.y,
        x: (topLeft.x + bottomRight.x) / 2,
        y: rect.bottom - (rect.bottom - bottomRight.y) / 2,
      },
    ].sort((a, b) => b.gap - a.gap);
    return gaps[0];
  });
}

async function placeWaypoint(page, fx, fy, expectCount) {
  const svg = page.locator('[data-testid="stage"] svg');
  await svg.scrollIntoViewIfNeeded();
  const point = await stageScreenPoint(page, fx * 360, fy * 480);
  await page.mouse.click(point.x, point.y);
  if (expectCount !== undefined) {
    await page.waitForFunction(
      (want) =>
        document.querySelector('[data-testid="route-builder"]')?.getAttribute('data-waypoints') ===
        String(want),
      expectCount,
      { timeout: 3000 },
    );
  } else {
    await page.waitForTimeout(150);
  }
}

async function placeRoute(page, points) {
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    await placeWaypoint(page, point[0] / 360, point[1] / 480, i + 1);
  }
}

async function captionCue(page) {
  return page.getAttribute('[data-testid="caption"]', 'data-cue');
}

async function waitForCue(page, cue, timeout = 15_000) {
  await page.waitForFunction(
    (want) =>
      document.querySelector('[data-testid="caption"]')?.getAttribute('data-cue') === want,
    cue,
    { timeout },
  );
}

async function observeCues(page, timeout = 25_000) {
  const seen = [];
  let last = null;
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const cue = await captionCue(page);
    if (cue && cue !== last) {
      seen.push(cue);
      last = cue;
      if (cue === 'arrive') break;
    }
    await page.waitForTimeout(50);
  }
  return seen;
}

async function walkerDistanceToPath(page) {
  return page.evaluate(() => {
    const coord =
      [...document.querySelectorAll('[data-testid="stage"] span')]
        .map((span) => span.textContent ?? '')
        .find((text) => /X\s+\d+/.test(text)) ?? '';
    const match = coord.match(/X\s+(\d+)\s*·\s*Y\s+(\d+)/);
    const points = (
      document.querySelector('[data-testid="stage"] polyline')?.getAttribute('points') ?? ''
    )
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((pair) => pair.split(',').map(Number));
    if (!match || points.length < 2) return null;
    const p = { x: Number(match[1]), y: Number(match[2]) };
    let best = Infinity;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t =
        len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / len2));
      best = Math.min(best, Math.hypot(p.x - (a[0] + t * dx), p.y - (a[1] + t * dy)));
    }
    return best;
  });
}

async function walkerCoords(page) {
  return page.evaluate(() => {
    const coord =
      [...document.querySelectorAll('[data-testid="stage"] span')]
        .map((span) => span.textContent ?? '')
        .find((text) => /X\s+\d+/.test(text)) ?? '';
    const match = coord.match(/X\s+(\d+)\s*·\s*Y\s+(\d+)/);
    return match ? `${match[1]},${match[2]}` : null;
  });
}

async function measureControls(page, rootSelector) {
  return page.evaluate((selector) => {
    const root = selector ? document.querySelector(selector) : document;
    const controls = [
      ...(root?.querySelectorAll('button, input, select, textarea, [role="button"]') ?? []),
      ...(root?.querySelectorAll('[data-testid="event-block"], [data-testid="event-handle"]') ??
        []),
    ]
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          label:
            (el.getAttribute('data-testid') ??
              (el.textContent ?? '').trim() ??
              el.getAttribute('aria-label') ??
              el.tagName).slice(0, 24),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        };
      })
      .filter((control) => control.w > 0 && control.h > 0);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      small: controls.filter((control) => control.w < 44 || control.h < 44),
    };
  }, rootSelector);
}

function describeAxe(result) {
  return result.violations.length === 0
    ? '0'
    : result.violations.map((v) => `${v.id}:${v.nodes.length}`).join(',');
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
  const indexHtml = readFileSync(join(root, 'dist', 'index.html'), 'utf8');
  record(
    'editor-chunk',
    assets.some((name) => /^PatternEditor-[^/]+\.js$/.test(name)) &&
      !indexHtml.includes('PatternEditor'),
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

    await runScenario('duplicate-assign', async () => {
      const { context, page } = await openPage(browser);
      try {
        const builtinId = await rowPattern(page, 'turn-right');
        if (!builtinId) throw new Error('turn-right has no pattern');
        await openEditorForCue(page, 'turn-right');
        const title = await page.textContent('#pattern-editor-title');
        const note = await page.textContent('[data-testid="pattern-editor"]');
        if (!title?.includes('Duplicate and edit') || !note?.includes('read-only')) {
          throw new Error('built-in did not open as a read-only duplicate');
        }
        await page.locator('[data-testid="editor-name"]').fill('Right buzz');
        await page
          .locator('[data-testid="editor-description"]')
          .fill('a sharp right buzz');
        const before = await page.locator('[data-testid="event-block"]').count();
        await tapLane(page, 'insole-l', 0.15);
        await tapLane(page, 'armband', 0.55);
        const after = await page.locator('[data-testid="event-block"]').count();
        if (after !== before + 2) throw new Error(`expected +2 events, got ${after - before}`);
        await page.locator('[data-testid="editor-save"]').click();
        await page.waitForSelector('[data-testid="pattern-editor"]', { state: 'hidden' });
        await waitForStatus(page, 'Created Right buzz');
        const customId = await rowPattern(page, 'turn-right');
        if (!customId || customId === builtinId || !customId.startsWith('right-buzz-')) {
          throw new Error(`row did not switch to the custom copy (${customId})`);
        }
        await page.waitForFunction(
          () => {
            const caption = document.querySelector('[data-testid="caption"]');
            return (
              caption?.getAttribute('data-cue') === 'turn-right' &&
              (caption.textContent ?? '').includes('a sharp right buzz')
            );
          },
          undefined,
          { timeout: 45_000 },
        );

        // The built-in itself must still exist and be assignable.
        await page
          .locator('[data-testid="cue-row"][data-cue="turn-left"] [data-testid="cue-change"]')
          .click();
        await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'visible' });
        const builtinStillThere = await page
          .locator(`[data-testid="pattern-chip"][data-pattern-id="${builtinId}"]`)
          .count();
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-testid="pattern-picker"]', { state: 'hidden' });

        // Reload keeps the custom pattern and its assignment.
        await page.reload({ waitUntil: 'load' });
        await page.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await waitForRow(page, 'turn-right', customId);
        const reloaded = await rowPattern(page, 'turn-right');

        // Share link reproduces the custom pattern in a fresh context.
        await page.locator('[data-testid="share"]').click();
        const href = await waitForShare(page);
        const other = await browser.newContext({
          permissions: ['clipboard-read', 'clipboard-write'],
        });
        const target = await other.newPage();
        wire(target);
        await target.goto(href, { waitUntil: 'load' });
        await target.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        await waitForRow(target, 'turn-right', customId);
        await target
          .locator('[data-testid="cue-row"][data-cue="turn-right"] [data-testid="cue-change"]')
          .click();
        await target.waitForSelector('[data-testid="pattern-picker"]', { state: 'visible' });
        const sharedChip = await target
          .locator(`[data-testid="pattern-chip"][data-pattern-id="${customId}"]`)
          .textContent();
        await target.keyboard.press('Escape');
        await target.waitForSelector('[data-testid="pattern-picker"]', { state: 'hidden' });
        await target.waitForFunction(
          () => {
            const caption = document.querySelector('[data-testid="caption"]');
            return (
              caption?.getAttribute('data-cue') === 'turn-right' &&
              (caption.textContent ?? '').includes('a sharp right buzz')
            );
          },
          undefined,
          { timeout: 45_000 },
        );
        await other.close();

        record(
          'duplicate-assign',
          builtinStillThere === 1 &&
            reloaded === customId &&
            (sharedChip ?? '').includes('a sharp right buzz'),
          `builtin ${builtinId} kept; custom ${customId}; reload=${reloaded}; share chip=${(sharedChip ?? '').slice(0, 32)}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('invalid-gap', async () => {
      const { context, page } = await openPage(browser);
      try {
        await openNewEditor(page);
        await page.locator('[data-testid="editor-name"]').fill('Gap test');
        await tapLane(page, 'insole-l', 0.02);
        await tapLane(page, 'insole-l', 0.5);
        if ((await page.locator('[data-testid="event-block"]').count()) !== 2) {
          throw new Error('expected two events');
        }
        const firstStart = await eventAttr(page, 0, 'data-start');
        const firstDuration = await eventAttr(page, 0, 'data-duration');
        const second = page.locator('[data-testid="event-block"]').nth(1);
        await second.focus();
        for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowLeft');
        const issues = await issueTexts(page);
        const gapError = issues.some((text) => text.includes('Leave at least 60 ms'));
        const blocked = await page.locator('[data-testid="editor-save"]').isDisabled();

        const target = firstStart + firstDuration + 60;
        for (let i = 0; i < Math.ceil(target / 10); i++) {
          await page.keyboard.press('ArrowRight');
        }
        await page.waitForFunction(
          () =>
            ![...document.querySelectorAll('[data-testid="editor-issues"] li')].some((node) =>
              (node.textContent ?? '').includes('Leave at least 60 ms'),
            ),
          undefined,
          { timeout: 3000 },
        );
        const enabled = !(await page.locator('[data-testid="editor-save"]').isDisabled());
        const fixedStart = await eventAttr(page, 1, 'data-start');
        record(
          'invalid-gap',
          gapError && blocked && enabled && fixedStart % 10 === 0 && fixedStart >= target,
          `gap error=${gapError}, blocked=${blocked}, fixed start=${fixedStart}, enabled=${enabled}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('invalid-overlong', async () => {
      const { context, page } = await openPage(browser);
      try {
        await page.waitForFunction(() => !!window.__wayfinderTest, undefined, { timeout: 5000 });
        await page.evaluate(() => {
          window.__wayfinderTest.openPattern({
            id: 'overlong-test',
            name: 'Overlong test',
            description: 'runs past the axis',
            builtin: false,
            events: [
              { channel: 'insole-l', startMs: 1000, durationMs: 600, intensity: 0.7, shape: 'flat' },
            ],
          });
        });
        await page.waitForSelector('[data-testid="pattern-editor"]', { state: 'visible' });
        const issues = await issueTexts(page);
        const lengthError = issues.some((text) =>
          text.includes('Keep the whole pattern under 1500 ms. This runs 1600 ms.'),
        );
        const blocked = await page.locator('[data-testid="editor-save"]').isDisabled();
        await page.locator('[data-testid="event-block"]').first().focus();
        await page.keyboard.press('ArrowLeft');
        await page.waitForFunction(
          () =>
            ![...document.querySelectorAll('[data-testid="editor-issues"] li')].some((node) =>
              (node.textContent ?? '').includes('Keep the whole pattern under 1500 ms'),
            ),
          undefined,
          { timeout: 3000 },
        );
        const enabled = !(await page.locator('[data-testid="editor-save"]').isDisabled());
        const start = await eventAttr(page, 0, 'data-start');
        await closeEditor(page);
        record(
          'invalid-overlong',
          lengthError && blocked && enabled && start === 900,
          `length error=${lengthError}, blocked=${blocked}, fixed start=${start}, enabled=${enabled}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('pointer-snap-short', async () => {
      const { context, page } = await openPage(browser);
      try {
        await openNewEditor(page);
        await tapLane(page, 'insole-r', 0.2);
        const laneBox = await page.locator('[data-testid="lane-insole-r"]').boundingBox();
        if (!laneBox) throw new Error('lane has no box');
        const block = page.locator('[data-testid="event-block"]').first();
        const start0 = await eventAttr(page, 0, 'data-start');
        await dragBlock(page, block, 37);
        const start1 = await eventAttr(page, 0, 'data-start');
        if (start1 === start0 || start1 % 10 !== 0) {
          throw new Error(`body drag not snapped: ${start0} -> ${start1}`);
        }

        const duration0 = await eventAttr(page, 0, 'data-duration');
        let endHandle = page.locator('[data-testid="event-handle"][data-handle="end"]');
        await dragHandle(page, endHandle, 37);
        const duration1 = await eventAttr(page, 0, 'data-duration');
        if (duration1 === duration0 || duration1 % 10 !== 0) {
          throw new Error(`resize not snapped: ${duration0} -> ${duration1}`);
        }

        // Shrink to roughly 30 ms, then prove the body still moves it.
        const shrinkPx = Math.max(8, ((duration1 - 30) / 1500) * laneBox.width);
        endHandle = page.locator('[data-testid="event-handle"][data-handle="end"]');
        await dragHandle(page, endHandle, -shrinkPx);
        const duration2 = await eventAttr(page, 0, 'data-duration');
        if (duration2 < 20 || duration2 > 40 || duration2 % 10 !== 0) {
          throw new Error(`short resize gave ${duration2} ms`);
        }
        const start2 = await eventAttr(page, 0, 'data-start');
        await dragBlock(page, block, 40);
        const start3 = await eventAttr(page, 0, 'data-start');
        const duration3 = await eventAttr(page, 0, 'data-duration');
        const moved = start3 !== start2;
        const keptDuration = duration3 === duration2;
        if (!moved || !keptDuration || start3 % 10 !== 0) {
          throw new Error(
            `short body drag moved=${moved} kept=${keptDuration} start=${start2}->${start3} dur=${duration2}->${duration3}`,
          );
        }
        record(
          'pointer-snap-short',
          true,
          `start ${start0}->${start1}; duration ${duration0}->${duration1}; short ${duration2} ms moved ${start2}->${start3} without resizing`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('keyboard-editor', async () => {
      const { context, page } = await openPage(browser);
      try {
        await openNewEditor(page);
        await tapLane(page, 'armband', 0.3);
        const block = page.locator('[data-testid="event-block"]').first();
        const start0 = await eventAttr(page, 0, 'data-start');
        const duration0 = await eventAttr(page, 0, 'data-duration');
        await block.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(80);
        const start1 = await eventAttr(page, 0, 'data-start');
        const movedText = (await page.textContent('[data-testid="editor-announcer"]')) ?? '';
        await page.keyboard.press('Shift+ArrowRight');
        await page.waitForTimeout(80);
        const duration1 = await eventAttr(page, 0, 'data-duration');
        const resizedText = (await page.textContent('[data-testid="editor-announcer"]')) ?? '';
        const live = await page.getAttribute('[data-testid="editor-announcer"]', 'aria-live');
        await page.keyboard.press('Delete');
        await page.waitForTimeout(80);
        const left = await page.locator('[data-testid="event-block"]').count();
        const deletedText = (await page.textContent('[data-testid="editor-announcer"]')) ?? '';
        const emptyIssue = (await issueTexts(page)).some((text) =>
          text.includes('Add at least one event'),
        );
        record(
          'keyboard-editor',
          start1 === start0 + 10 &&
            duration1 === duration0 + 10 &&
            movedText.includes('Moved') &&
            resizedText.includes('Resized') &&
            live === 'polite' &&
            left === 0 &&
            deletedText.includes('Deleted') &&
            emptyIssue,
          `start ${start0}->${start1}, duration ${duration0}->${duration1}, deleted=${left === 0}, live=${live}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('waypoints-random', async () => {
      const { context, page } = await openPage(browser);
      try {
        await setRunning(page, false);
        for (let i = 0; i < ROUTE_MAX; i++) {
          const fx = 0.12 + (i % 4) * 0.25;
          const fy = 0.15 + Math.floor(i / 4) * 0.3;
          await placeWaypoint(page, fx, fy, i + 1);
        }
        const accepted = await page.getAttribute('[data-testid="route-builder"]', 'data-waypoints');
        await placeWaypoint(page, 0.5, 0.95);
        const still = await page.getAttribute('[data-testid="route-builder"]', 'data-waypoints');
        const notice = (await page.textContent('[data-testid="route-notice"]')) ?? '';

        await clearRoute(page);
        const cleared = await page.getAttribute('[data-testid="route-builder"]', 'data-waypoints');
        const clearedHint = (await page.textContent('[data-testid="route-hint"]')) ?? '';

        await page.evaluate(() => {
          window.__realDateNow = Date.now;
          Date.now = () => 424242;
        });
        await page.locator('[data-testid="route-random"]').click();
        await page.waitForSelector('[data-testid="stage"] polyline', { timeout: 3000 });
        const first = await page.getAttribute('[data-testid="stage"] polyline', 'points');
        await page.locator('[data-testid="route-random"]').click();
        await page.waitForTimeout(120);
        const second = await page.getAttribute('[data-testid="stage"] polyline', 'points');
        await page.evaluate(() => {
          Date.now = window.__realDateNow;
          delete window.__realDateNow;
        });
        const randomCount = first ? first.trim().split(/\s+/).length : 0;
        record(
          'waypoints-random',
          accepted === '12' &&
            still === '12' &&
            notice.includes('Maximum 12') &&
            cleared === '0' &&
            clearedHint.includes('Place at least 2') &&
            !!first &&
            first === second &&
            randomCount >= 5 &&
            randomCount <= 8,
          `12 accepted, 13th=${still} (${notice.slice(0, 28)}), clear=${cleared}, random repeat=${first === second}, points=${randomCount}`,
        );
      } finally {
        await context.close();
      }
    });

    const pointerViewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 720 },
      { width: 1920, height: 400 },
    ];
    const pointerFractions = [
      [0.15, 0.2],
      [0.5, 0.2],
      [0.85, 0.2],
      [0.15, 0.5],
      [0.5, 0.5],
      [0.85, 0.5],
      [0.15, 0.8],
      [0.5, 0.8],
      [0.85, 0.8],
    ];
    for (const viewport of pointerViewports) {
      await runScenario(`stage-pointer-${viewport.width}x${viewport.height}`, async () => {
        const { context, page } = await openPage(browser, BASE, {
          viewport: { width: viewport.width, height: viewport.height },
        });
        try {
          await setRunning(page, false);
          await clearRoute(page);
          const errors = [];
          for (let index = 0; index < pointerFractions.length; index++) {
            await page.locator('[data-testid="stage"] svg').scrollIntoViewIfNeeded();
            const [fx, fy] = pointerFractions[index];
            const click = await stageScreenPoint(page, fx * 360, fy * 480);
            await page.mouse.click(click.x, click.y);
            await waitForWaypointCount(page, index + 1);
            await page.waitForSelector(
              `[data-testid="waypoint-marker"][data-waypoint-index="${index}"]`,
              { state: 'visible' },
            );
            const centre = await waypointCentre(page, index);
            errors.push(Math.hypot(centre.x - click.x, centre.y - click.y));
          }
          const worst = Math.max(...errors);
          record(
            `stage-pointer-${viewport.width}x${viewport.height}`,
            worst <= 3,
            `max error=${worst.toFixed(2)}px; ${errors.map((e) => e.toFixed(1)).join(',')}`,
          );
        } finally {
          await context.close();
        }
      });
    }

    await runScenario('stage-letterbox-reject', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 1920, height: 400 },
      });
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await page.locator('[data-testid="stage"] svg').scrollIntoViewIfNeeded();
        const margin = await stageMarginPoint(page);
        if (margin.gap < 8) throw new Error(`no letterbox margin: ${margin.gap.toFixed(1)}px`);
        await page.mouse.click(margin.x, margin.y);
        await page.waitForTimeout(150);
        const count = await page.getAttribute(
          '[data-testid="route-builder"]',
          'data-waypoints',
        );
        record(
          'stage-letterbox-reject',
          count === '0',
          `${margin.name} margin=${margin.gap.toFixed(1)}px, waypoints=${count}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('stage-child-target', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 768, height: 1024 },
      });
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await placeWaypoint(page, 0.3, 0.3, 1);
        const marker = page.locator(
          '[data-testid="waypoint-marker"][data-waypoint-index="0"]',
        );
        const box = await marker.boundingBox();
        if (!box) throw new Error('existing marker has no box');
        const click = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await page.mouse.click(click.x, click.y);
        await waitForWaypointCount(page, 2);
        const centre = await waypointCentre(page, 1);
        const error = Math.hypot(centre.x - click.x, centre.y - click.y);
        record(
          'stage-child-target',
          error <= 3,
          `child target centre error=${error.toFixed(2)}px`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('stage-resize', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 390, height: 844 },
      });
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await placeWaypoint(page, 0.25, 0.25, 1);
        await placeWaypoint(page, 0.75, 0.75, 2);
        const before = [
          await waypointViewBoxCentre(page, 0),
          await waypointViewBoxCentre(page, 1),
        ];
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.waitForTimeout(150);
        const after = [
          await waypointViewBoxCentre(page, 0),
          await waypointViewBoxCentre(page, 1),
        ];
        const drift = Math.max(
          ...before.flatMap((point, index) => [
            Math.abs(point.x - after[index].x),
            Math.abs(point.y - after[index].y),
          ]),
        );
        await page.locator('[data-testid="stage"] svg').scrollIntoViewIfNeeded();
        const click = await stageScreenPoint(page, 300, 120);
        await page.mouse.click(click.x, click.y);
        await waitForWaypointCount(page, 3);
        const centre = await waypointCentre(page, 2);
        const error = Math.hypot(centre.x - click.x, centre.y - click.y);
        record(
          'stage-resize',
          drift <= 0.75 && error <= 3,
          `stored drift=${drift.toFixed(2)} units, new click error=${error.toFixed(2)}px`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('stage-touch', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      });
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await page.locator('[data-testid="stage"] svg').scrollIntoViewIfNeeded();
        const tap = await stageScreenPoint(page, 150, 300);
        await page.touchscreen.tap(tap.x, tap.y);
        await waitForWaypointCount(page, 1);
        const centre = await waypointCentre(page, 0);
        const error = Math.hypot(centre.x - tap.x, centre.y - tap.y);
        record('stage-touch', error <= 3, `tap error=${error.toFixed(2)}px`);
      } finally {
        await context.close();
      }
    });

    await runScenario('stage-keyboard', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 390, height: 844 },
      });
      try {
        await setRunning(page, false);
        await clearRoute(page);
        const stageInput = page.locator('[data-testid="stage"] [role="application"]');
        await stageInput.focus();
        const keys = [
          'ArrowUp',
          'Enter',
          'ArrowRight',
          'Enter',
          'ArrowDown',
          'Enter',
          'ArrowLeft',
          'Enter',
        ];
        let placed = 0;
        for (const key of keys) {
          await page.keyboard.press(key);
          if (key === 'Enter') {
            placed++;
            await waitForWaypointCount(page, placed);
          }
        }
        const centres = [];
        for (let index = 0; index < placed; index++) {
          centres.push(await waypointViewBoxCentre(page, index));
        }
        const unique = new Set(centres.map((point) => `${point.x},${point.y}`)).size;
        const announcement = (await page.textContent('[data-testid="stage-announcer"]')) ?? '';
        const observed = observeCues(page, 25_000);
        await setRunning(page, true);
        const seen = await observed;
        record(
          'stage-keyboard',
          placed === 4 &&
            unique === 4 &&
            announcement.includes('Waypoint 4 placed') &&
            seen[0] === 'start' &&
            seen.some((cue) => cue.startsWith('turn-')) &&
            seen.at(-1) === 'arrive',
          `placed=${placed}, unique=${unique}, announce="${announcement}", cues=${seen.join(' → ') || 'none'}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('route-cues', async () => {
      const { context, page } = await openPage(browser);
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await placeRoute(page, [
          [120, 400],
          [120, 250],
          [280, 250],
        ]);
        await setRunning(page, true);
        const seen = await observeCues(page, 25_000);
        const expected = ['start', 'turn-right', 'arrive'];
        record(
          'route-cues',
          seen.join(',') === expected.join(','),
          `custom route cues: ${seen.join(' → ') || 'none'}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('route-wander', async () => {
      const { context, page } = await openPage(browser);
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await placeRoute(page, [
          [60, 420],
          [300, 420],
          [300, 120],
        ]);
        await setRunning(page, true);
        await waitForCue(page, 'start', 5000);
        await page.locator('[data-testid="route-wander"]').click();
        await waitForCue(page, 'off-route', 5000);
        const away = await walkerDistanceToPath(page);
        let recovered = null;
        const deadline = Date.now() + 7000;
        while (Date.now() < deadline) {
          const distance = await walkerDistanceToPath(page);
          if (distance !== null && distance <= 12) {
            recovered = distance;
            break;
          }
          await page.waitForTimeout(120);
        }
        record(
          'route-wander',
          away !== null && away > 28 && recovered !== null,
          `off-route distance=${away === null ? '?' : away.toFixed(1)}, recovered=${recovered === null ? 'no' : recovered.toFixed(1)}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('route-speed-pause-reset', async () => {
      const { context, page } = await openPage(browser);
      try {
        await setRunning(page, false);
        await clearRoute(page);
        await placeRoute(page, [
          [60, 420],
          [300, 420],
        ]);
        await setRunning(page, true);
        const started1x = Date.now();
        await waitForCue(page, 'arrive', 15_000);
        const elapsed1x = Date.now() - started1x;

        await page.locator('[data-testid="route-speed-2"]').click();
        await waitForCue(page, 'start', 5000);
        const started2x = Date.now();
        await waitForCue(page, 'arrive', 15_000);
        const elapsed2x = Date.now() - started2x;
        const ratio = elapsed1x / Math.max(1, elapsed2x);

        await page.locator('[data-testid="route-reset"]').click();
        await page.waitForFunction(
          () =>
            document.querySelector('[data-testid="stage"]')?.getAttribute('data-route-mode') ===
            'demo',
          undefined,
          { timeout: 3000 },
        );
        await setRunning(page, false);
        const paused1 = await walkerCoords(page);
        await page.waitForTimeout(900);
        const paused2 = await walkerCoords(page);
        await setRunning(page, true);
        await page.waitForTimeout(900);
        const resumed = await walkerCoords(page);

        await page.locator('[data-testid="route-reset"]').click();
        await page.waitForTimeout(120);
        const mode = await page.getAttribute('[data-testid="stage"]', 'data-route-mode');
        const waypoints = await page.getAttribute('[data-testid="route-builder"]', 'data-waypoints');
        const demoPoints = await page.$$eval('[data-testid="stage"] polyline', (nodes) =>
          (nodes[0]?.getAttribute('points') ?? '').trim().split(/\s+/).filter(Boolean).length,
        );
        const hint = (await page.textContent('[data-testid="route-hint"]')) ?? '';

        record(
          'route-speed-pause-reset',
          ratio >= 1.5 &&
            ratio <= 2.5 &&
            paused1 === paused2 &&
            resumed !== paused2 &&
            mode === 'demo' &&
            waypoints === '0' &&
            demoPoints === 10 &&
            hint.includes('Demo loop'),
          `1x=${elapsed1x}ms, 2x=${elapsed2x}ms, ratio=${ratio.toFixed(2)}, paused=${paused1 === paused2}, resumed=${resumed !== paused2}, reset=${mode}/${waypoints}/${demoPoints}pts`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('responsive-axe', async () => {
      const { context, page } = await openPage(browser, BASE, {
        viewport: { width: 390, height: 844 },
      });
      try {
        const closedLayout = await measureControls(page);
        const closedLight = await new AxeBuilder({ page }).analyze();
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(400);
        const closedDark = await new AxeBuilder({ page }).analyze();
        await page.emulateMedia({ colorScheme: 'light' });
        await page.waitForTimeout(200);

        await openNewEditor(page);
        await tapLane(page, 'insole-l', 0.3);
        if ((await page.locator('[data-testid="event-handle"]').count()) !== 2) {
          throw new Error('selected event has no handles');
        }
        const openLayout = await measureControls(page, '[data-testid="pattern-editor"]');
        const openLight = await new AxeBuilder({ page }).analyze();
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(400);
        const openDark = await new AxeBuilder({ page }).analyze();
        await closeEditor(page);
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(300);
        const closedDarkAgain = await new AxeBuilder({ page }).analyze();

        record(
          'responsive-axe',
          closedLayout.scrollWidth <= closedLayout.clientWidth &&
            closedLayout.small.length === 0 &&
            openLayout.scrollWidth <= openLayout.clientWidth &&
            openLayout.small.length === 0 &&
            closedLight.violations.length === 0 &&
            openLight.violations.length === 0 &&
            openDark.violations.length === 0 &&
            closedDark.violations.length === 0 &&
            closedDarkAgain.violations.length === 0,
          `390px scroll ${closedLayout.scrollWidth}/${closedLayout.clientWidth} closed, ${openLayout.scrollWidth}/${openLayout.clientWidth} open; small=${closedLayout.small.length}/${openLayout.small.length}; axe closed=${describeAxe(closedLight)}/${describeAxe(closedDark)} open=${describeAxe(openLight)}/${describeAxe(openDark)}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('editor-requests', async () => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const requests = [];
      page.on('request', (req) => requests.push(req.url()));
      wire(page);
      try {
        await page.goto(BASE, { waitUntil: 'load' });
        await page.waitForSelector('[data-testid="cue-row"]', { timeout: 15_000 });
        const before = requests.filter((url) => /\/assets\/PatternEditor-[^/]+\.js/.test(url));
        await openNewEditor(page);
        await page.waitForTimeout(300);
        const after = requests.filter((url) => /\/assets\/PatternEditor-[^/]+\.js/.test(url));
        await closeEditor(page);
        record(
          'editor-requests',
          before.length === 0 && after.length === 1,
          `PatternEditor requests before=${before.length}, after open=${after.length}`,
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
    record('phase5-crash', false, detail(err));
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
    `\nPhase 5: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${detailText})\n`,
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
