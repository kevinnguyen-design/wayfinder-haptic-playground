#!/usr/bin/env node
/**
 * Live-deployment smoke test (Playwright, dev-only).
 *
 * Usage: npm run verify:live -- https://your-deployment.example
 *
 * Checks:
 *   1. the document loads with a title, hero and all nine cue rows
 *   2. console/page errors and failed requests stay at zero
 *   3. the hero caption changes cue while the demo runs
 *   4. a #v= share link reproduces every cue's data-pattern-id in a fresh context
 *   5. og:image returns 200 image/png at 1200x630
 *   6. the document response has a sane content type and no wildcard CORS
 *
 * Nothing is deployed here. The gate does not call this script; run it only
 * after the deployment is confirmed live.
 */
import { chromium } from 'playwright';

const target = process.argv[2];
if (!target || !/^https?:\/\//i.test(target)) {
  process.stderr.write('Usage: npm run verify:live -- https://your-deployment.example\n');
  process.exit(1);
}

const targetUrl = new URL(target);
const local = ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(targetUrl.hostname);
const assertions = [];
const record = (name, ok, detail) => assertions.push({ name, ok, detail });

function wire(page, issues) {
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      issues.console.push(`${msg.type()}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (error) => issues.console.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    issues.failed.push(`${request.url()} (${request.failure()?.errorText ?? 'failed'})`);
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return;
    }
    if (host !== targetUrl.hostname) issues.external.push(url);
  });
}

async function cueRows(page) {
  return page.$$eval('[data-testid="cue-row"]', (rows) =>
    Object.fromEntries(
      rows.map((row) => [row.getAttribute('data-cue'), row.getAttribute('data-pattern-id')]),
    ),
  );
}

async function main() {
  const issues = { console: [], failed: [], external: [] };
  const browser = await chromium.launch();
  let context;
  try {
    context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    wire(page, issues);

    const response = await page.goto(target, { waitUntil: 'load', timeout: 45_000 });
    if (!response) {
      record('load', false, 'no document response');
      return;
    }
    await page.waitForSelector('[data-testid="caption"]', { timeout: 20_000 });
    await page.waitForSelector('[data-testid="cue-row"]', { timeout: 20_000 });

    const basics = await page.evaluate(() => ({
      title: document.title.trim(),
      h1: document.querySelector('#hero-title')?.textContent?.trim() ?? '',
      stage: !!document.querySelector('[data-testid="stage"]'),
      rows: document.querySelectorAll('[data-testid="cue-row"]').length,
      caption: document.querySelector('[data-testid="caption"]')?.getAttribute('data-cue') ?? '',
      ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '',
    }));
    record(
      'load',
      basics.title.length > 0 && basics.h1.length > 0 && basics.stage && basics.rows === 9,
      `title="${basics.title}"; h1="${basics.h1}"; rows=${basics.rows}; stage=${basics.stage}`,
    );

    const cues = new Set();
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline && cues.size < 3) {
      const cue = await page.getAttribute('[data-testid="caption"]', 'data-cue');
      if (cue) cues.add(cue);
      await page.waitForTimeout(400);
    }
    record('hero-cues', cues.size >= 2, `${cues.size} distinct cue(s): ${[...cues].join(', ')}`);

    const before = await cueRows(page);
    await page.locator('[data-testid="share"]').click();
    await page.waitForFunction(() => location.hash.startsWith('#v='), undefined, {
      timeout: 15_000,
    });
    const shareUrl = await page.evaluate(() => location.href);
    const after = await cueRows(page);
    record(
      'share-write',
      shareUrl.includes('#v=') && JSON.stringify(before) === JSON.stringify(after),
      `${Object.keys(before).length} cue(s) in ${new URL(shareUrl).hash.length} hash chars`,
    );

    const fresh = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const freshPage = await fresh.newPage();
      await freshPage.goto(shareUrl, { waitUntil: 'load', timeout: 45_000 });
      await freshPage.waitForSelector('[data-testid="cue-row"]', { timeout: 20_000 });
      const reproduced = await cueRows(freshPage);
      const same =
        Object.keys(before).length === Object.keys(reproduced).length &&
        Object.entries(before).every(([cue, pattern]) => reproduced[cue] === pattern);
      record(
        'share-reproduce',
        same,
        same
          ? `${Object.keys(reproduced).length} cue pattern ids match`
          : `expected ${JSON.stringify(before)}, got ${JSON.stringify(reproduced)}`,
      );
    } finally {
      await fresh.close();
    }

    const ogUrl = new URL(basics.ogImage, target);
    const ogFetchUrl = local ? new URL(ogUrl.pathname + ogUrl.search, target).href : ogUrl.href;
    const ogResponse = await fetch(ogFetchUrl, { redirect: 'follow' });
    const ogBytes = new Uint8Array(await ogResponse.arrayBuffer());
    const png = ogBytes.length > 24 && ogBytes[0] === 0x89 && ogBytes[1] === 0x50;
    const width = png ? new DataView(ogBytes.buffer).getUint32(16) : 0;
    const height = png ? new DataView(ogBytes.buffer).getUint32(20) : 0;
    const contentType = ogResponse.headers.get('content-type') ?? '';
    record(
      'og-image',
      ogResponse.status === 200 &&
        contentType.includes('image/png') &&
        png &&
        width === 1200 &&
        height === 630,
      `${ogResponse.status} ${contentType}; ${width}x${height}`,
    );

    const headers = response.headers();
    const contentTypeHtml = (headers['content-type'] ?? '').includes('text/html');
    const wildcardCors = headers['access-control-allow-origin'] === '*';
    record(
      'headers',
      contentTypeHtml && !wildcardCors,
      `content-type=${headers['content-type'] ?? '(missing)'}; wildcard-cors=${wildcardCors}`,
    );

    record(
      'console',
      issues.console.length === 0 && issues.failed.length === 0,
      `${issues.console.length} console issue(s), ${issues.failed.length} failed request(s)`,
    );
    record(
      'requests',
      issues.external.length === 0,
      `${issues.external.length} third-party request(s)`,
    );
  } catch (error) {
    record('crash', false, String(error?.message ?? error).slice(0, 180));
  } finally {
    await context?.close();
    await browser.close();
  }

  const failed = assertions.filter((item) => !item.ok);
  const report = {
    url: target,
    local,
    ok: failed.length === 0 && assertions.length > 0,
    summary: {
      total: assertions.length,
      passed: assertions.length - failed.length,
      failed: failed.length,
      detail: `${assertions.length - failed.length}/${assertions.length} assertions passed`,
    },
    assertions,
  };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  process.stderr.write(
    `Live verification: ${report.ok ? 'PASS' : 'FAIL'} (${report.summary.detail}) ${target}\n`,
  );
  for (const item of assertions) {
    process.stderr.write(`  ${item.ok ? 'PASS' : 'FAIL'}  ${item.name}  ${item.detail}\n`);
  }
  process.exitCode = report.ok ? 0 : 1;
}

void main();
