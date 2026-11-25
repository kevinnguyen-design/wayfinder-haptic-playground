import { CHANNELS } from './channels';
import { DEFAULT_VOCABULARY } from './data/vocabularies';
import type { ChannelId, CueId, Pattern, Point, Vocabulary } from './types';

export const CUE_LABELS: Readonly<Record<CueId, string>> = {
  start: 'Start',
  continue: 'Continue',
  'slight-left': 'Slight left',
  'slight-right': 'Slight right',
  'turn-left': 'Left turn',
  'turn-right': 'Right turn',
  'u-turn': 'U-turn',
  'off-route': 'Off route',
  arrive: 'Arrive',
};

/** Plain-language meanings from brief 5.2, shown beside each cue row. */
export const CUE_MEANINGS: Readonly<Record<CueId, string>> = {
  start: "Ready, we're going.",
  continue: 'Still on track.',
  'slight-left': 'Small correction left.',
  'slight-right': 'Small correction right.',
  'turn-left': 'Turn left.',
  'turn-right': 'Turn right.',
  'u-turn': 'Turn around.',
  'off-route': "You've left the route.",
  arrive: "You've arrived.",
};

const CHANNEL_TAGS: Readonly<Record<ChannelId, string>> = {
  'insole-l': 'L-INSOLE',
  'insole-r': 'R-INSOLE',
  armband: 'ARMBAND',
};

export function formatCueCaption(cue: CueId, pattern: Pattern): string {
  return `${CUE_LABELS[cue]}: ${pattern.description}.`;
}

export function formatPatternReadout(pattern: Pattern): string {
  const totalMs =
    pattern.events.length === 0
      ? 0
      : Math.max(...pattern.events.map((e) => e.startMs + e.durationMs));
  const count = pattern.events.length;
  const used = new Set(pattern.events.map((e) => e.channel));
  const tags = CHANNELS.filter((c) => used.has(c.id))
    .map((c) => CHANNEL_TAGS[c.id])
    .join(' + ');
  const ms = `${String(Math.round(totalMs)).padStart(4, '0')} ms`;
  const pulses = `${count} ${count === 1 ? 'pulse' : 'pulses'}`;
  return tags ? `${ms} · ${pulses} · ${tags}` : `${ms} · ${pulses}`;
}

/** Heading change thresholds in degrees (brief section 6). */
export const TURN_DEGREES = { slight: 20, turn: 50, uTurn: 135 } as const;

/**
 * Signed heading change at `at`, in degrees from -180 to 180.
 * Positive means clockwise on screen, which is a right turn because SVG y grows downward.
 */
export function headingChange(prev: Point, at: Point, next: Point): number {
  const ax = at.x - prev.x;
  const ay = at.y - prev.y;
  const bx = next.x - at.x;
  const by = next.y - at.y;
  const deg = (Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180) / Math.PI;
  // Round off float noise so a hand-built 20 degree bend lands on 20, not 19.9999999.
  return Math.round(deg * 1e6) / 1e6;
}

export function classifyTurn(prev: Point, at: Point, next: Point): CueId {
  const signed = headingChange(prev, at, next);
  const abs = Math.abs(signed);
  if (abs < TURN_DEGREES.slight) return 'continue';
  if (abs >= TURN_DEGREES.uTurn) return 'u-turn';
  const right = signed > 0;
  if (abs < TURN_DEGREES.turn) return right ? 'slight-right' : 'slight-left';
  return right ? 'turn-right' : 'turn-left';
}

/** Pattern for a cue. A broken assignment falls back to the default so playback never stops. */
export function resolveCue(vocab: Vocabulary, cue: CueId): Pattern {
  const assigned = vocab.patterns[vocab.assignments[cue]];
  if (assigned) return assigned;
  const fallback = DEFAULT_VOCABULARY.patterns[DEFAULT_VOCABULARY.assignments[cue]];
  if (!fallback) throw new Error(`Default vocabulary is missing cue ${cue}`);
  return fallback;
}
