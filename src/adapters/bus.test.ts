import { describe, expect, it, vi } from 'vitest';
import { createHapticBus, type HapticAdapter } from './bus';
import { PATTERNS } from '../core/data/patterns';

describe('HapticBus', () => {
  it('fans play and stop out to subscribed adapters', () => {
    const bus = createHapticBus();
    const a: HapticAdapter = { play: vi.fn(), stop: vi.fn() };
    const b: HapticAdapter = { play: vi.fn(), stop: vi.fn() };

    const unsubA = bus.subscribe(a);
    bus.subscribe(b);

    const pat = PATTERNS['double-L'];
    if (!pat) throw new Error('missing double-L');
    bus.play(pat, { source: 'runner', cue: 'turn-left' });
    expect(a.play).toHaveBeenCalledWith(pat);
    expect(b.play).toHaveBeenCalledWith(pat);

    unsubA();
    bus.stop();
    expect(a.stop).not.toHaveBeenCalled();
    expect(b.stop).toHaveBeenCalledTimes(1);
  });
});
