import { afterEach, describe, expect, it, vi } from 'vitest';
import { base64urlEncode, utf8Encode } from '../core/codec';
import { PRESETS } from '../core/data/vocabularies';
import type { Vocabulary } from '../core/types';

const rawPayload = (value: unknown): string =>
  `#v=j${base64urlEncode(utf8Encode(JSON.stringify(value)))}`;

const preset = (id: string): Vocabulary => {
  const found = PRESETS.find((item) => item.id === id);
  if (!found) throw new Error(`missing preset ${id}`);
  return found;
};

function memoryStorage(initial?: string) {
  let value = initial ?? null;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => {
      value = next;
    },
    removeItem: () => {
      value = null;
    },
  };
}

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
};

async function hydrate(hash: string, storage: unknown) {
  vi.resetModules();
  vi.stubGlobal('window', { location: { hash } });
  vi.stubGlobal('localStorage', storage);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { DEFAULT_VOCABULARY } = await import('../core/data/vocabularies');
  const store = await import('./store');
  await store.hydrateVocabularyFromEnv();
  expect(error, 'console.error must stay silent').not.toHaveBeenCalled();
  expect(warn, 'console.warn must stay silent').not.toHaveBeenCalled();
  return { store, DEFAULT_VOCABULARY };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('hash hydration', () => {
  it('uses a valid hash over storage', async () => {
    const { store } = await hydrate(
      rawPayload(preset('echo')),
      memoryStorage(JSON.stringify(preset('insoles-only'))),
    );
    expect(store.usePlaygroundStore.getState().vocabulary.id).toBe('echo');
    expect(store.usePlaygroundStore.getState().vocabulary.assignments['turn-left']).toBe('echo-L');
    expect(store.usePlaygroundStore.getState().custom).toBe(false);
  });

  it('marks a modified hash vocabulary as custom against its preset', async () => {
    const base = preset('wayfinder-default');
    const modified: Vocabulary = {
      ...base,
      assignments: { ...base.assignments, 'turn-left': 'long-L' },
    };
    const { store } = await hydrate(rawPayload(modified), memoryStorage());
    expect(store.usePlaygroundStore.getState().custom).toBe(true);
    expect(store.usePlaygroundStore.getState().basePresetId).toBe('wayfinder-default');
  });

  it.each([
    ['garbage', '#v=%%%%'],
    ['truncated', '#v=jAAAA'],
    ['oversized', `#v=j${'A'.repeat(20_000)}`],
    ['wrong version', rawPayload({ version: 2, id: 'x', name: 'X', patterns: {}, assignments: {} })],
    [
      'wrong types',
      rawPayload({
        version: 1,
        id: 'x',
        name: 'X',
        patterns: {},
        assignments: [],
      }),
    ],
    [
      'unknown pattern id',
      rawPayload({
        ...preset('wayfinder-default'),
        assignments: { ...preset('wayfinder-default').assignments, 'turn-left': 'ghost' },
      }),
    ],
    [
      'unknown cue id',
      rawPayload({
        ...preset('wayfinder-default'),
        assignments: Object.fromEntries(
          Object.entries(preset('wayfinder-default').assignments).filter(
            ([cue]) => cue !== 'arrive',
          ),
        ),
      }),
    ],
  ])('falls back to Default for %s, ignoring storage', async (_label, hash) => {
    const { store, DEFAULT_VOCABULARY } = await hydrate(
      hash,
      memoryStorage(JSON.stringify(preset('insoles-only'))),
    );
    expect(store.usePlaygroundStore.getState().vocabulary).toBe(DEFAULT_VOCABULARY);
    expect(store.usePlaygroundStore.getState().custom).toBe(false);
  });

  it('starts and falls back to Default when storage throws', async () => {
    const { store, DEFAULT_VOCABULARY } = await hydrate('', throwingStorage);
    expect(store.usePlaygroundStore.getState().vocabulary).toBe(DEFAULT_VOCABULARY);
  });

  it('restores a saved vocabulary when there is no hash', async () => {
    const insoles = preset('insoles-only');
    const envelope = JSON.stringify({
      version: 1,
      vocabulary: insoles,
      basePresetId: 'insoles-only',
      custom: false,
    });
    const { store } = await hydrate('', memoryStorage(envelope));
    expect(store.usePlaygroundStore.getState().vocabulary.id).toBe('insoles-only');
    expect(store.usePlaygroundStore.getState().basePresetId).toBe('insoles-only');
  });
});
