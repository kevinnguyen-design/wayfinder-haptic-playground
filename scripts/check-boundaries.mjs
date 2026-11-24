#!/usr/bin/env node
/**
 * Boundary check (brief section 11): `core` imports nothing from `adapters`,
 * `state` or `ui`, and no browser / DOM / React module.
 *
 * Scans every `.ts` file under `src/core`, extracts import specifiers, and
 * resolves relative specifiers against the file's directory so a boundary
 * breach is caught by target directory, not by a lucky spelling.
 *
 * Usage: node scripts/check-boundaries.mjs [--json]
 * Exits 0 when clean, 1 when any violation is found.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const coreDir = join(root, 'src', 'core');
const forbiddenDirs = ['ui', 'adapters', 'state'].map((d) => join(root, 'src', d));

// Bare modules core may never import (browser / DOM / React surface).
const FORBIDDEN_BARE = [
  /^react$/,
  /^react\//,
  /^react-dom$/,
  /^react-dom\//,
  /^zustand$/,
  /^zustand\//,
];

const asPosix = (p) => p.split(sep).join('/');

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (full.endsWith('.ts')) out.push(full);
  }
  return out;
}

/**
 * Import specifiers with their source offset. Matches:
 *   import x from 'a'   |   export { y } from 'a'   |   import 'a'
 *   import('a')         |   require('a')
 */
function specifiers(source) {
  const found = [];
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const match of source.matchAll(re)) {
      found.push({ spec: match[1], index: match.index ?? 0 });
    }
  }
  return found;
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source[i] === '\n') line++;
  return line;
}

const files = walk(coreDir);
const violations = [];
let imports = 0;

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const { spec, index } of specifiers(source)) {
    imports++;
    let reason = null;
    if (spec.startsWith('.') || spec.startsWith('/')) {
      const target = resolve(dirname(file), spec);
      const hit = forbiddenDirs.find((dir) => target === dir || target.startsWith(dir + sep));
      if (hit) reason = `imports from ${asPosix(relative(root, hit))}`;
    } else if (FORBIDDEN_BARE.some((re) => re.test(spec))) {
      reason = 'imports a browser / DOM / React module';
    }
    if (reason) {
      violations.push({
        file: asPosix(relative(root, file)),
        line: lineAt(source, index),
        specifier: spec,
        reason,
      });
    }
  }
}

const report = {
  filesScanned: files.length,
  imports,
  violations,
};

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  process.stderr.write(
    `Boundary check: ${files.length} core files, ${imports} imports, ${violations.length} violations\n`,
  );
  for (const v of violations) process.stderr.write(`  ${v.file}:${v.line} ${v.specifier} (${v.reason})\n`);
  process.stdout.write(JSON.stringify(report) + '\n');
}

process.exitCode = violations.length === 0 ? 0 : 1;
