import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Robustness (brief section 12): importing and initialising the core and the
 * adapters must never throw or write `console.error` / `console.warn` when the
 * browser surfaces they rely on are missing.
 *
 * The page must also work with a throwing `localStorage`, no `AudioContext`,
 * no `CompressionStream`, and no `navigator.vibrate`.
 */

const throwingStorage = {
  getItem(): string | null {
    throw new Error('storage blocked');
  },
  setItem(): void {
    throw new Error('storage blocked');
  },
  removeItem(): void {
    throw new Error('storage blocked');
  },
  clear(): void {
    throw new Error('storage blocked');
  },
  key(): string | null {
    throw new Error('storage blocked');
  },
  get length(): number {
    throw new Error('storage blocked');
  },
};

beforeEach(() => {
  // Simulate a bare environment: no Web Audio, no compression, no storage, no window.
  for (const key of [
    'AudioContext',
    'webkitAudioContext',
    'CompressionStream',
    'DecompressionStream',
  ]) {
    vi.stubGlobal(key, undefined);
  }
  vi.stubGlobal('localStorage', throwingStorage);
  vi.stubGlobal('window', { location: { hash: '' } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Run `fn` and fail if it throws or writes to console.error / console.warn. */
async function expectClean(fn: () => Promise<void> | void): Promise<void> {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await fn();
  } finally {
    expect(error, 'console.error must stay silent').not.toHaveBeenCalled();
    expect(warn, 'console.warn must stay silent').not.toHaveBeenCalled();
  }
}

describe('robustness with missing browser globals', () => {
  it('imports and initialises every core module and adapter', async () => {
    await expectClean(async () => {
      vi.resetModules();
      const { createRouteRunner } = await import('../core/route');
      const { classifyTurn, resolveCue } = await import('../core/cues');
      const { similarity } = await import('../core/similarity');
      const { validatePattern } = await import('../core/validate');
      const { encodeVocabulary, decodeVocabulary } = await import('../core/codec');
      const { PATTERNS } = await import('../core/data/patterns');
      const { DEFAULT_VOCABULARY } = await import('../core/data/vocabularies');
      const { createHapticBus } = await import('./bus');
      const { createVisualAdapter } = await import('./visual');
      const { createAudioAdapter } = await import('./audio');
      const { createVibrationAdapter } = await import('./vibration');
      const { createBrowserCompressor } = await import('./compression');

      const tick = PATTERNS['tick-soft'];
      if (!tick) throw new Error('missing tick-soft');

      const bus = createHapticBus();
      const visual = createVisualAdapter(() => {});
      const audio = createAudioAdapter();
      const vibration = createVibrationAdapter(() => true);
      bus.subscribe(visual);
      bus.subscribe(audio);
      bus.subscribe(vibration);

      bus.play(tick);
      bus.stop();
      audio.unlock();
      audio.setMuted(false);
      audio.play(tick);
      audio.stop();
      vibration.play(tick);
      vibration.stop();

      expect(createBrowserCompressor()).toBeUndefined();

      const runner = createRouteRunner(
        [
          { x: 0, y: 0 },
          { x: 0, y: -100 },
        ],
        { speed: 100 },
      );
      runner.step(1000 / 60);
      classifyTurn({ x: 0, y: 0 }, { x: 0, y: -100 }, { x: 100, y: -100 });
      resolveCue(DEFAULT_VOCABULARY, 'start');
      similarity(tick, tick);
      validatePattern(tick);

      const { payload } = await encodeVocabulary(DEFAULT_VOCABULARY);
      await decodeVocabulary(payload);
    });
  });

  it('initialises the state store with a throwing localStorage', async () => {
    await expectClean(async () => {
      vi.resetModules();
      const store = await import('../state/store');
      const { DEFAULT_VOCABULARY } = await import('../core/data/vocabularies');

      await store.hydrateVocabularyFromEnv();
      store.usePlaygroundStore.getState().setVocabulary(DEFAULT_VOCABULARY, true);
    });
  });

  it('keeps the vibration adapter a silent no-op when navigator.vibrate is missing', async () => {
    await expectClean(async () => {
      const { createVibrationAdapter } = await import('./vibration');
      const { PATTERNS } = await import('../core/data/patterns');
      const pattern = PATTERNS['double-L'];
      if (!pattern) throw new Error('missing double-L');

      const adapter = createVibrationAdapter(() => true);
      adapter.play(pattern);
      adapter.stop();
    });
  });

  it('keeps the audio adapter silent when AudioContext is missing', async () => {
    await expectClean(async () => {
      const { createAudioAdapter } = await import('./audio');
      const { PATTERNS } = await import('../core/data/patterns');
      const pattern = PATTERNS['rising-three'];
      if (!pattern) throw new Error('missing rising-three');

      const audio = createAudioAdapter();
      audio.unlock();
      audio.setMuted(false);
      audio.play(pattern);
      audio.stop();
    });
  });
});
