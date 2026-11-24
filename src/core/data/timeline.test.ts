import { describe, expect, it } from 'vitest';
import { createRouteRunner } from '../route';
import { CUE_IDS, type CueId } from '../types';
import { DEFAULT_ROUTE } from './routes';
import { PRESETS } from './vocabularies';
import { findAmbiguities } from '../similarity';

/**
 * Brief 3.1 acceptance: the default loop exercises every cue within roughly
 * 25 to 30 seconds, with a left turn, a right turn and a distinct third cue
 * (off-route or arrive) inside the first ~8 seconds.
 *
 * This test prints the measured timeline so the run is auditable, and asserts
 * every preset is warning-free at the 0.8 similarity threshold.
 */

const FRAME = 1000 / 60;

function play(): { events: { t: number; cue: CueId }[]; end: number } {
  const runner = createRouteRunner(DEFAULT_ROUTE.points, DEFAULT_ROUTE.options);
  const events: { t: number; cue: CueId }[] = [];
  let end = 0;
  for (let t = FRAME; t <= 60_000; t += FRAME) {
    const step = runner.step(FRAME);
    for (const cue of step.cues) events.push({ t, cue });
    if (step.done) {
      end = t;
      break;
    }
  }
  return { events, end };
}

const firstTimes = (events: { t: number; cue: CueId }[]): Map<CueId, number> => {
  const first = new Map<CueId, number>();
  for (const { t, cue } of events) if (!first.has(cue)) first.set(cue, t);
  return first;
};

describe('default route cue timeline', () => {
  it('prints the timeline and meets the 3.1 timing constraints', () => {
    const { events, end } = play();
    const first = firstTimes(events);

    const lines = events.map(
      ({ t, cue }) => `  ${t.toFixed(0).padStart(5)} ms  ${cue.padEnd(12)}`,
    );
    console.log(`Cue timeline (default route, ${events.length} cues, ends ${end.toFixed(0)} ms):`);
    console.log(lines.join('\n'));

    expect([...first.keys()].sort()).toEqual([...CUE_IDS].sort());
    expect(end).toBeLessThanOrEqual(30_000);

    const left = first.get('turn-left') ?? Infinity;
    const right = first.get('turn-right') ?? Infinity;
    const distinct = Math.min(
      first.get('off-route') ?? Infinity,
      first.get('arrive') ?? Infinity,
    );

    expect(left).toBeLessThan(right);
    expect(left).toBeLessThan(8000);
    expect(right).toBeLessThan(8000);
    expect(distinct).toBeLessThan(8000);
  });

  it('keeps every preset warning-free at the 0.8 threshold', () => {
    for (const preset of PRESETS) {
      const warnings = findAmbiguities(preset);
      console.log(`Preset "${preset.name}": ${warnings.length} similarity warning(s)`);
      expect(warnings, preset.name).toEqual([]);
    }
  });
});
