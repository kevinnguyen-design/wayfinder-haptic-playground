#!/usr/bin/env node
/**
 * No-network check (brief section 2.3): the built app must not reference a
 * third-party host except the short allowlist: the GitHub and LinkedIn links
 * from `src/config.ts`, plus the SVG namespace.
 *
 * Only URLs that can actually cause a request are enforcement targets:
 * attribute values (src / href / srcset / poster / action), CSS `url()` and
 * `@import`, and JavaScript network APIs (fetch, dynamic import, WebSocket,
 * EventSource, Worker, sendBeacon, importScripts, addModule). Plain strings in
 * a library (React's error-link template, Tailwind's license banner) are listed
 * for transparency but do not fail: they are never fetched.
 *
 * Usage: node scripts/check-no-network.mjs [--json]
 * Exits 0 when every request target is allowlisted, 1 otherwise.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');

const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt', '.xml']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(extname(full))) out.push(full);
  }
  return out;
}

// Allowlist: GitHub + LinkedIn from config.ts, plus the SVG namespace host.
const config = readFileSync(join(root, 'src', 'config.ts'), 'utf8');
const link = (key) => {
  const match = config.match(new RegExp(`${key}\\s*:\\s*'([^']+)'`));
  return match?.[1];
};
const allowHosts = new Set(['www.w3.org', 'w3.org']);
for (const key of ['github', 'linkedin']) {
  const url = link(key);
  if (!url) continue;
  try {
    const host = new URL(url).hostname.toLowerCase();
    allowHosts.add(host);
    allowHosts.add(host.replace(/^www\./, ''));
  } catch {
    // Ignore malformed placeholder.
  }
}
// The canonical link points at the site's own future origin, not a third party.
const siteUrl = config.match(/SITE_URL\s*=\s*'([^']+)'/)?.[1];
if (siteUrl) {
  try {
    const host = new URL(siteUrl).hostname.toLowerCase();
    allowHosts.add(host);
    allowHosts.add(host.replace(/^www\./, ''));
  } catch {
    // Ignore malformed placeholder.
  }
}

const isAllowedHost = (host) => {
  const h = host.toLowerCase();
  return [...allowHosts].some((allowed) => h === allowed || h.endsWith('.' + allowed));
};

const ATTRIBUTE = /<[^>]*?\b(?:src|href|srcset|poster|action|formaction)\s*=\s*["']([^"']+)["'][^>]*>/gi;
const REQUEST_PATTERNS = [
  /\b(?:fetch|import|importScripts|addModule)\s*\(\s*['"`]([^'"`]+)['"`]/g,
  /\bnew\s+(?:WebSocket|EventSource|Worker|SharedWorker)\s*\(\s*['"`]([^'"`]+)['"`]/g,
  /\bnavigator\.sendBeacon\s*\(\s*['"`]([^'"`]+)['"`]/g,
  /\b(?:src|href)\s*=\s*['"`]([^'"`]+)['"`]/g,
  /url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/g,
  /@import\s+(?:url\()?\s*['"]?([^)'";\s]+)/g,
];
const ANY_URL = /https?:\/\/[^\s"'`()<>\\]+/g;

const files = walk(distDir);
const allHosts = new Map();
const requestTargets = [];
const violations = [];

const noteHost = (url, request) => {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return;
  }
  const entry = allHosts.get(host) ?? { host, count: 0, request: false };
  entry.count++;
  entry.request = entry.request || request;
  allHosts.set(host, entry);
  if (request && !isAllowedHost(host)) {
    violations.push({ host, url });
  }
};

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const requestUrls = new Set();

  for (const re of REQUEST_PATTERNS) {
    for (const match of text.matchAll(re)) requestUrls.add(match[1]);
  }
  for (const match of text.matchAll(ATTRIBUTE)) {
    for (const candidate of match[1].split(',')) requestUrls.add(candidate.trim().split(/\s+/)[0]);
  }

  for (const url of requestUrls) {
    if (!/^https?:\/\//i.test(url)) continue;
    requestTargets.push({ file: file.replace(root, '').split('\\').join('/'), url });
    noteHost(url, true);
  }

  // Record every URL string for transparency, without failing on string-only ones.
  for (const match of text.matchAll(ANY_URL)) {
    noteHost(match[0], false);
  }
}

const report = {
  filesScanned: files.length,
  requestTargets,
  hosts: [...allHosts.values()].sort((a, b) => a.host.localeCompare(b.host)),
  allowlist: [...allowHosts].sort(),
  violations,
};

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  process.stderr.write(
    `No-network check: ${requestTargets.length} request target(s), ${violations.length} violation(s)\n`,
  );
  for (const h of report.hosts) {
    process.stderr.write(`  ${h.host}  ${h.count} ref(s)  ${h.request ? 'REQUEST' : 'string only'}\n`);
  }
  process.stdout.write(JSON.stringify(report) + '\n');
}

process.exitCode = violations.length === 0 ? 0 : 1;
