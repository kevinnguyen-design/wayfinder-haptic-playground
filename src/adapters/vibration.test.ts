import { describe, expect, it } from 'vitest';
import { createVibrationAdapter, toVibrationSchedule } from './vibration';
import { PATTERNS } from '../core/data/patterns';

const pat = (id: string) => {
  const p = PATTERNS[id];
  if (!p) throw new Error(`missing ${id}`);
  return p;
};

describe('toVibrationSchedule', () => {
  it('converts a single pulse', () => {
    expect(toVibrationSchedule(pat('tick-soft'))).toEqual([40]);
  });

  it('converts pulses with a gap', () => {
    expect(toVibrationSchedule(pat('double-L'))).toEqual([90, 90, 90]);
  });

  it('merges simultaneous multi-channel events into one interval', () => {
    expect(toVibrationSchedule(pat('alarm-all'))).toEqual([500]);
  });

  it('handles delayed start with leading 0 vibrate + pause', () => {
    expect(
      toVibrationSchedule({
        id: 'delayed',
        name: 'Delayed',
        description: 'delayed',
        builtin: false,
        events: [{ channel: 'armband', startMs: 100, durationMs: 80, intensity: 0.5 }],
      }),
    ).toEqual([0, 100, 80]);
  });
});

describe('createVibrationAdapter', () => {
  it('silently no-ops when navigator.vibrate is unavailable', () => {
    const adapter = createVibrationAdapter(() => true);
    expect(() => {
      adapter.play(pat('double-L'));
      adapter.stop();
    }).not.toThrow();
  });
});
