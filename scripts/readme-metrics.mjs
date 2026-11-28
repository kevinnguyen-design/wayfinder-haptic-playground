#!/usr/bin/env node
/**
 * Fills the marked metrics region in README.md from docs/metrics.json.
 *
 * The gate runs this with `--check` so a README that quotes a stale number
 * fails instead of drifting from the measured output. Nothing here invents a
 * value: every cell is read from docs/metrics.json.
 *
 * Usage:
 *   node scripts/readme-metrics.mjs          # rewrite the region
 *   node scripts/readme-metrics.mjs --check  # compare, exit 1 on drift
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readmePath = join(root, 'README.md');
const metricsPath = join(root, 'docs', 'metrics.json');
const START = '<!-- metrics:start -->';
const END = '<!-- metrics:end -->';

const LIGHTHOUSE_LABELS = {
  performance: 'Performance',
  accessibility: 'Accessibility',
  'best-practices': 'Best Practices',
  seo: 'SEO',
};

function testsCell(tests) {
  if (!tests || typeof tests.tests !== 'number') return 'not recorded';
  const files = typeof tests.files === 'number' ? ` in ${tests.files} files` : '';
  return `${tests.tests} passing${files}`;
}

function bundleCell(bundle) {
  if (!bundle || typeof bundle.initialJsGzipKB !== 'number') return 'not recorded';
  return `${bundle.initialJsGzipKB} KB gzip`;
}

function transferCell(bundle) {
  if (!bundle || typeof bundle.totalInitialTransferKB !== 'number') return 'not recorded';
  return `${bundle.totalInitialTransferKB} KB`;
}

function lighthouseRows(lighthouse) {
  if (!lighthouse) return [['Lighthouse mobile', 'not recorded']];
  if (lighthouse.skipped) {
    return [['Lighthouse mobile', `skipped: ${lighthouse.reason ?? 'no Chrome/Chromium found'}`]];
  }
  const scores = lighthouse.scores ?? {};
  return Object.entries(LIGHTHOUSE_LABELS).map(([key, label]) => {
    const value = Number(scores[key]);
    return [`Lighthouse mobile: ${label}`, Number.isFinite(value) ? String(value) : 'not recorded'];
  });
}

function firmwareCell(firmware) {
  if (!firmware) return 'not recorded';
  if (firmware.skipped) return `skipped: ${firmware.reason ?? 'no compiler found'}`;
  const count = Array.isArray(firmware.files) ? firmware.files.length : 0;
  return `${firmware.compiler ?? 'compiler'} compiled ${count} sketches`;
}

function phase6Cell(phase6) {
  if (!phase6 || typeof phase6.passed !== 'number' || typeof phase6.total !== 'number') {
    return 'not recorded';
  }
  return `${phase6.passed}/${phase6.total} assertions passed`;
}

export function renderMetrics(metrics) {
  const rows = [
    ['Tests', testsCell(metrics.tests)],
    ['Initial JS', bundleCell(metrics.bundle)],
    ['Initial transfer', transferCell(metrics.bundle)],
    ...lighthouseRows(metrics.lighthouse),
    ['Firmware syntax check', firmwareCell(metrics.firmware)],
    ['Phase 6 browser acceptance', phase6Cell(metrics.phase6)],
  ];
  return [
    '| Check | Measured |',
    '| --- | --- |',
    ...rows.map(([check, value]) => `| ${check} | ${value} |`),
  ].join('\n');
}

function readRegion(readme) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < 0 || end <= start) return null;
  if (readme.indexOf(START, start + START.length) >= 0 || readme.indexOf(END, end + END.length) >= 0) {
    return null;
  }
  return {
    start,
    end,
    content: readme.slice(start + START.length, end).replace(/^\r?\n/, '').replace(/\r?\n$/, ''),
  };
}

function main() {
  const check = process.argv.includes('--check');
  let metrics;
  try {
    metrics = JSON.parse(readFileSync(metricsPath, 'utf8'));
  } catch (error) {
    process.stderr.write(`readme-metrics: cannot read docs/metrics.json: ${error.message}\n`);
    process.exitCode = 1;
    return;
  }

  const readme = readFileSync(readmePath, 'utf8');
  const region = readRegion(readme);
  if (!region) {
    process.stderr.write(
      `readme-metrics: expected exactly one ${START} / ${END} pair in README.md\n`,
    );
    process.exitCode = 1;
    return;
  }

  const expected = renderMetrics(metrics);
  if (check) {
    if (region.content !== expected) {
      process.stderr.write('readme-metrics: README metrics region is stale\n');
      process.stderr.write('  run `npm run readme:metrics` after `npm run gate`\n');
      process.exitCode = 1;
      return;
    }
    process.stdout.write('README metrics region matches docs/metrics.json\n');
    return;
  }

  if (region.content === expected) {
    process.stdout.write('README metrics region already current\n');
    return;
  }

  const next = `${readme.slice(0, region.start + START.length)}\n${expected}\n${readme.slice(region.end)}`;
  writeFileSync(readmePath, next);
  process.stdout.write('README metrics region updated from docs/metrics.json\n');
}

main();
