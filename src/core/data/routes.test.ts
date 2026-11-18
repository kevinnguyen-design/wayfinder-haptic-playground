import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE } from './routes';
import { createRouteRunner } from '../route';
import { CUE_IDS, type CueId } from '../types';

const FRAME = 1000 / 60;

function playDefault() {
  const runner = createRouteRunner(DEFAULT_ROUTE.points, DEFAULT_ROUTE.options);
  const first = new Map<CueId, number>();
  let end = 0;
  for (let t = FRAME; t < 60_000; t += FRAME) {
    const r = runner.step(FRAME);
    for (const cue of r.cues) if (!first.has(cue)) first.set(cue, t);
    if (r.done) {
      end = t;
      break;
    }
  }
  return { first, end };
}

describe('default route', () => {
  it('fits a 360x480 portrait viewBox', () => {
    expect(DEFAULT_ROUTE.viewBox).toEqual({ width: 360, height: 480 });
    for (const p of DEFAULT_ROUTE.points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(360);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(480);
    }
  });

  it('produces every cue', () => {
    const { first } = playDefault();
    expect([...first.keys()].sort()).toEqual([...CUE_IDS].sort());
  });

  it('loops in roughly 25 to 30 seconds', () => {
    const { end } = playDefault();
    expect(end).toBeGreaterThanOrEqual(25_000);
    expect(end).toBeLessThanOrEqual(30_000);
  });

  it('shows a left turn, a right turn, then off-route inside the first 8 seconds', () => {
    const { first } = playDefault();
    const left = first.get('turn-left') ?? Infinity;
    const right = first.get('turn-right') ?? Infinity;
    const off = first.get('off-route') ?? Infinity;
    expect(left).toBeLessThan(right);
    expect(right).toBeLessThan(off);
    expect(off).toBeLessThan(8000);
  });
});
