#!/usr/bin/env node
/**
 * Honesty check (brief sections 2.4, 14 and 15).
 *
 * Scans README.md, index.html and the UI source for claims the brief bans,
 * and requires the README to describe Wayfinder as a thesis concept explored
 * through form prototypes. The check is deliberately narrow: it looks for the
 * five banned words, not for tone.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = ['clinically', 'proven', 'validated', 'revolutionary', 'ai-powered'];
const TEXT_EXT = new Set(['.ts', '.tsx', '.css', '.html']);
const failures = [];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(extname(full)) && !full.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

function scan(label, text) {
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const lower = line.toLowerCase();
    for (const term of BANNED) {
      if (lower.includes(term)) {
        failures.push(`${label}:${index + 1} contains "${term}"`);
      }
    }
  });
}

function main() {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  scan('README.md', readme);

  const files = [
    join(root, 'index.html'),
    join(root, 'src', 'config.ts'),
    join(root, 'src', 'main.tsx'),
    join(root, 'src', 'state', 'store.ts'),
    ...walk(join(root, 'src', 'ui')),
    ...walk(join(root, 'src', 'adapters')),
  ];
  for (const file of files) {
    scan(relative(root, file).split('\\').join('/'), readFileSync(file, 'utf8'));
  }

  if (!/thesis concept/i.test(readme)) {
    failures.push('README.md does not say "thesis concept"');
  }
  if (!/form prototype/i.test(readme)) {
    failures.push('README.md does not mention form prototypes');
  }

  const report = {
    ok: failures.length === 0,
    filesScanned: files.length + 1,
    banned: BANNED,
    failures,
    detail:
      failures.length === 0
        ? `${files.length + 1} files, 0 banned claims; thesis concept + form prototypes present`
        : failures.join('; '),
  };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  process.exitCode = report.ok ? 0 : 1;
}

main();
