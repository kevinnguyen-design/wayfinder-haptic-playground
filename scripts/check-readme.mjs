#!/usr/bin/env node
/**
 * README contract check (brief section 15).
 *
 * - required headings appear once, in order, with one h1
 * - exactly two marked TODO placeholders (GIF and board media)
 * - relative links and images resolve inside the repo
 * - absolute links stay on the site, GitHub or LinkedIn
 * - the live demo link is the configured SITE_URL
 *
 * The metrics region is checked separately by `readme-metrics.mjs --check`.
 * Exits 0 only when every check passes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readmePath = join(root, 'README.md');
const configPath = join(root, 'src', 'config.ts');

const REQUIRED_H2 = [
  'What this is',
  'Try this',
  'Design decisions',
  'From web to hardware',
  "How it's built",
  'Known limitations',
  'Run, test, build',
  'License',
];

const failures = [];
const pass = [];
const fail = (name, detail) => failures.push({ name, detail });
const ok = (name, detail) => pass.push({ name, detail });

function stripFences(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, '');
}

function lineOf(text, index) {
  return text.slice(0, index).split(/\r?\n/).length;
}

function readConfig() {
  const text = readFileSync(configPath, 'utf8');
  return {
    siteUrl: text.match(/SITE_URL\s*=\s*'([^']+)'/)?.[1] ?? '',
    github: text.match(/github\s*:\s*'([^']+)'/)?.[1] ?? '',
    linkedin: text.match(/linkedin\s*:\s*'([^']+)'/)?.[1] ?? '',
  };
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function allowedHosts(config) {
  const hosts = new Set();
  for (const url of [config.siteUrl, config.github, config.linkedin]) {
    const host = hostOf(url);
    if (!host) continue;
    hosts.add(host);
    hosts.add(host.replace(/^www\./, ''));
    hosts.add(`www.${host.replace(/^www\./, '')}`);
  }
  return hosts;
}

function checkHeadings(readme) {
  const visible = stripFences(readme);
  const headings = [...visible.matchAll(/^(#{1,6})\s+(.+?)\s*$/gm)].map((match) => ({
    level: match[1].length,
    text: match[2].trim(),
    line: lineOf(visible, match.index),
  }));
  const h1 = headings.filter((heading) => heading.level === 1);
  const h2 = headings.filter((heading) => heading.level === 2).map((heading) => heading.text);

  if (h1.length !== 1) fail('headings', `expected one h1, found ${h1.length}`);
  else if (h1[0].text !== 'Wayfinder') fail('headings', `h1 is "${h1[0].text}", expected "Wayfinder"`);

  const expected = REQUIRED_H2.join(' > ');
  const actual = h2.join(' > ');
  if (actual !== expected) {
    fail('headings', `h2 order is "${actual}", expected "${expected}"`);
  } else {
    ok('headings', `h1 + ${h2.length} sections in order`);
  }
}

function checkTodos(readme) {
  const todos = [...readme.matchAll(/\bTODO\b/g)];
  if (todos.length !== 2) {
    fail('todos', `expected exactly 2 TODO placeholders, found ${todos.length}`);
    return;
  }
  const marked = todos.map((match) => {
    const before = readme.lastIndexOf('<!--', match.index);
    const after = readme.indexOf('-->', match.index);
    return before >= 0 && after > match.index ? readme.slice(before, after + 3) : '';
  });
  const hasGif = marked.some((value) => /GIF/i.test(value));
  const hasBoard = marked.some((value) => /board|photo|video/i.test(value));
  if (!hasGif || !hasBoard) {
    fail('todos', 'the two TODOs must mark the hero GIF and the board photo/video');
    return;
  }
  ok('todos', 'two marked placeholders: GIF and board media');
}

function checkLinks(readme, config) {
  const visible = stripFences(readme);
  const allowed = allowedHosts(config);
  const links = [...visible.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)];
  const missing = [];
  const outside = [];
  let local = 0;

  for (const match of links) {
    const target = match[2];
    if (/^(?:#|mailto:|tel:)/i.test(target)) continue;
    if (/^https?:\/\//i.test(target)) {
      if (!allowed.has(hostOf(target))) outside.push(target);
      continue;
    }
    if (target.startsWith('//') || isAbsolute(target)) {
      outside.push(target);
      continue;
    }
    const clean = decodeURIComponent(target.split('#')[0].split('?')[0]);
    if (!clean) continue;
    const resolved = resolve(root, clean);
    const rel = relative(root, resolved);
    if (rel.startsWith('..') || isAbsolute(rel) || !existsSync(resolved)) {
      missing.push(target);
      continue;
    }
    local++;
  }

  if (missing.length) fail('links', `missing local target(s): ${missing.join(', ')}`);
  if (outside.length) fail('links', `link(s) outside the allowlist: ${outside.join(', ')}`);
  if (!missing.length && !outside.length) ok('links', `${local} local link(s) resolve`);

  const absolute = new Set();
  for (const match of visible.matchAll(/https?:\/\/[^\s"'`()<>]+/g)) {
    absolute.add(match[0].replace(/[.,;:]+$/, ''));
  }
  const unexpected = [...absolute].filter((url) => !allowed.has(hostOf(url)));
  if (unexpected.length) {
    fail('absolute-urls', `unexpected host(s): ${unexpected.join(', ')}`);
  } else {
    ok('absolute-urls', `${absolute.size} absolute URL(s), all on the allowlist`);
  }

  const demo = `${config.siteUrl.replace(/\/$/, '')}/`;
  if (!readme.includes(`](${demo})`) && !readme.includes(`](${demo.replace(/\/$/, '')})`)) {
    fail('live-link', `README does not link to SITE_URL (${demo})`);
  } else {
    ok('live-link', demo);
  }
}

function main() {
  if (!existsSync(readmePath)) {
    process.stdout.write(`${JSON.stringify({ ok: false, detail: 'README.md missing' })}\n`);
    process.exitCode = 1;
    return;
  }
  const readme = readFileSync(readmePath, 'utf8');
  const config = readConfig();

  checkHeadings(readme);
  checkTodos(readme);
  checkLinks(readme, config);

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
