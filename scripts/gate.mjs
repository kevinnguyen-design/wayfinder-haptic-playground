#!/usr/bin/env node
/**
 * Verification gate. Runs, in order:
 *   a. lint, typecheck, test, build
 *   b. npm audit --omit=dev (0 prod vulnerabilities; dev-only findings listed, never --force)
 *   c. core boundary check            (scripts/check-boundaries.mjs)
 *   d. bundle budget                  (scripts/check-budget.mjs)
 *   e. no-network check               (scripts/check-no-network.mjs)
 *   f. brief data-fidelity spec test
 *   g. missing-globals robustness tests
 *   h. headless browser smoke test (Playwright vs vite preview)
 *   i. Phase 4 vocabulary acceptance  (Playwright vs vite preview)
 *   j. Phase 5 editor/route acceptance (Playwright vs vite preview)
 *   k. Lighthouse mobile report (report-only; "skipped" when no Chrome)
 *
 * Prints a PASS/FAIL table with the measured values and exits non-zero on any
 * failure. Thresholds are never adjusted here.
 *
 * Usage: npm run gate
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const vitestBin = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const tmpDir = join(root, 'node_modules', '.tmp');
if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true });

const rows = [];
const record = (name, ok, detail, reportOnly = false) =>
  rows.push({ name, ok, detail, reportOnly });
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];

function exec(cmd, args, { shell = false } = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    shell,
    env: process.env,
    maxBuffer: 32 * 1024 * 1024,
  });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    error: res.error,
    ms: Date.now() - started,
  };
}

/**
 * Resolve the npm CLI script so the gate can run `npm run <script>` through
 * `node` directly. This avoids `shell: true` (DEP0190) and keeps arguments
 * escaped, while still using the project's own package scripts.
 */
function resolveNpmCli() {
  const candidates = [
    process.env.npm_execpath,
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

const npmCli = resolveNpmCli();
const npm = (args) =>
  npmCli
    ? exec(node, [npmCli, ...args])
    : exec(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
        shell: process.platform === 'win32',
      });
const nodeScript = (script, args = []) => exec(node, [join(root, script), ...args]);

function firstError(res) {
  const text = `${res.stderr}\n${res.stdout}`;
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && /error|failed|FAIL|not found|cannot|violation/i.test(l));
  return (line ?? res.error?.message ?? 'see output').slice(0, 140);
}

function parseJson(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function countTests(text) {
  const tests = text.match(/Tests\s+(\d+)\s+passed/);
  const files = text.match(/Test Files\s+(\d+)\s+passed/);
  return {
    tests: tests ? Number(tests[1]) : null,
    files: files ? Number(files[1]) : null,
    failed: /Tests\s+\d+\s+failed/.test(text) || /Test Files\s+\d+\s+failed/.test(text),
  };
}

// --- a. lint / typecheck / test / build -------------------------------------
{
  const res = npm(['run', 'lint']);
  record('lint', res.status === 0, res.status === 0 ? 'eslint clean' : firstError(res));
}
{
  const res = npm(['run', 'typecheck']);
  record('typecheck', res.status === 0, res.status === 0 ? 'tsc clean' : firstError(res));
}
{
  const res = npm(['test']);
  const counts = countTests(res.stdout + res.stderr);
  const ok = res.status === 0 && !counts.failed;
  record(
    'test',
    ok,
    ok ? `${counts.tests ?? '?'} tests in ${counts.files ?? '?'} files passed` : firstError(res),
  );
}
{
  const res = npm(['run', 'build']);
  const entry = (res.stdout + res.stderr).match(
    /dist\/assets\/(index-[^\s]+\.js)\s+[\d.]+\s*kB\s+[^\n]*gzip:\s*([\d.]+)\s*kB/,
  );
  const ok = res.status === 0;
  record('build', ok, ok ? `entry ${entry?.[2] ?? '?'} KB gzip` : firstError(res));
}

// --- b. audit ---------------------------------------------------------------
{
  const prod = npm(['audit', '--omit=dev', '--json']);
  const prodJson = parseJson(prod.stdout);
  const prodTotal = prodJson?.metadata?.vulnerabilities?.total;
  const all = npm(['audit', '--json']);
  const allJson = parseJson(all.stdout);
  const allTotal = allJson?.metadata?.vulnerabilities?.total ?? 0;
  const ok = typeof prodTotal === 'number' && prodTotal === 0;
  record(
    'audit',
    ok,
    ok
      ? `prod ${prodTotal} vulnerabilities; dev-only ${allTotal} (informational)`
      : `prod ${prodTotal ?? 'unparsed'} vulnerabilities (${firstError(prod)})`,
  );
}

// --- c. core boundaries -----------------------------------------------------
{
  const res = nodeScript('scripts/check-boundaries.mjs', ['--json']);
  const json = parseJson(res.stdout);
  const violations = json?.violations?.length ?? null;
  const ok = res.status === 0 && violations === 0;
  record(
    'boundaries',
    ok,
    ok
      ? `${json.filesScanned} core files, ${json.imports} imports, 0 violations`
      : `${violations ?? '?'} violation(s): ${firstError(res)}`,
  );
}

// --- d. bundle budget -------------------------------------------------------
{
  const res = nodeScript('scripts/check-budget.mjs', ['--json']);
  const json = parseJson(res.stdout);
  const ok = res.status === 0 && json !== null;
  record(
    'budget',
    ok,
    json
      ? `${json.initialJsGzipKB} KB JS / ${json.totalInitialTransferKB} KB total (limits 120 / 200); picker chunk=${json.patternPickerChunk}; editor chunk=${json.patternEditorChunk}`
      : firstError(res),
  );
}

// --- e. no-network ----------------------------------------------------------
{
  const res = nodeScript('scripts/check-no-network.mjs', ['--json']);
  const json = parseJson(res.stdout);
  const ok = res.status === 0 && json !== null;
  record(
    'no-network',
    ok,
    json
      ? `${json.requestTargets.length} request target(s), ${json.violations.length} violation(s)`
      : firstError(res),
  );
}

// --- f / g. vitest spec files ----------------------------------------------
function runVitestFile(name, file) {
  const out = join(tmpDir, `gate-${name}.json`);
  rmSync(out, { force: true });
  const res = exec(node, [vitestBin, 'run', file, '--reporter=json', '--outputFile', out]);
  let json = null;
  if (existsSync(out)) {
    try {
      json = JSON.parse(readFileSync(out, 'utf8'));
    } catch {
      json = null;
    }
  }
  const passed = json?.numPassedTests ?? null;
  const failed = json?.numFailedTests ?? null;
  const ok = res.status === 0 && failed === 0 && (passed ?? 0) > 0;
  record(
    name,
    ok,
    ok
      ? `${passed} passed, ${failed} failed`
      : firstError(res) || `${passed ?? '?'} passed, ${failed ?? '?'} failed`,
  );
}
runVitestFile('fidelity', 'src/core/data/brief-fidelity.test.ts');
runVitestFile('robustness', 'src/adapters/robustness.test.ts');

// --- h. headless browser smoke test (Playwright vs vite preview) ------------
{
  const res = nodeScript('scripts/smoke.mjs');
  const json = parseJson(res.stdout);
  const ok = res.status === 0 && json !== null && json.summary?.failed === 0;
  record('smoke', ok, json ? json.summary.detail.slice(0, 96) : firstError(res));
}

// --- i. Phase 4 vocabulary acceptance ---------------------------------------
{
  const res = nodeScript('scripts/phase4.mjs');
  const json = parseJson(res.stdout);
  const ok = res.status === 0 && json !== null && json.summary?.failed === 0;
  record('phase4', ok, json ? json.summary.detail.slice(0, 96) : firstError(res));
}

// --- j. Phase 5 editor and route acceptance ---------------------------------
{
  const res = nodeScript('scripts/phase5.mjs');
  const json = parseJson(res.stdout);
  const ok = res.status === 0 && json !== null && json.summary?.failed === 0;
  record('phase5', ok, json ? json.summary.detail.slice(0, 96) : firstError(res));
}

// --- k. lighthouse (report only, never fails the gate) ----------------------
{
  const res = nodeScript('scripts/lighthouse.mjs');
  const json = parseJson(res.stdout);
  const detail = json
    ? json.skipped
      ? `skipped: ${json.reason}`
      : CATEGORIES.map((c) => `${c} ${json.scores[c]}`).join(' · ')
    : 'no result';
  record('lighthouse', true, `${detail} (report only)`, true);
}

// --- table ------------------------------------------------------------------
const width = Math.max(6, ...rows.map((r) => r.name.length));
const line = (name, result, detail) => `${name.padEnd(width)}  ${result.padEnd(6)}  ${detail}`;

console.log('');
console.log(line('STEP', 'RESULT', 'MEASURED'));
console.log('-'.repeat(width + 2 + 6 + 2 + 60));
for (const row of rows) {
  const result = row.reportOnly ? 'REPORT' : row.ok ? 'PASS' : 'FAIL';
  console.log(line(row.name, result, row.detail));
}
const failed = rows.filter((r) => !r.ok && !r.reportOnly).length;
const gateRows = rows.filter((r) => !r.reportOnly);
const reportOnly = rows.filter((r) => r.reportOnly).length;
console.log('');
console.log(
  `Gate: ${failed === 0 ? 'PASS' : 'FAIL'} (${
    gateRows.filter((r) => r.ok).length
  }/${gateRows.length} steps passed${reportOnly ? `, ${reportOnly} report-only` : ''})`,
);

process.exitCode = failed === 0 ? 0 : 1;
