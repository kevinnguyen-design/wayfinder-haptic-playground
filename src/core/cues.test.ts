import { describe, expect, it } from 'vitest';
import {
  classifyTurn,
  CUE_LABELS,
  formatCueCaption,
  formatPatternReadout,
  headingChange,
  resolveCue,
} from './cues';
import { DEFAULT_VOCABULARY } from './data/vocabularies';
import { PATTERNS } from './data/patterns';
import type { Point, Vocabulary } from './types';

// Walk north (up the screen, y decreasing), then bend by `deg`.
// side 1 = clockwise = right turn in SVG coordinates.
const PREV: Point = { x: 0, y: 100 };
const AT: Point = { x: 0, y: 0 };
const bend = (deg: number, side: 1 | -1 = 1): Point => {
  const r = ((deg * Math.PI) / 180) * side;
  return { x: Math.sin(r) * 100, y: -Math.cos(r) * 100 };
};

describe('classifyTurn boundaries', () => {
  it.each([
    [0, 'continue'],
    [19.9, 'continue'],
    [20, 'slight-right'],
    [49.9, 'slight-right'],
    [50, 'turn-right'],
    [134.9, 'turn-right'],
    [135, 'u-turn'],
    [180, 'u-turn'],
  ] as const)('%f degrees right is %s', (deg, cue) => {
    expect(classifyTurn(PREV, AT, bend(deg, 1))).toBe(cue);
  });

  it.each([
    [19.9, 'continue'],
    [20, 'slight-left'],
    [49.9, 'slight-left'],
    [50, 'turn-left'],
    [134.9, 'turn-left'],
    [135, 'u-turn'],
  ] as const)('%f degrees left is %s', (deg, cue) => {
    expect(classifyTurn(PREV, AT, bend(deg, -1))).toBe(cue);
  });

  it('does not depend on the incoming direction', () => {
    // Heading east, then south: clockwise on screen, so a right turn.
    expect(classifyTurn({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 })).toBe('turn-right');
    expect(classifyTurn({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: -100 })).toBe('turn-left');
  });

  it('reports a signed heading change, positive for right', () => {
    expect(headingChange(PREV, AT, bend(90, 1))).toBeCloseTo(90);
    expect(headingChange(PREV, AT, bend(90, -1))).toBeCloseTo(-90);
  });
});

describe('resolveCue', () => {
  it('returns the pattern assigned in the vocabulary', () => {
    expect(resolveCue(DEFAULT_VOCABULARY, 'turn-left')).toBe(PATTERNS['double-L']);
  });

  it('falls back to the default pattern when the assignment is broken', () => {
    const broken: Vocabulary = {
      ...DEFAULT_VOCABULARY,
      assignments: { ...DEFAULT_VOCABULARY.assignments, arrive: 'ghost' },
    };
    expect(resolveCue(broken, 'arrive')).toBe(PATTERNS['rising-three']);
  });
});

describe('caption helpers', () => {
  const pat = (id: string) => {
    const p = PATTERNS[id];
    if (!p) throw new Error(`missing ${id}`);
    return p;
  };

  it('maps every cue id to a plain label', () => {
    expect(CUE_LABELS['turn-left']).toBe('Left turn');
    expect(CUE_LABELS['off-route']).toBe('Off route');
  });

  it('formats caption naming cue and pattern description', () => {
    expect(formatCueCaption('turn-left', pat('double-L'))).toBe(
      'Left turn: two firm pulses on the left foot.',
    );
  });

  it('formats instrument pattern readout', () => {
    expect(formatPatternReadout(pat('double-L'))).toBe('0270 ms · 2 pulses · L-INSOLE');
    expect(formatPatternReadout(pat('tick-soft'))).toBe('0040 ms · 1 pulse · ARMBAND');
  });
});
