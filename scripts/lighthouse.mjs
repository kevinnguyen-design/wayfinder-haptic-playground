#!/usr/bin/env node
/**
 * Lighthouse (mobile) thresholds — the gate fails below 95/95/95/90.
 *
 * Runs Lighthouse against `vite preview` and prints Performance, Accessibility,
 * Best Practices and SEO scores. If no Chrome/Chromium binary can be found, it
 * prints "skipped" and exits 0.
 *
 * A single Lighthouse run on a shared CI runner is noisy, so the score is the
 * median of three runs. The thresholds themselves are unchanged; the median
 * only removes run-to-run variance (a fast run cannot hide a slow one).
 *
 * stdout: JSON report. stderr: human line.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4174;
const BASE = `http://127.0.0.1:${PORT}`;

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const THRESHOLDS = {
  performance: 95,
  accessibility: 95,
  'best-practices': 95,
  seo: 90,
};
const RUNS = 3;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const hit = candidates.find((c) => existsSync(c));
  if (hit) return hit;
  // Fall back to Playwright's bundled Chromium when installed.
  const pwChromium = probePlaywrightChromium();
  return pwChromium && existsSync(pwChromium) ? pwChromium : null;
}

function probePlaywrightChromium() {
  const res = spawnSync(
    process.execPath,
    [
      '-e',
      "import('playwright').then(m=>process.stdout.write(m.chromium.executablePath())).catch(()=>{})",
    ],
    { cwd: root, encoding: 'utf8' },
  );
  return (res.stdout ?? '').trim() || null;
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

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function scoresOf(lhr) {
  const scores = {};
  for (const cat of CATEGORIES) {
    const value = lhr.categories?.[cat]?.score;
    scores[cat] = value == null ? 'n/a' : Math.round(value * 100);
  }
  return scores;
}

function finish(result) {
  process.stderr.write(
    result.skipped
      ? `Lighthouse: skipped (${result.reason})\n`
      : `Lighthouse (mobile): ${CATEGORIES.map((c) => `${c} ${result.scores[c]}`).join(' · ')} ` +
          `(min ${Object.values(THRESHOLDS).join('/')})` +
          `${result.runs ? ` · runs ${result.runs.map((r) => r.performance ?? 'n/a').join('/')}` : ''}` +
          `${result.ok ? '' : ` — ${result.reason ?? 'below threshold'}`}\n`,
  );
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.skipped || result.ok ? 0 : 1;
}

function runOnce(chromePath, cli) {
  const outFile = join(tmpdir(), `wayfinder-lighthouse-${process.pid}.json`);
  rmSync(outFile, { force: true });
  const res = spawnSync(
    process.execPath,
    [
      cli,
      BASE + '/',
      `--only-categories=${CATEGORIES.join(',')}`,
      '--output=json',
      `--output-path=${outFile}`,
      '--quiet',
      `--chrome-path=${chromePath}`,
      '--chrome-flags=--headless=new --disable-gpu --no-sandbox --disable-dev-shm-usage',
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CHROME_PATH: chromePath },
      timeout: 180_000,
    },
  );

  if (res.status !== 0 || !existsSync(outFile)) {
    const err = (res.stderr || res.stdout || 'unknown lighthouse failure').trim().slice(0, 200);
    return { error: `lighthouse run failed: ${err}` };
  }

  try {
    const lhr = JSON.parse(readFileSync(outFile, 'utf8'));
    return { lhr };
  } catch (err) {
    return { error: `lighthouse report unreadable: ${String(err?.message ?? err).slice(0, 120)}` };
  } finally {
    rmSync(outFile, { force: true });
  }
}

function diagnostics(lhr) {
  const failingAudits = Object.entries(lhr.audits ?? {})
    .filter(
      ([, audit]) =>
        typeof audit.score === 'number' &&
        audit.score < 1 &&
        audit.scoreDisplayMode !== 'notApplicable' &&
        audit.scoreDisplayMode !== 'informative',
    )
    .sort((a, b) => (a[1].score ?? 1) - (b[1].score ?? 1))
    .slice(0, 4)
    .map(([id, audit]) => `${id}=${audit.displayValue ?? audit.score}`);
  const longTasks = (lhr.audits?.['long-tasks']?.details?.items ?? [])
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 3)
    .map((task) => `${Math.round(task.duration)}ms@${Math.round(task.startTime)}ms`);
  return { failingAudits, longTasks };
}

async function main() {
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    finish({
      skipped: false,
      ok: false,
      scores: {},
      low: CATEGORIES,
      reason: 'dist/index.html missing — run npm run build first',
    });
    return;
  }

  const chromePath = findChrome();
  if (!chromePath) {
    finish({ skipped: true, reason: 'no Chrome/Chromium binary found' });
    return;
  }

  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: root, stdio: 'ignore' },
  );

  try {
    if (!(await waitForPreview())) {
      finish({
        skipped: false,
        ok: false,
        scores: {},
        low: CATEGORIES,
        reason: `vite preview did not answer on ${BASE}`,
      });
      return;
    }

    const cli = join(root, 'node_modules', 'lighthouse', 'cli', 'index.js');
    const attempts = [];
    for (let i = 0; i < RUNS; i += 1) {
      const attempt = runOnce(chromePath, cli);
      if (attempt.error) {
        finish({ skipped: false, ok: false, scores: {}, low: CATEGORIES, reason: attempt.error });
        return;
      }
      attempts.push(attempt.lhr);
    }

    const scores = {};
    for (const cat of CATEGORIES) scores[cat] = median(attempts.map((lhr) => scoresOf(lhr)[cat]));
    const runs = attempts.map((lhr) => scoresOf(lhr));

    const low = CATEGORIES.filter((category) => {
      const value = Number(scores[category]);
      return !Number.isFinite(value) || value < THRESHOLDS[category];
    });

    const worst = attempts.reduce((a, b) =>
      scoresOf(a).performance <= scoresOf(b).performance ? a : b,
    );
    const { failingAudits, longTasks } = diagnostics(worst);
    const reasonParts = [];
    if (failingAudits.length > 0) reasonParts.push(`low audits: ${failingAudits.join('; ')}`);
    if (longTasks.length > 0) reasonParts.push(`long tasks: ${longTasks.join('; ')}`);

    finish({
      skipped: false,
      ok: low.length === 0,
      scores,
      runs,
      low,
      chrome: chromePath,
      // Diagnostics are only surfaced as a failure reason; a passing run keeps
      // the line short and the raw numbers in `diagnostics`.
      diagnostics: { failingAudits, longTasks },
      ...(low.length > 0 && reasonParts.length > 0 ? { reason: reasonParts.join(' · ') } : {}),
    });
  } catch (err) {
    finish({
      skipped: false,
      ok: false,
      scores: {},
      low: CATEGORIES,
      reason: String(err?.message ?? err).slice(0, 200),
    });
  } finally {
    server.kill();
  }
}

await main();
