#!/usr/bin/env node
/**
 * Bundle budget check (brief section 12):
 *   - initial JS      <= 120 KB gzipped
 *   - total initial   <= 200 KB gzipped
 *
 * "Initial" means everything the entry document asks the browser to load before
 * first paint: the HTML document itself, its module script, stylesheets,
 * modulepreload / preload links and the icon. Only local assets in `dist` count;
 * external URLs are the no-network check's job.
 *
 * Usage: node scripts/check-budget.mjs [--json]
 * Exits 0 when within budget, 1 otherwise.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const indexPath = join(distDir, 'index.html');

const JS_LIMIT_BYTES = 120 * 1024;
const TOTAL_LIMIT_BYTES = 200 * 1024;

if (!existsSync(indexPath)) {
  process.stderr.write('Bundle budget: dist/index.html not found. Run the build first.\n');
  process.exitCode = 1;
  throw new Error('missing dist/index.html');
}

const html = readFileSync(indexPath, 'utf8');
const refs = new Set();

for (const match of html.matchAll(/<script[^>]*\bsrc=["']([^"']+)["']/gi)) {
  refs.add(match[1]);
}
for (const match of html.matchAll(/<link[^>]*\bhref=["']([^"']+)["']/gi)) {
  refs.add(match[1]);
}

const localRefs = [...refs].filter((ref) => ref.startsWith('/') && !ref.startsWith('//'));
const files = [
  { path: indexPath, kind: 'html' },
  ...localRefs.map((ref) => ({
    path: join(distDir, ref.replace(/^\//, '')),
    kind: /\.m?js$/i.test(ref) ? 'js' : /\.css$/i.test(ref) ? 'css' : 'other',
    ref,
  })),
];

const measured = files.filter((f) => existsSync(f.path)).map((f) => {
  const raw = readFileSync(f.path);
  return { ...f, rawBytes: raw.byteLength, gzipBytes: gzipSync(raw).byteLength };
});

// Phase 4/5 acceptance: the picker and the pattern editor must each be their
// own lazy chunk, not part of the initial bundle. Vite names them
// PatternPicker-<hash>.js and PatternEditor-<hash>.js.
const initialRefs = new Set(localRefs);
const lazyChunks = readdirSync(join(distDir, 'assets'))
  .filter((name) => name.endsWith('.js') && !initialRefs.has(`/assets/${name}`))
  .map((name) => {
    const raw = readFileSync(join(distDir, 'assets', name));
    return {
      ref: `/assets/${name}`,
      rawBytes: raw.byteLength,
      gzipBytes: gzipSync(raw).byteLength,
    };
  });
const patternPickerChunk = lazyChunks.some((chunk) => /^\/assets\/PatternPicker-[^/]+\.js$/.test(chunk.ref));
const patternEditorChunk = lazyChunks.some((chunk) => /^\/assets\/PatternEditor-[^/]+\.js$/.test(chunk.ref));
const firmwareModalChunk = lazyChunks.some((chunk) => /^\/assets\/FirmwareModal-[^/]+\.js$/.test(chunk.ref));

const initialJsGzip = measured
  .filter((f) => f.kind === 'js')
  .reduce((sum, f) => sum + f.gzipBytes, 0);
const totalInitialTransfer = measured.reduce((sum, f) => sum + f.gzipBytes, 0);

const kb = (bytes) => Math.round((bytes / 1024) * 100) / 100;

const report = {
  initialJsGzipBytes: initialJsGzip,
  totalInitialTransferBytes: totalInitialTransfer,
  initialJsGzipKB: kb(initialJsGzip),
  totalInitialTransferKB: kb(totalInitialTransfer),
  jsLimitKB: 120,
  totalLimitKB: 200,
  withinJsBudget: initialJsGzip <= JS_LIMIT_BYTES,
  withinTotalBudget: totalInitialTransfer <= TOTAL_LIMIT_BYTES,
  lazyChunks,
  patternPickerChunk,
  patternEditorChunk,
  firmwareModalChunk,
  files: measured.map((f) => ({
    ref: f.ref ?? 'index.html',
    kind: f.kind,
    rawBytes: f.rawBytes,
    gzipBytes: f.gzipBytes,
  })),
};

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  const fmt = `${kb(initialJsGzip)} KB JS / ${kb(totalInitialTransfer)} KB total`;
  process.stderr.write(`Bundle budget: ${fmt} (limits 120 / 200 KB gzipped)\n`);
  for (const f of report.files) {
    process.stderr.write(`  ${f.ref}  ${kb(f.gzipBytes)} KB gzip\n`);
  }
  for (const chunk of report.lazyChunks) {
    process.stderr.write(`  lazy ${chunk.ref}  ${kb(chunk.gzipBytes)} KB gzip\n`);
  }
  process.stdout.write(JSON.stringify(report) + '\n');
}

process.exitCode =
  report.withinJsBudget &&
  report.withinTotalBudget &&
  report.patternPickerChunk &&
  report.patternEditorChunk &&
  report.firmwareModalChunk
    ? 0
    : 1;
