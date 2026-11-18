import { describe, expect, it } from 'vitest';
import { channelAudioSpec, createAudioAdapter, envelopePoints } from './audio';
import { PATTERNS } from '../core/data/patterns';

describe('channelAudioSpec', () => {
  it('maps insoles to panned low triangle waves and armband to center sine', () => {
    expect(channelAudioSpec('insole-l')).toEqual({ wave: 'triangle', freqHz: 98, pan: -0.5 });
    expect(channelAudioSpec('insole-r')).toEqual({ wave: 'triangle', freqHz: 112, pan: 0.5 });
    expect(channelAudioSpec('armband')).toEqual({ wave: 'sine', freqHz: 310, pan: 0 });
  });
});

describe('envelopePoints', () => {
  it('computes attack, hold, release timings and peak gain', () => {
    const pts = envelopePoints({
      channel: 'insole-l',
      startMs: 0,
      durationMs: 100,
      intensity: 0.5,
      shape: 'flat',
    });
    expect(pts.attackEndSec).toBeCloseTo(0.005);
    expect(pts.holdEndSec).toBeCloseTo(0.1);
    expect(pts.releaseEndSec).toBeCloseTo(0.12);
    expect(pts.startGain).toBeCloseTo(0.14);
    expect(pts.endGain).toBeCloseTo(0.14);
  });

  it('shapes rampUp and rampDown envelopes', () => {
    const up = envelopePoints({
      channel: 'armband',
      startMs: 0,
      durationMs: 200,
      intensity: 1,
      shape: 'rampUp',
    });
    expect(up.startGain).toBeLessThan(up.endGain);

    const down = envelopePoints({
      channel: 'armband',
      startMs: 0,
      durationMs: 200,
      intensity: 1,
      shape: 'rampDown',
    });
    expect(down.startGain).toBeGreaterThan(down.endGain);
  });
});

describe('createAudioAdapter', () => {
  it('starts muted and safely no-ops without AudioContext', () => {
    const audio = createAudioAdapter();
    expect(audio.isMuted()).toBe(true);
    expect(() => {
      audio.unlock();
      audio.setMuted(false);
      const p = PATTERNS['tick-soft'];
      if (!p) throw new Error('missing tick-soft');
      audio.play(p);
      audio.stop();
    }).not.toThrow();
    expect(audio.isMuted()).toBe(false);
  });
});
