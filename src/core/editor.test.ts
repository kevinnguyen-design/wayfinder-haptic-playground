import { describe, expect, it } from 'vitest';
import {
  addEvent,
  clampEvent,
  createPatternId,
  deleteEvent,
  deletePattern,
  duplicatePattern,
  emptyPattern,
  moveEvent,
  normalizeEvents,
  normalizeForEditing,
  resizeEvent,
  setEventIntensity,
  setEventShape,
  slugify,
  upsertPattern,
} from './editor';
import type { HapticEvent, Pattern, Vocabulary } from './types';

const ev = (overrides: Partial<HapticEvent> = {}): HapticEvent => ({
  channel: 'insole-l',
  startMs: 0,
  durationMs: 80,
  intensity: 0.7,
  ...overrides,
});

const pat = (id: string, builtin = false, events: HapticEvent[] = [ev()]): Pattern => ({
  id,
  name: id,
  description: id,
  events,
  builtin,
});

const vocab = (): Vocabulary => ({
  version: 1,
  id: 'test',
  name: 'Test',
  patterns: { base: pat('base', true), custom: pat('custom') },
  assignments: {
    start: 'custom',
    continue: 'custom',
    'slight-left': 'base',
    'slight-right': 'base',
    'turn-left': 'custom',
    'turn-right': 'base',
    'u-turn': 'base',
    'off-route': 'base',
    arrive: 'base',
  },
});

describe('editor add', () => {
  it('adds an 80 ms event at 0.7 intensity on the tapped lane', () => {
    const [added] = addEvent([], 'armband', 250);
    expect(added).toMatchObject({
      channel: 'armband',
      startMs: 250,
      durationMs: 80,
      intensity: 0.7,
      shape: 'flat',
    });
  });

  it('snaps the start to the nearest 10 ms and clamps it inside the axis', () => {
    expect(addEvent([], 'insole-r', 123)[0]?.startMs).toBe(120);
    expect(addEvent([], 'insole-r', 1499)[0]?.startMs).toBe(1420);
    expect(addEvent([], 'insole-r', -50)[0]?.startMs).toBe(0);
  });

  it('leaves the original array untouched', () => {
    const before: HapticEvent[] = [];
    addEvent(before, 'armband', 0);
    expect(before).toEqual([]);
  });
});

describe('editor move and resize', () => {
  it('moves one event, snaps it, and clamps it to the axis', () => {
    const events = [ev(), ev({ channel: 'armband', startMs: 400 })];
    expect(moveEvent(events, 0, 97)[0]?.startMs).toBe(100);
    expect(moveEvent(events, 0, -30)[0]?.startMs).toBe(0);
    expect(moveEvent(events, 0, 1480)[0]?.startMs).toBe(1420);
    expect(moveEvent(events, 0, 97)[1]).toBe(events[1]);
  });

  it('resizes within 20..600 ms and never past 1500 ms total', () => {
    const events = [ev({ startMs: 1000 })];
    expect(resizeEvent(events, 0, 300)[0]?.durationMs).toBe(300);
    expect(resizeEvent(events, 0, 5)[0]?.durationMs).toBe(20);
    expect(resizeEvent(events, 0, 900)[0]?.durationMs).toBe(500);
    expect(resizeEvent([ev({ startMs: 0 })], 0, 900)[0]?.durationMs).toBe(600);
  });

  it('snaps resized durations', () => {
    expect(resizeEvent([ev()], 0, 213)[0]?.durationMs).toBe(210);
  });

  it('normalises fields for editing without hiding an over-length total', () => {
    const [event] = normalizeForEditing([
      ev({ startMs: 1004, durationMs: 596, intensity: 0.333 }),
    ]);
    expect(event).toMatchObject({
      startMs: 1000,
      durationMs: 600,
      intensity: 0.33,
    });
    expect((event?.startMs ?? 0) + (event?.durationMs ?? 0)).toBe(1600);
  });

  it('deletes by index and normalises events on save', () => {
    const events = [ev({ startMs: 0 }), ev({ startMs: 300 })];
    expect(deleteEvent(events, 0)).toHaveLength(1);
    expect(deleteEvent(events, 0)[0]?.startMs).toBe(300);
    expect(normalizeEvents([ev({ startMs: 123, durationMs: 213 })])[0]).toMatchObject({
      startMs: 120,
      durationMs: 210,
    });
  });
});

describe('per-event controls', () => {
  it('clamps intensity to 0.1..1 and rounds to two decimals', () => {
    expect(setEventIntensity([ev()], 0, 0)[0]?.intensity).toBe(0.1);
    expect(setEventIntensity([ev()], 0, 5)[0]?.intensity).toBe(1);
    expect(setEventIntensity([ev()], 0, 0.333)[0]?.intensity).toBe(0.33);
  });

  it('sets the shape', () => {
    expect(setEventShape([ev()], 0, 'rampDown')[0]?.shape).toBe('rampDown');
  });

  it('fills in a flat shape when clamping an event without one', () => {
    const bare = { channel: 'armband', startMs: 0, durationMs: 80, intensity: 0.5 } as HapticEvent;
    expect(clampEvent(bare).shape).toBe('flat');
  });
});

describe('pattern ids and duplication', () => {
  it('slugs names and appends a short suffix', () => {
    expect(slugify('My Long Press (v2)')).toBe('my-long-press-v2');
    expect(slugify('   ')).toBe('pattern');
    expect(createPatternId('My Pattern', [], 'abcd')).toBe('my-pattern-abcd');
  });

  it('keeps ids unique against the existing library', () => {
    expect(createPatternId('My Pattern', ['my-pattern-abcd'], 'abcd')).toBe('my-pattern-abcd-2');
    expect(createPatternId('x'.repeat(200), [], 'abcd').length).toBeLessThanOrEqual(64);
  });

  it('duplicates a built-in pattern as an independent custom copy', () => {
    const source = pat('double-L', true, [ev({ channel: 'insole-l', startMs: 0 })]);
    const copy = duplicatePattern(source, ['double-L'], 'wxyz');
    expect(copy.builtin).toBe(false);
    expect(copy.id).toBe('double-l-copy-wxyz');
    expect(copy.name).toBe('double-L (copy)');
    expect(copy.events).toEqual(normalizeEvents(source.events));
    expect(copy.events).not.toBe(source.events);
  });

  it('starts a new pattern empty and saves it into the library', () => {
    const draft = emptyPattern();
    expect(draft.events).toEqual([]);
    const saved: Pattern = { ...draft, id: createPatternId(draft.name, [], 'test') };
    const next = upsertPattern(vocab(), saved);
    expect(next.patterns[saved.id]).toMatchObject({ id: saved.id, builtin: false });
  });
});

describe('delete with reassign', () => {
  it('deletes a custom pattern and returns its cues to the base preset', () => {
    const vocabulary = vocab();
    const base: Vocabulary = {
      ...vocabulary,
      patterns: { base: pat('base', true) },
      assignments: {
        start: 'base',
        continue: 'base',
        'slight-left': 'base',
        'slight-right': 'base',
        'turn-left': 'base',
        'turn-right': 'base',
        'u-turn': 'base',
        'off-route': 'base',
        arrive: 'base',
      },
    };
    const result = deletePattern(vocabulary, 'custom', base);
    expect(result.vocabulary.patterns.custom).toBeUndefined();
    expect(result.reassigned).toEqual(['start', 'continue', 'turn-left']);
    for (const cue of result.reassigned) {
      expect(result.vocabulary.assignments[cue]).toBe('base');
    }
    expect(result.reassigned).toContain('turn-left');
  });

  it('refuses to delete a built-in pattern', () => {
    const vocabulary = vocab();
    const base: Vocabulary = { ...vocabulary };
    const result = deletePattern(vocabulary, 'base', base);
    expect(result.vocabulary).toBe(vocabulary);
    expect(result.reassigned).toEqual([]);
  });

  it('ignores an unknown pattern id', () => {
    const vocabulary = vocab();
    expect(deletePattern(vocabulary, 'ghost', vocabulary).vocabulary).toBe(vocabulary);
  });
});
