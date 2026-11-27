#!/usr/bin/env node
/**
 * Phase 6 acceptance (Playwright, dev-only) against `vite preview`.
 *
 * Covers the firmware modal (lazy chunk, option switching, clipboard success
 * and fallback, Escape/focus return), document meta and og.png, axe in light and
 * dark with the modal open, and a PerformanceObserver layout-shift budget.
 *
 * stdout: JSON report. stderr: human table. Exit 0 only when all pass.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4177;
const BASE = `http://127.0.0.1:${PORT}`;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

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
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  return false;
}

async function openPage(browser, contextOptions = {}, initScript) {
  const context = await browser.newContext(contextOptions);
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  wire(page);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="firmware-open"]', { timeout: 15_000 });
  return { context, page };
}

async function openFirmware(page) {
  await page.locator('[data-testid="firmware-open"]').click();
  await page.waitForSelector('[data-testid="firmware-modal"]', { state: 'visible' });
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="firmware-code"]')?.textContent ?? '').length > 100,
    undefined,
    { timeout: 8000 },
  );
}

async function firmwareCode(page) {
  return (await page.textContent('[data-testid="firmware-code"]')) ?? '';
}

async function focusReturned(page) {
  try {
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('data-testid') === 'firmware-open',
      undefined,
      { timeout: 2000 },
    );
    return true;
  } catch {
    return false;
  }
}

function tagAttr(tag, name) {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return match?.[1] ?? '';
}

function metaContent(html, key) {
  const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  return tags
    .filter((tag) => tagAttr(tag, 'name') === key || tagAttr(tag, 'property') === key)
    .map((tag) => tagAttr(tag, 'content'));
}

function pngSize(path) {
  const buffer = readFileSync(path);
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function describeAxe(result) {
  return result.violations.length === 0
    ? '0'
    : result.violations.map((v) => `${v.id}:${v.nodes.length}`).join(',');
}

const clsProbe = () => {
  window.__cls = 0;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    // The assertion fails below if the observer never ran.
  }
};

function detail(err) {
  return String(err?.message ?? err).slice(0, 180);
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

  const config = readFileSync(join(root, 'src', 'config.ts'), 'utf8');
  const siteUrl = config.match(/SITE_URL\s*=\s*'([^']+)'/)?.[1];
  if (!siteUrl) throw new Error('SITE_URL missing from src/config.ts');

  await runScenario('meta', async () => {
    const html = readFileSync(join(root, 'dist', 'index.html'), 'utf8');
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
    const description = metaContent(html, 'description')[0] ?? '';
    const ogTitle = metaContent(html, 'og:title')[0] ?? '';
    const ogDescription = metaContent(html, 'og:description')[0] ?? '';
    const ogImage = metaContent(html, 'og:image')[0] ?? '';
    const ogUrl = metaContent(html, 'og:url')[0] ?? '';
    const twitterCard = metaContent(html, 'twitter:card')[0] ?? '';
    const canonical =
      [...html.matchAll(/<link\b[^>]*>/gi)]
        .map((match) => match[0])
        .filter((tag) => tagAttr(tag, 'rel') === 'canonical')
        .map((tag) => tagAttr(tag, 'href'))[0] ?? '';
    const themeColors = metaContent(html, 'theme-color');
    const favicon =
      [...html.matchAll(/<link\b[^>]*>/gi)]
        .map((match) => match[0])
        .filter((tag) => tagAttr(tag, 'rel') === 'icon')
        .map((tag) => tagAttr(tag, 'href'))[0] ?? '';
    const modulePreloads = [
      ...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*>/gi),
    ].length;
    const hasStylesheet = /<link\b[^>]*rel="stylesheet"[^>]*>/i.test(html);

    const absolute = (value) => {
      try {
        return /^https?:\/\//i.test(value) && new URL(value).origin === new URL(siteUrl).origin;
      } catch {
        return false;
      }
    };

    record(
      'meta',
      title.length > 0 &&
        description.length > 0 &&
        ogTitle === title &&
        ogDescription.length > 0 &&
        ogImage === `${siteUrl}/og.png` &&
        absolute(ogImage) &&
        ogUrl === `${siteUrl}/` &&
        absolute(ogUrl) &&
        twitterCard === 'summary_large_image' &&
        canonical === `${siteUrl}/` &&
        absolute(canonical) &&
        themeColors.length === 2 &&
        favicon === '/favicon.svg' &&
        modulePreloads > 0 &&
        hasStylesheet,
      `title=${title.length}ch; og:image=${ogImage}; canonical=${canonical}; twitter=${twitterCard}; theme=${themeColors.length}; favicon=${favicon}; modulepreload=${modulePreloads}; stylesheet=${hasStylesheet}`,
    );
  });

  await runScenario('og-image', async () => {
    const path = join(root, 'public', 'og.png');
    if (!existsSync(path)) throw new Error('public/og.png missing — run `npm run og`');
    const size = pngSize(path);
    const bytes = statSync(path).size;
    record(
      'og-image',
      !!size && size.width === 1200 && size.height === 630 && bytes < 300 * 1024,
      `${size ? `${size.width}x${size.height}` : 'not a PNG'}, ${(bytes / 1024).toFixed(1)} KB`,
    );
  });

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

    await runScenario('document-structure', async () => {
      const { context, page } = await openPage(browser);
      try {
        const structure = await page.evaluate(() => {
          const visible = (el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden'
            );
          };
          const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(
            visible,
          );
          const levels = headings.map((heading) => Number(heading.tagName.slice(1)));
          const headingOrder =
            levels.length > 0 &&
            levels[0] === 1 &&
            levels.every((level, index) => index === 0 || level <= levels[index - 1] + 1);

          const mainCount = document.querySelectorAll('main').length;
          const regions = [
            ...document.querySelectorAll('main, nav, footer, section[aria-labelledby]'),
          ];
          const regionsLabelled = regions.every((region) => {
            const id = region.getAttribute('aria-labelledby');
            return !id || !!document.getElementById(id)?.textContent?.trim();
          });

          const controls = [
            ...document.querySelectorAll('button, a[href], input, select, textarea'),
          ].filter(visible);
          const hasName = (el) => {
            if (el.getAttribute('aria-label')?.trim()) return true;
            const labelledBy = el.getAttribute('aria-labelledby');
            if (
              labelledBy &&
              labelledBy
                .split(/\s+/)
                .every((id) => document.getElementById(id)?.textContent?.trim())
            ) {
              return true;
            }
            if (el.labels && [...el.labels].some((label) => label.textContent?.trim())) return true;
            if (el.tagName === 'BUTTON' || el.tagName === 'A') {
              return (
                (el.textContent ?? '').trim().length > 0 ||
                !!el.querySelector('img[alt]:not([alt=""])')
              );
            }
            return false;
          };
          const unlabeled = controls
            .filter((el) => !hasName(el))
            .map((el) => (el.textContent ?? '').trim().slice(0, 24) || el.tagName);

          const tabbables = [
            ...document.querySelectorAll(
              'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
            ),
          ].filter((el) => visible(el) && !el.hasAttribute('disabled'));
          tabbables.forEach((el, index) => el.setAttribute('data-focus-probe', String(index)));

          return {
            h1: document.querySelectorAll('h1').length,
            levels,
            headingOrder,
            mainCount,
            regionsLabelled,
            controls: controls.length,
            unlabeled,
            tabbables: tabbables.length,
          };
        });

        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        const sequence = [];
        for (let index = 0; index < Math.min(structure.tabbables, 8); index++) {
          await page.keyboard.press('Tab');
          sequence.push(
            await page.evaluate(() => {
              const active = document.activeElement;
              return active instanceof HTMLElement
                ? Number(active.getAttribute('data-focus-probe'))
                : Number.NaN;
            }),
          );
        }
        const focusOrder =
          sequence.length > 0 &&
          sequence[0] === 0 &&
          sequence.every((value, index) => index === 0 || value === sequence[index - 1] + 1);

        record(
          'document-structure',
          structure.h1 === 1 &&
            structure.headingOrder &&
            structure.mainCount === 1 &&
            structure.regionsLabelled &&
            structure.unlabeled.length === 0 &&
            focusOrder,
          `h1=${structure.h1}; headings=${structure.levels.join(',')}; main=${structure.mainCount}; regions=${structure.regionsLabelled}; controls=${structure.controls}; unlabeled=${structure.unlabeled.length}; tab order=${sequence.join('>')}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('firmware-modal', async () => {
      const { context, page } = await openPage(browser);
      const chunkRequests = [];
      page.on('request', (request) => {
        if (/\/assets\/FirmwareModal-[^/]+\.js/.test(request.url())) chunkRequests.push(request.url());
      });
      try {
        const before = chunkRequests.length;
        const initialResources = await page.evaluate(() =>
          performance.getEntriesByType('resource').map((entry) => entry.name),
        );
        const chunkAbsentInitially = !initialResources.some((url) =>
          /\/assets\/FirmwareModal-[^/]+\.js/.test(url),
        );
        await openFirmware(page);
        const after = chunkRequests.length;
        const realtimeLra = await firmwareCode(page);
        const codeTag = await page.evaluate(
          () => document.querySelector('[data-testid="firmware-code"]')?.tagName ?? '',
        );

        await page.locator('[data-testid="firmware-mode-effects"]').click();
        await page.waitForFunction(
          () =>
            (document.querySelector('[data-testid="firmware-code"]')?.textContent ?? '').includes(
              'DRV2605_MODE_INTTRIG',
            ),
          undefined,
          { timeout: 3000 },
        );
        const effectsLra = await firmwareCode(page);

        await page.locator('[data-testid="firmware-motor-ERM"]').click();
        await page.waitForFunction(
          () =>
            (document.querySelector('[data-testid="firmware-code"]')?.textContent ?? '').includes(
              'selectLibrary(1)',
            ),
          undefined,
          { timeout: 3000 },
        );
        const effectsErm = await firmwareCode(page);

        const cues = [
          'start',
          'continue',
          'slight_left',
          'slight_right',
          'turn_left',
          'turn_right',
          'u_turn',
          'off_route',
          'arrive',
        ];
        const allCueFunctions = cues.every((cue) =>
          effectsErm.includes(`void cue_${cue}() {`),
        );

        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-testid="firmware-modal"]', { state: 'hidden' });
        const focusAfterClose = await focusReturned(page);

        record(
          'firmware-modal',
          before === 0 &&
            chunkAbsentInitially &&
            after === 1 &&
            realtimeLra.includes('DRV2605_MODE_REALTIME') &&
            realtimeLra.includes('void playCue(CueId cue) {') &&
            realtimeLra.includes('// Generated by the Wayfinder Haptic Playground.') &&
            codeTag === 'PRE' &&
            realtimeLra.includes(
              '// TODO: map to your I2C multiplexer port or driver instance.',
            ) &&
            effectsLra !== realtimeLra &&
            effectsLra.includes('0x80 |') &&
            effectsLra.includes('// verify against TI DRV2605L datasheet') &&
            effectsErm !== effectsLra &&
            allCueFunctions &&
            focusAfterClose,
          `chunk before=${before}, after=${after}; absent initially=${chunkAbsentInitially}; modes differ=${effectsLra !== realtimeLra}; motors differ=${effectsErm !== effectsLra}; cues=${allCueFunctions}; pre=${codeTag}; focus=${focusAfterClose}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('firmware-copy', async () => {
      const { context, page } = await openPage(browser, {
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      try {
        await openFirmware(page);
        const code = await firmwareCode(page);
        await page.bringToFront();
        await page.locator('[data-testid="firmware-copy"]').click();
        await page.waitForFunction(
          () =>
            (document.querySelector('[data-testid="firmware-status"]')?.textContent ?? '').includes(
              'copied',
            ),
          undefined,
          { timeout: 4000 },
        );
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        // Windows clipboard normalises newlines to CRLF; compare the text itself.
        const normalised = copied.replace(/\r\n/g, '\n');
        record(
          'firmware-copy',
          normalised === code &&
            (await page.locator('[data-testid="firmware-fallback"]').count()) === 0,
          `clipboard ${copied.length} chars; matches=${normalised === code}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('firmware-fallback', async () => {
      const { context, page } = await openPage(
        browser,
        {},
        () => {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
              writeText: () => Promise.reject(new Error('denied')),
              readText: () => Promise.reject(new Error('denied')),
            },
          });
        },
      );
      try {
        await openFirmware(page);
        const code = await firmwareCode(page);
        await page.locator('[data-testid="firmware-copy"]').click();
        await page.waitForSelector('[data-testid="firmware-fallback"]', { state: 'visible' });
        const fallback = await page.inputValue('[data-testid="firmware-fallback"]');
        const status = (await page.textContent('[data-testid="firmware-status"]')) ?? '';
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-testid="firmware-modal"]', { state: 'hidden' });
        const focusOk = await focusReturned(page);
        record(
          'firmware-fallback',
          fallback === code && status.includes('Select the code') && focusOk,
          `fallback ${fallback.length} chars; matches=${fallback === code}; focus=${focusOk}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('firmware-axe', async () => {
      const { context, page } = await openPage(browser);
      try {
        await openFirmware(page);
        const light = await new AxeBuilder({ page }).analyze();
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(500);
        const dark = await new AxeBuilder({ page }).analyze();
        record(
          'firmware-axe',
          light.violations.length === 0 && dark.violations.length === 0,
          `light=${describeAxe(light)}, dark=${describeAxe(dark)}`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('firmware-mobile', async () => {
      const { context, page } = await openPage(browser, {
        viewport: { width: 390, height: 844 },
      });
      try {
        await openFirmware(page);
        const layout = await page.evaluate(() => {
          const doc = document.documentElement;
          const dialog = document.querySelector('[data-testid="firmware-modal"]');
          const controls = [...(dialog?.querySelectorAll('button, textarea, [role="button"]') ?? [])]
            .map((el) => {
              const rect = el.getBoundingClientRect();
              return {
                label: (el.textContent ?? '').trim().slice(0, 16) || el.tagName,
                w: Math.round(rect.width),
                h: Math.round(rect.height),
              };
            })
            .filter((control) => control.w > 0 && control.h > 0);
          return {
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            small: controls.filter((control) => control.w < 44 || control.h < 44),
          };
        });
        record(
          'firmware-mobile',
          layout.scrollWidth <= layout.clientWidth && layout.small.length === 0,
          `390px scroll ${layout.scrollWidth}/${layout.clientWidth}; ${layout.small.length} control(s) under 44px`,
        );
      } finally {
        await context.close();
      }
    });

    await runScenario('layout-shift', async () => {
      const { context, page } = await openPage(
        browser,
        { viewport: { width: 390, height: 844 } },
        clsProbe,
      );
      try {
        await page.waitForTimeout(1200);
        const cls = await page.evaluate(() => window.__cls ?? -1);
        record(
          'layout-shift',
          cls >= 0 && cls < 0.05,
          `CLS ${cls.toFixed(3)} (limit 0.05)`,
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
    record('phase6-crash', false, detail(err));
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
    `\nPhase 6: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${detailText})\n`,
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
