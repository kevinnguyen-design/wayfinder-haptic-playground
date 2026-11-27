import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATTERNS } from '../src/core/data/patterns.ts';
import { DEFAULT_VOCABULARY } from '../src/core/data/vocabularies.ts';
import { toFirmware } from '../src/core/firmware.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const markerPath = join(root, 'node_modules', '.tmp', 'firmware-syntax.json');
const stubDir = join(root, 'node_modules', '.tmp', 'firmware-stubs');

function findCompiler() {
  for (const candidate of ['g++', 'clang++']) {
    const res = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (res.status === 0) return candidate;
  }
  return null;
}

function writeMarker(value) {
  mkdirSync(dirname(markerPath), { recursive: true });
  writeFileSync(markerPath, `${JSON.stringify(value, null, 2)}\n`);
}

function pattern(id, events) {
  return { id, name: id, description: `${id} description`, events, builtin: false };
}

const ramp = pattern('ramp-test', [
  { channel: 'armband', startMs: 0, durationMs: 400, intensity: 0.8, shape: 'rampUp' },
]);

const hostile = {
  version: 1,
  id: 'hostile',
  name: 'Hostile (valid) */ injected\nsecond line',
  patterns: {
    ...PATTERNS,
    'hostile-a': pattern('hostile-a', [
      { channel: 'insole-l', startMs: 0, durationMs: 20, intensity: 1, shape: 'flat' },
    ]),
    'hostile-b': pattern('hostile-b', [
      { channel: 'insole-r', startMs: 20, durationMs: 600, intensity: 0.1, shape: 'rampUp' },
    ]),
    'hostile-c': pattern('hostile-c', [
      { channel: 'armband', startMs: 620, durationMs: 600, intensity: 0.55, shape: 'rampDown' },
    ]),
    'hostile-d': pattern('hostile-d', [
      { channel: 'insole-l', startMs: 1280, durationMs: 220, intensity: 0.7, shape: 'flat' },
    ]),
    'hostile-max': pattern('hostile-max', [
      { channel: 'insole-l', startMs: 0, durationMs: 20, intensity: 1, shape: 'flat' },
      { channel: 'insole-r', startMs: 80, durationMs: 20, intensity: 0.1, shape: 'rampUp' },
      { channel: 'armband', startMs: 160, durationMs: 20, intensity: 0.5, shape: 'flat' },
      { channel: 'insole-l', startMs: 240, durationMs: 20, intensity: 0.9, shape: 'rampDown' },
      { channel: 'insole-r', startMs: 320, durationMs: 20, intensity: 0.3, shape: 'flat' },
      { channel: 'armband', startMs: 400, durationMs: 20, intensity: 0.7, shape: 'rampUp' },
      { channel: 'insole-l', startMs: 480, durationMs: 20, intensity: 0.2, shape: 'flat' },
      { channel: 'insole-r', startMs: 560, durationMs: 20, intensity: 0.6, shape: 'flat' },
    ]),
    'hostile-total': pattern('hostile-total', [
      { channel: 'insole-l', startMs: 0, durationMs: 500, intensity: 0.1, shape: 'rampUp' },
      { channel: 'insole-r', startMs: 500, durationMs: 500, intensity: 0.5, shape: 'flat' },
      { channel: 'armband', startMs: 1000, durationMs: 500, intensity: 1, shape: 'rampDown' },
    ]),
  },
  assignments: {
    ...DEFAULT_VOCABULARY.assignments,
    start: 'hostile-a',
    continue: 'hostile-b',
    'slight-left': 'hostile-c',
    'slight-right': 'hostile-d',
    'turn-left': 'hostile-max',
    'turn-right': 'hostile-total',
  },
};

const rampVocabulary = {
  version: 1,
  id: 'ramp-vocab',
  name: 'Ramp vocabulary',
  patterns: { ...PATTERNS, 'ramp-test': ramp },
  assignments: { ...DEFAULT_VOCABULARY.assignments, start: 'ramp-test' },
};

const cases = [
  { name: 'default-realtime-lra', vocab: DEFAULT_VOCABULARY, mode: 'realtime', motor: 'LRA' },
  { name: 'default-realtime-erm', vocab: DEFAULT_VOCABULARY, mode: 'realtime', motor: 'ERM' },
  { name: 'default-effects-lra', vocab: DEFAULT_VOCABULARY, mode: 'effects', motor: 'LRA' },
  { name: 'default-effects-erm', vocab: DEFAULT_VOCABULARY, mode: 'effects', motor: 'ERM' },
  { name: 'ramp-realtime', vocab: rampVocabulary, mode: 'realtime', motor: 'LRA' },
  { name: 'ramp-effects', vocab: rampVocabulary, mode: 'effects', motor: 'LRA' },
  { name: 'hostile-realtime', vocab: hostile, mode: 'realtime', motor: 'ERM' },
  { name: 'hostile-effects', vocab: hostile, mode: 'effects', motor: 'ERM' },
];

function writeStubs() {
  mkdirSync(stubDir, { recursive: true });
  writeFileSync(
    join(stubDir, 'Arduino.h'),
    [
      '#pragma once',
      '#include <stdint.h>',
      '#include <stddef.h>',
      'void delay(unsigned long ms);',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(stubDir, 'Wire.h'),
    [
      '#pragma once',
      '#include "Arduino.h"',
      'class TwoWire { public: void begin(); };',
      'extern TwoWire Wire;',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(stubDir, 'Adafruit_DRV2605.h'),
    [
      '#pragma once',
      '#include "Arduino.h"',
      '#define DRV2605_MODE_REALTIME 0x01',
      '#define DRV2605_MODE_INTTRIG 0x00',
      'class Adafruit_DRV2605 {',
      ' public:',
      '  bool begin();',
      '  void setMode(uint8_t mode);',
      '  void setRealtimeValue(uint8_t value);',
      '  void selectLibrary(uint8_t lib);',
      '  void setWaveform(uint8_t slot, uint8_t waveform);',
      '  void go();',
      '};',
      '',
    ].join('\n'),
  );
}

describe('firmware syntax', () => {
  it('compiles every generated sketch with stub Arduino headers', () => {
    const compiler = findCompiler();
    if (!compiler) {
      writeMarker({
        skipped: true,
        reason: 'no g++ or clang++ on PATH',
        compiler: null,
        ok: true,
        files: [],
      });
      return;
    }

    rmSync(stubDir, { recursive: true, force: true });
    writeStubs();

    const results = cases.map((entry) => {
      const file = join(stubDir, `${entry.name}.cpp`);
      writeFileSync(
        file,
        toFirmware(entry.vocab, {
          mode: entry.mode,
          motor: entry.motor,
        }),
      );
      const res = spawnSync(
        compiler,
        ['-std=c++17', '-fsyntax-only', '-I', stubDir, file],
        { encoding: 'utf8' },
      );
      return {
        name: entry.name,
        ok: res.status === 0,
        compiler,
        stderr: res.status === 0 ? '' : (res.stderr || res.stdout || 'unknown compiler error').slice(0, 800),
      };
    });

    const failed = results.filter((result) => !result.ok);
    writeMarker({
      skipped: false,
      compiler,
      ok: failed.length === 0,
      files: results.map(({ name, ok, stderr }) => ({ name, ok, stderr })),
    });
    expect(failed).toEqual([]);
  });
});
