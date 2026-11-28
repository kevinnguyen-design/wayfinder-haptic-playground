#!/usr/bin/env node
/**
 * Records a ~12 s hero clip at 390x844 into docs/demo.webm, then prints the
 * ffmpeg command that turns it into a GIF. If ffmpeg is on PATH it runs that
 * command too; if not, the webm is kept and the command is printed for later.
 *
 * Usage: npm run demo   (builds first)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const output = join(docs, 'demo.webm');
const gif = join(docs, 'demo.gif');
const videoDir = join(root, 'node_modules', '.tmp', 'demo-video');
const PORT = 4180;
const BASE = `http://127.0.0.1:${PORT}`;
const SECONDS = 12;

const ffmpegArgs = [
  '-y',
  '-i',
  'docs/demo.webm',
  '-vf',
  'fps=15,scale=390:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
  '-loop',
  '0',
  'docs/demo.gif',
];
const ffmpegCommand = `ffmpeg ${ffmpegArgs.map((arg) => (arg.includes(' ') ? `"${arg}"` : arg)).join(' ')}`;

async function waitForPreview(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/`);
      if (response.ok) return true;
    } catch {
      // Not up yet.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  return false;
}

async function main() {
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    process.stderr.write('record-demo: dist/index.html missing; run `npm run build` first\n');
    process.exitCode = 1;
    return;
  }

  mkdirSync(docs, { recursive: true });
  rmSync(videoDir, { recursive: true, force: true });
  mkdirSync(videoDir, { recursive: true });
  rmSync(output, { force: true });
  rmSync(gif, { force: true });

  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: root, stdio: 'ignore' },
  );

  let browser;
  let videoPath;
  try {
    if (!(await waitForPreview())) throw new Error(`vite preview did not answer on ${BASE}`);
    browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      recordVideo: { dir: videoDir, size: { width: 390, height: 844 } },
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="caption"]', { timeout: 15_000 });
    await page.waitForTimeout(SECONDS * 1000);
    const video = page.video();
    await context.close();
    videoPath = await video.path();
  } finally {
    await browser?.close();
    server.kill();
  }

  if (!videoPath || !existsSync(videoPath)) throw new Error('Playwright did not produce a video');
  renameSync(videoPath, output);
  process.stdout.write(`record-demo: wrote docs/demo.webm (${SECONDS}s, 390x844)\n`);
  process.stdout.write(`record-demo: GIF command:\n  ${ffmpegCommand}\n`);

  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (probe.status === 0) {
    const convert = spawnSync('ffmpeg', ffmpegArgs, { cwd: root, encoding: 'utf8' });
    if (convert.status === 0) {
      process.stdout.write('record-demo: wrote docs/demo.gif\n');
    } else {
      process.stderr.write(`record-demo: ffmpeg failed: ${convert.stderr.slice(0, 200)}\n`);
      process.exitCode = 1;
    }
  } else {
    process.stdout.write('record-demo: ffmpeg not on PATH; skipped GIF conversion\n');
  }
}

void main().catch((error) => {
  process.stderr.write(`record-demo: ${error.message}\n`);
  process.exitCode = 1;
});
