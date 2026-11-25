import { describe, expect, it } from 'vitest';
import { decodeVocabulary, encodeVocabulary, vocabularyToJson } from '../core/codec';
import { DEFAULT_VOCABULARY, PRESETS } from '../core/data/vocabularies';
import type { CueId, Vocabulary } from '../core/types';
import {
  assignPattern,
  buildAmbiguityMap,
  customLabel,
  getPreset,
  resetCueToBase,
  vocabularyMatchesPreset,
} from './vocabulary';
import { usePlaygroundStore } from './store';

const preset = (id: string): Vocabulary => {
  const found = PRESETS.find((item) => item.id === id);
  if (!found) throw new Error(`missing preset ${id}`);
  return found;
};

const assignments = (vocabulary: Vocabulary): Record<CueId, string> => vocabulary.assignments;

describe('vocabulary assignment helpers', () => {
  it('assigns a pattern without mutating the original vocabulary', () => {
    const next = assignPattern(DEFAULT_VOCABULARY, 'turn-left', 'long-L');
    expect(assignments(next)['turn-left']).toBe('long-L');
    expect(assignments(DEFAULT_VOCABULARY)['turn-left']).toBe('double-L');
    expect(vocabularyMatchesPreset(next, DEFAULT_VOCABULARY)).toBe(false);
  });

  it('per-cue reset returns one cue to the base preset', () => {
    const changed = assignPattern(DEFAULT_VOCABULARY, 'turn-left', 'long-L');
    const reset = resetCueToBase(changed, 'turn-left', preset('wayfinder-default'));
    expect(reset).toEqual(DEFAULT_VOCABULARY);
  });

  it('labels a modified vocabulary as custom, based on its preset', () => {
    expect(customLabel(preset('echo'))).toBe('Custom, based on Echo (comfort layered on function)');
  });
});

describe('store vocabulary actions', () => {
  it('assigns, resets one cue, and resets the whole vocabulary', () => {
    const store = usePlaygroundStore.getState();
    store.selectPreset('echo');
    expect(usePlaygroundStore.getState().custom).toBe(false);
    expect(usePlaygroundStore.getState().vocabulary.assignments['turn-left']).toBe('echo-L');

    usePlaygroundStore.getState().assignPattern('turn-left', 'long-L');
    expect(usePlaygroundStore.getState().custom).toBe(true);
    expect(usePlaygroundStore.getState().vocabulary.assignments['turn-left']).toBe('long-L');
    expect(usePlaygroundStore.getState().basePresetId).toBe('echo');

    usePlaygroundStore.getState().resetCue('turn-left');
    expect(usePlaygroundStore.getState().vocabulary.assignments['turn-left']).toBe('echo-L');
    expect(usePlaygroundStore.getState().custom).toBe(false);

    usePlaygroundStore.getState().assignPattern('arrive', 'long-L');
    expect(usePlaygroundStore.getState().custom).toBe(true);
    usePlaygroundStore.getState().resetVocabulary();
    expect(usePlaygroundStore.getState().custom).toBe(false);
    expect(usePlaygroundStore.getState().vocabulary).toEqual(preset('echo'));
  });

  it('switching preset replaces the vocabulary and keeps it non-custom', () => {
    const store = usePlaygroundStore.getState();
    store.selectPreset('insoles-only');
    expect(usePlaygroundStore.getState().basePresetId).toBe('insoles-only');
    expect(usePlaygroundStore.getState().custom).toBe(false);
    expect(usePlaygroundStore.getState().vocabulary).toEqual(preset('insoles-only'));
  });

  it('does not mark a vocabulary custom when a swap restores the preset exactly', () => {
    const store = usePlaygroundStore.getState();
    store.selectPreset('wayfinder-default');
    usePlaygroundStore.getState().assignPattern('turn-left', 'long-L');
    usePlaygroundStore.getState().assignPattern('turn-left', 'double-L');
    expect(usePlaygroundStore.getState().custom).toBe(false);
  });
});

describe('ambiguity map', () => {
  const withSamePattern = (patternId: string): Vocabulary => ({
    ...DEFAULT_VOCABULARY,
    assignments: {
      ...DEFAULT_VOCABULARY.assignments,
      'turn-left': patternId,
      'turn-right': patternId,
    },
  });

  it('is symmetric and flags both rows', () => {
    const map = buildAmbiguityMap(withSamePattern('double-L'));
    expect(map['turn-left']).toContain('turn-right');
    expect(map['turn-right']).toContain('turn-left');
    expect(map.arrive).toEqual([]);
  });

  it('clears once the duplicate is resolved', () => {
    const map = buildAmbiguityMap(DEFAULT_VOCABULARY);
    expect(Object.values(map).flat()).toEqual([]);
  });

  it('all four presets produce no warnings at the 0.8 threshold', () => {
    for (const item of PRESETS) {
      expect(buildAmbiguityMap(item), item.name).toEqual(
        Object.fromEntries(Object.keys(item.assignments).map((cue) => [cue, []])),
      );
    }
  });
});

describe('JSON import', () => {
  it('round trips a valid exported vocabulary', () => {
    const modified = assignPattern(preset('echo'), 'turn-left', 'long-L');
    const result = usePlaygroundStore.getState().importVocabulary(vocabularyToJson(modified));
    expect(result.ok).toBe(true);
    expect(usePlaygroundStore.getState().vocabulary).toEqual(modified);
    expect(usePlaygroundStore.getState().custom).toBe(true);
  });

  it('returns six distinct friendly errors and leaves state unchanged', () => {
    const before = usePlaygroundStore.getState().vocabulary;
    const valid = DEFAULT_VOCABULARY;
    const custom = {
      id: 'my-0',
      name: 'Mine',
      description: 'custom',
      builtin: false,
      events: [{ channel: 'armband', startMs: 0, durationMs: 80, intensity: 0.5 }],
    };
    const invalid = [
      'not json',
      JSON.stringify({ ...valid, version: 2 }),
      JSON.stringify({ ...valid, id: '../bad' }),
      JSON.stringify({ ...valid, name: 'x'.repeat(500) }),
      JSON.stringify({ ...valid, assignments: undefined }),
      JSON.stringify({
        ...valid,
        assignments: { ...valid.assignments, 'turn-left': 'ghost' },
      }),
      JSON.stringify({ ...valid, patterns: { 'my-0': { ...custom, id: 'other' } } }),
    ];
    const messages = new Set<string>();
    for (const text of invalid) {
      const result = usePlaygroundStore.getState().importVocabulary(text);
      expect(result.ok).toBe(false);
      if (!result.ok && result.error) messages.add(result.error);
      expect(usePlaygroundStore.getState().vocabulary).toBe(before);
    }
    expect(messages.size).toBeGreaterThanOrEqual(6);
  });
});

describe('share payload round trip', () => {
  it('encodes and decodes a modified custom vocabulary to a deep-equal object', async () => {
    const modified = assignPattern(DEFAULT_VOCABULARY, 'turn-left', 'long-L');
    const { payload, tooLarge } = await encodeVocabulary(modified);
    expect(tooLarge).toBe(false);
    const decoded = await decodeVocabulary(payload);
    expect(decoded).toEqual(modified);
  });

  it('treats a shared custom vocabulary as based on its original preset', async () => {
    const modified = assignPattern(preset('echo'), 'turn-left', 'long-L');
    const { payload } = await encodeVocabulary(modified);
    const decoded = await decodeVocabulary(payload);
    expect(decoded).not.toBeNull();
    if (!decoded) return;
    expect(getPreset(decoded.id).id).toBe('echo');
    expect(vocabularyMatchesPreset(decoded, preset('echo'))).toBe(false);
  });
});
