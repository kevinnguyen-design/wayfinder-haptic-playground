#!/usr/bin/env node
/**
 * Deployment check for the Vercel build.
 *
 * - the configured host/base are the ones this project actually uses
 * - dist/ contains the entry document, social image, favicon, robots and sitemap
 * - every local asset URL in dist/index.html is root-relative and exists
 * - canonical/OG URLs point at SITE_URL
 * - the no-network report has zero violations and no third-party request hosts
 *
 * No deployment is performed and no live URL is contacted. `verify:live` does
 * that separately once a deployment exists.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const failures = [];
const pass = [];
const fail = (name, detail) => failures.push({ name, detail });
const ok = (name, detail) => pass.push({ name, detail });

function readConfig() {
  const text = readFileSync(join(root, 'src', 'config.ts'), 'utf8');
  return {
    siteUrl: text.match(/SITE_URL\s*=\s*'([^']+)'/)?.[1] ?? '',
    host: text.match(/host\s*:\s*'([^']+)'/)?.[1] ?? '',
    base: text.match(/base\s*:\s*'([^']+)'/)?.[1] ?? '',
  };
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function metaContent(html, key) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map((match) => match[0])
    .filter((tag) => {
      const name = tag.match(/\b(?:name|property)\s*=\s*"([^"]+)"/i)?.[1];
      return name === key;
    })
    .map((tag) => tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? '')[0];
}

function canonicalHref(html) {
  return [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((match) => match[0])
    .filter((tag) => /\brel\s*=\s*"canonical"/i.test(tag))
    .map((tag) => tag.match(/\bhref\s*=\s*"([^"]*)"/i)?.[1] ?? '')[0];
}

function main() {
  const config = readConfig();
  if (!/^https:\/\/[^/]+/i.test(config.siteUrl) || /\.example$/i.test(hostOf(config.siteUrl))) {
    fail('site-url', `SITE_URL is not a real https origin: ${config.siteUrl || '(missing)'}`);
  } else {
    ok('site-url', config.siteUrl);
  }
  if (config.host !== 'vercel' || config.base !== '/') {
    fail('host', `expected Vercel at "/", found host=${config.host || '?'} base=${config.base || '?'}`);
  } else {
    ok('host', 'Vercel, root base');
  }

  const viteConfig = readFileSync(join(root, 'vite.config.ts'), 'utf8');
  const baseMatch = viteConfig.match(/\bbase\s*:\s*['"]([^'"]+)['"]/);
  if (baseMatch && baseMatch[1] !== '/') {
    fail('vite-base', `vite.config.ts sets base to "${baseMatch[1]}"`);
  } else {
    ok('vite-base', 'root base');
  }

  for (const file of ['index.html', 'og.png', 'favicon.svg', 'robots.txt', 'sitemap.xml']) {
    if (!existsSync(join(dist, file))) fail('dist', `dist/${file} missing`);
  }
  if (failures.some((item) => item.name === 'dist')) return finish();

  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const localAssets = [];
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*"([^"]+)"/gi)) {
    const url = match[1];
    if (/^(?:https?:|data:|mailto:|#)/i.test(url)) continue;
    if (!url.startsWith('/')) {
      fail('base-path', `asset URL is not root-relative: ${url}`);
      continue;
    }
    const file = join(dist, url.split('?')[0].split('#')[0]);
    if (!existsSync(file)) fail('base-path', `asset does not exist: ${url}`);
    localAssets.push(url);
  }
  if (localAssets.length === 0) fail('base-path', 'no local script/link assets found in dist/index.html');
  else if (!failures.some((item) => item.name === 'base-path')) {
    ok('base-path', `${localAssets.length} root-relative asset(s)`);
  }

  const site = config.siteUrl.replace(/\/$/, '');
  const ogImage = metaContent(html, 'og:image');
  const canonical = canonicalHref(html);
  if (ogImage !== `${site}/og.png`) fail('og', `og:image is ${ogImage || '(missing)'}`);
  else ok('og', ogImage);
  if (canonical !== `${site}/`) fail('canonical', `canonical is ${canonical || '(missing)'}`);
  else ok('canonical', canonical);

  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  if (!robots.includes(`${site}/sitemap.xml`)) fail('robots', 'sitemap URL is not SITE_URL/sitemap.xml');
  else ok('robots', 'sitemap URL matches SITE_URL');
  if (!sitemap.includes(`<loc>${site}/</loc>`)) fail('sitemap', 'loc is not SITE_URL/');
  else ok('sitemap', 'loc matches SITE_URL');

  const network = spawnSync(
    process.execPath,
    [join(root, 'scripts', 'check-no-network.mjs'), '--json'],
    { cwd: root, encoding: 'utf8' },
  );
  let report = null;
  try {
    report = JSON.parse(network.stdout);
  } catch {
    report = null;
  }
  if (!report) {
    fail('no-network', 'could not parse check-no-network output');
  } else if (report.violations.length > 0) {
    fail('no-network', `${report.violations.length} violation(s)`);
  } else {
    const allowed = new Set([
      hostOf(config.siteUrl),
      'github.com',
      'www.github.com',
      'linkedin.com',
      'www.linkedin.com',
      'w3.org',
      'www.w3.org',
    ]);
    const external = report.requestTargets.filter((target) => !allowed.has(hostOf(target.url)));
    if (external.length > 0) {
      fail('no-network', `third-party request host(s): ${external.map((item) => item.url).join(', ')}`);
    } else {
      ok('no-network', `${report.requestTargets.length} request target(s), 0 third-party hosts`);
    }
  }

  finish();
}

function finish() {
  const report = {
    ok: failures.length === 0,
    checks: pass,
    failures,
    detail:
      failures.length === 0
        ? pass.map((item) => item.name).join(', ')
        : failures.map((item) => `${item.name}: ${item.detail}`).join('; '),
  };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  process.exitCode = report.ok ? 0 : 1;
}

main();
