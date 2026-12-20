import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVisualAdapter, initialVisualState, samplePatternAt } from './visual';
import { CHANNELS } from '../core/channels';
import { PATTERNS } from '../core/data/patterns';

const pat = (id: string) => {
  const p = PATTERNS[id];
  if (!p) throw new Error(`missing ${id}`);
  return p;
};

describe('channel contract', () => {
  it('initialises visual state for every CHANNELS entry', () => {
    const state = initialVisualState();
    expect(Object.keys(state).sort()).toEqual(CHANNELS.map((channel) => channel.id).sort());
    for (const channel of CHANNELS) {
      expect(state[channel.id]).toEqual({
        active: false,
        intensity: 0,
        durationMs: 0,
        shape: 'flat',
        seq: 0,
      });
    }
  });

  it('samples an event on every CHANNELS entry', () => {
    for (const channel of CHANNELS) {
      const pattern = {
        id: `sample-${channel.id}`,
        name: 'Sample',
        description: 'Sample',
        builtin: false,
        events: [{ channel: channel.id, startMs: 0, durationMs: 100, intensity: 0.5 }],
      };
      const sample = samplePatternAt(pattern, 0);
      expect(Object.keys(sample).sort()).toEqual(CHANNELS.map((entry) => entry.id).sort());
      expect(sample[channel.id]).toBe(0.5);
    }
  });
});

describe('samplePatternAt', () => {
  it('samples flat intensity inside event window and zero outside', () => {
    const p = pat('double-L');
    expect(samplePatternAt(p, 0)).toEqual({ 'insole-l': 0.9, 'insole-r': 0, armband: 0 });
    expect(samplePatternAt(p, 100)).toEqual({ 'insole-l': 0, 'insole-r': 0, armband: 0 });
    expect(samplePatternAt(p, 200)).toEqual({ 'insole-l': 0.9, 'insole-r': 0, armband: 0 });
  });

  it('ramps up for rampUp shape', () => {
    const p = pat('swell-arm');
    expect(samplePatternAt(p, 0).armband).toBeCloseTo(0);
    expect(samplePatternAt(p, 225).armband).toBeCloseTo(0.35);
    expect(samplePatternAt(p, 449).armband).toBeCloseTo(0.7, 1);
  });
});

describe('createVisualAdapter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('drives active channel state across timers and clears on stop', () => {
    const states: ReturnType<typeof initialVisualState>[] = [];
    const adapter = createVisualAdapter((s) => states.push(s));

    adapter.play(pat('double-L'));
    vi.advanceTimersByTime(0);
    expect(states.at(-1)?.['insole-l'].active).toBe(true);
    expect(states.at(-1)?.['insole-l'].intensity).toBe(0.9);

    vi.advanceTimersByTime(90);
    expect(states.at(-1)?.['insole-l'].active).toBe(false);

    vi.advanceTimersByTime(90);
    expect(states.at(-1)?.['insole-l'].active).toBe(true);

    adapter.stop();
    expect(states.at(-1)?.['insole-l'].active).toBe(false);
  });
});
