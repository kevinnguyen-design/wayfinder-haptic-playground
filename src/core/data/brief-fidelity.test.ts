import { describe, expect, it } from 'vitest';
import { PATTERNS, PATTERN_LIBRARY } from './patterns';
import { DEFAULT_VOCABULARY, PRESETS } from './vocabularies';
import { findAmbiguities } from '../similarity';
import { validateVocabulary } from '../validate';
import type { CueId, Pattern, Vocabulary } from '../types';

/**
 * Data-fidelity spec for brief section 5. This is the content contract: the
 * pattern library and the four presets are transcribed from `docs/brief.md`
 * (5.1, 5.2, 5.3) and must not drift.
 *
 * Brief 5.3 explicitly allows a built-in preset's assignments to be adjusted
 * when the literal table would make the preset warn against itself ("adjust
 * assignments so the preset itself has no warnings"). Two presets need that:
 * armband-only (5.3.2) and insoles-only (5.3.3). The adjustments are asserted
 * below and proven necessary; every other assignment is the literal table.
 */

const EVENT = (e: { channel: string; startMs: number; durationMs: number; intensity: number; shape?: string }) =>
  `${e.channel}@${e.startMs}+${e.durationMs} I${e.intensity}` +
  (e.shape && e.shape !== 'flat' ? ` ${e.shape}` : '');

const BRIEF_PATTERNS: { id: string; name: string; description: string; events: string[] }[] = [
  { id: 'tick-soft', name: 'Soft tick', description: 'one soft tap', events: ['armband@0+40 I0.3'] },
  {
    id: 'tick-L',
    name: 'Light tap, left foot',
    description: 'a light tap on the left foot',
    events: ['insole-l@0+60 I0.5'],
  },
  {
    id: 'tick-R',
    name: 'Light tap, right foot',
    description: 'a light tap on the right foot',
    events: ['insole-r@0+60 I0.5'],
  },
  {
    id: 'double-L',
    name: 'Firm double, left foot',
    description: 'two firm pulses on the left foot',
    events: ['insole-l@0+90 I0.9', 'insole-l@180+90 I0.9'],
  },
  {
    id: 'double-R',
    name: 'Firm double, right foot',
    description: 'two firm pulses on the right foot',
    events: ['insole-r@0+90 I0.9', 'insole-r@180+90 I0.9'],
  },
  {
    id: 'long-L',
    name: 'Long press, left foot',
    description: 'one long pulse on the left foot',
    events: ['insole-l@0+350 I0.8'],
  },
  {
    id: 'long-R',
    name: 'Long press, right foot',
    description: 'one long pulse on the right foot',
    events: ['insole-r@0+350 I0.8'],
  },
  {
    id: 'alternate-feet',
    name: 'Alternate feet',
    description: 'left then right foot, twice',
    events: [
      'insole-l@0+200 I0.8',
      'insole-r@260+200 I0.8',
      'insole-l@520+200 I0.8',
      'insole-r@780+200 I0.8',
    ],
  },
  {
    id: 'rising-three',
    name: 'Rising three',
    description: 'three armband pulses that grow stronger',
    events: ['armband@0+110 I0.4', 'armband@200+110 I0.6', 'armband@400+240 I0.9'],
  },
  {
    id: 'soft-double-arm',
    name: 'Soft double, armband',
    description: 'two gentle armband pulses',
    events: ['armband@0+70 I0.35', 'armband@160+70 I0.35'],
  },
  {
    id: 'alarm-all',
    name: 'All-device buzz',
    description: 'every device buzzes together',
    events: ['insole-l@0+500 I0.9', 'insole-r@0+500 I0.9', 'armband@0+500 I0.9'],
  },
  {
    id: 'swell-arm',
    name: 'Armband swell',
    description: 'one armband pulse that fades in',
    events: ['armband@0+450 I0.7 rampUp'],
  },
  {
    id: 'short-long-arm',
    name: 'Short then long, armband',
    description: 'a short pulse then a long one',
    events: ['armband@0+60 I0.5', 'armband@160+300 I0.5'],
  },
  {
    id: 'long-short-arm',
    name: 'Long then short, armband',
    description: 'a long pulse then a short one',
    events: ['armband@0+300 I0.5', 'armband@400+60 I0.5'],
  },
  {
    id: 'echo-L',
    name: 'Left foot with armband echo',
    description: 'a firm left pulse, then a soft armband echo',
    events: ['insole-l@0+90 I0.9', 'armband@200+70 I0.35'],
  },
  {
    id: 'echo-R',
    name: 'Right foot with armband echo',
    description: 'a firm right pulse, then a soft armband echo',
    events: ['insole-r@0+90 I0.9', 'armband@200+70 I0.35'],
  },
];

// Brief 5.2.
const DEFAULT_ASSIGNMENTS: Record<CueId, string> = {
  start: 'soft-double-arm',
  continue: 'tick-soft',
  'slight-left': 'tick-L',
  'slight-right': 'tick-R',
  'turn-left': 'double-L',
  'turn-right': 'double-R',
  'u-turn': 'alternate-feet',
  'off-route': 'alarm-all',
  arrive: 'rising-three',
};

// Brief 5.3.2, literal table (before the warning-removal adjustment).
const ARMBAND_ONLY_LITERAL: Record<CueId, string> = {
  start: 'soft-double-arm',
  continue: 'tick-soft',
  'slight-left': 'soft-double-arm',
  'slight-right': 'tick-soft',
  'turn-left': 'short-long-arm',
  'turn-right': 'long-short-arm',
  'u-turn': 'rising-three',
  'off-route': 'alarm-all',
  arrive: 'swell-arm',
};

// Brief 5.3.3, literal table (before the warning-removal adjustment).
const INSOLES_ONLY_LITERAL: Record<CueId, string> = {
  start: 'long-R',
  continue: 'tick-L',
  'slight-left': 'tick-L',
  'slight-right': 'tick-R',
  'turn-left': 'double-L',
  'turn-right': 'double-R',
  'u-turn': 'alternate-feet',
  'off-route': 'alarm-all',
  arrive: 'long-L',
};

// Brief 5.3.4: Echo is Default with the turns layered on function.
const ECHO_ASSIGNMENTS: Record<CueId, string> = {
  ...DEFAULT_ASSIGNMENTS,
  'turn-left': 'echo-L',
  'turn-right': 'echo-R',
};

const pattern = (id: string): Pattern => {
  const found = PATTERNS[id];
  if (!found) throw new Error(`missing pattern ${id}`);
  return found;
};

const preset = (id: string): Vocabulary => {
  const found = PRESETS.find((v) => v.id === id);
  if (!found) throw new Error(`missing preset ${id}`);
  return found;
};

const withAssignments = (assignments: Record<CueId, string>): Vocabulary => ({
  ...DEFAULT_VOCABULARY,
  assignments,
});

describe('brief 5.1 pattern library', () => {
  it('lists exactly the 16 brief patterns, in order', () => {
    expect(PATTERN_LIBRARY.map((p) => p.id)).toEqual(BRIEF_PATTERNS.map((p) => p.id));
  });

  it.each(BRIEF_PATTERNS)('$id matches the brief name and caption', ({ id, name, description }) => {
    expect(pattern(id).name).toBe(name);
    expect(pattern(id).description).toBe(description);
  });

  it.each(BRIEF_PATTERNS)('$id matches the brief channels, timings, intensities and shape', ({ id, events }) => {
    expect(pattern(id).events.map(EVENT)).toEqual(events);
  });

  it('marks every library pattern built-in', () => {
    for (const p of PATTERN_LIBRARY) expect(p.builtin).toBe(true);
  });
});

describe('brief 5.2 default vocabulary', () => {
  it('is the first preset and matches the table exactly', () => {
    expect(DEFAULT_VOCABULARY).toBe(PRESETS[0]);
    expect(DEFAULT_VOCABULARY.assignments).toEqual(DEFAULT_ASSIGNMENTS);
  });
});

describe('brief 5.3 preset vocabularies', () => {
  it('ships the four presets in order with the brief names', () => {
    expect(PRESETS.map((v) => v.id)).toEqual([
      'wayfinder-default',
      'armband-only',
      'insoles-only',
      'echo',
    ]);
    expect(PRESETS.map((v) => v.name)).toEqual([
      'Wayfinder Default',
      'Armband only (quiet)',
      'Insoles only (function first)',
      'Echo (comfort layered on function)',
    ]);
  });

  it('Echo is Default with only the two turns swapped', () => {
    expect(preset('echo').assignments).toEqual(ECHO_ASSIGNMENTS);
  });

  it('armband-only matches brief 5.3.2 except the documented warning-removal swap', () => {
    expect(preset('armband-only').assignments).toEqual({
      ...ARMBAND_ONLY_LITERAL,
      'slight-left': 'echo-L',
      'slight-right': 'echo-R',
    });
  });

  it('insoles-only matches brief 5.3.3 except the documented warning-removal swap', () => {
    expect(preset('insoles-only').assignments).toEqual({
      ...INSOLES_ONLY_LITERAL,
      continue: 'tick-soft',
    });
  });

  it('proves the two documented swaps are necessary to clear warnings', () => {
    expect(findAmbiguities(withAssignments(ARMBAND_ONLY_LITERAL)).length).toBeGreaterThan(0);
    expect(findAmbiguities(withAssignments(INSOLES_ONLY_LITERAL)).length).toBeGreaterThan(0);
  });

  it.each(PRESETS.map((v) => [v.name, v] as const))(
    '%s validates clean and has zero similarity warnings at 0.8',
    (_name, v) => {
      expect(validateVocabulary(v)).toEqual([]);
      expect(findAmbiguities(v)).toEqual([]);
    },
  );
});
