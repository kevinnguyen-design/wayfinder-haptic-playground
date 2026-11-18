import { describe, expect, it } from 'vitest';
import { findAmbiguities, similarity, SIMILARITY_WARNING } from './similarity';
import { PATTERNS, PATTERN_LIBRARY } from './data/patterns';
import { DEFAULT_VOCABULARY } from './data/vocabularies';
import type { Pattern } from './types';

const get = (id: string): Pattern => {
  const p = PATTERNS[id];
  if (!p) throw new Error(id);
  return p;
};

describe('similarity', () => {
  it('scores a pattern against itself as 1', () => {
    expect(similarity(get('double-L'), get('double-L'))).toBe(1);
  });

  it('is symmetric and stays within 0..1 for every library pair', () => {
    for (const a of PATTERN_LIBRARY) {
      for (const b of PATTERN_LIBRARY) {
        const s = similarity(a, b);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
        expect(similarity(b, a)).toBeCloseTo(s, 10);
      }
    }
  });

  it('keeps the same rhythm on different feet below the warning', () => {
    expect(similarity(get('tick-L'), get('tick-R'))).toBeLessThan(SIMILARITY_WARNING);
    expect(similarity(get('double-L'), get('double-R'))).toBeLessThan(SIMILARITY_WARNING);
  });

  it('tells a short tap from a long press on the same foot', () => {
    expect(similarity(get('tick-L'), get('long-L'))).toBeLessThan(SIMILARITY_WARNING);
  });

  it('tells short-long from long-short', () => {
    expect(similarity(get('short-long-arm'), get('long-short-arm'))).toBeLessThan(
      SIMILARITY_WARNING,
    );
  });

  it('flags a near copy with slightly different timing', () => {
    const copy: Pattern = {
      ...get('double-L'),
      id: 'copy',
      builtin: false,
      events: [
        { channel: 'insole-l', startMs: 0, durationMs: 100, intensity: 0.9 },
        { channel: 'insole-l', startMs: 190, durationMs: 100, intensity: 0.9 },
      ],
    };
    expect(similarity(get('double-L'), copy)).toBeGreaterThan(SIMILARITY_WARNING);
  });

  it('scores empty patterns as 0', () => {
    expect(similarity({ ...get('tick-L'), events: [] }, get('tick-L'))).toBe(0);
  });
});

describe('findAmbiguities', () => {
  it('flags two cues sharing one pattern', () => {
    const v = {
      ...DEFAULT_VOCABULARY,
      assignments: { ...DEFAULT_VOCABULARY.assignments, arrive: 'double-L' },
    };
    const found = findAmbiguities(v);
    expect(found).toContainEqual({ a: 'turn-left', b: 'arrive', score: 1 });
  });

  it('finds nothing in the default vocabulary', () => {
    expect(findAmbiguities(DEFAULT_VOCABULARY)).toEqual([]);
  });
});
