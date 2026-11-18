import { CHANNELS } from './channels';
import { CUE_IDS, type CueId, type HapticEvent, type Pattern, type Vocabulary } from './types';

/**
 * Distinguishability heuristic (brief 3.6). A design rule of thumb, not validated research.
 *
 * Score = 0.4 * channels + 0.2 * count + 0.4 * rhythm, each part 0..1.
 *
 * - channels: overlap of the devices used (shared / all). Different feet read as
 *   different cues, so patterns on fully different channels never exceed 0.6.
 * - count: fewer events / more events. Two taps vs three taps is noticeable.
 * - rhythm: only compared when event counts match, otherwise 0. Events are sorted by
 *   onset; total duration is compared as a ratio (smaller + 10) / (larger + 10), and
 *   the normalised sequence of event durations and gaps is compared by L1 distance.
 *   The +10 ms softens very short patterns.
 *
 * Intensity is ignored on purpose: the Vibration API cannot render it, and relative
 * strength is the hardest property to tell apart without a reference.
 */
export const SIMILARITY_WARNING = 0.8;

const WEIGHTS = { channels: 0.4, count: 0.2, rhythm: 0.4 } as const;
const SOFTEN_MS = 10;

const channelOrder = (e: HapticEvent) => CHANNELS.findIndex((c) => c.id === e.channel);
const ratio = (x: number, y: number) => (Math.min(x, y) + SOFTEN_MS) / (Math.max(x, y) + SOFTEN_MS);

function ordered(p: Pattern): HapticEvent[] {
  return [...p.events].sort((a, b) => a.startMs - b.startMs || channelOrder(a) - channelOrder(b));
}

function sequence(events: HapticEvent[]): { total: number; parts: number[] } {
  const end = Math.max(...events.map((e) => e.startMs + e.durationMs));
  const total = Math.max(1, end);
  const parts: number[] = [];
  for (let i = 0; i < events.length; i++) {
    const cur = events[i] as HapticEvent;
    parts.push(cur.durationMs / total);
    const next = events[i + 1];
    if (next) {
      const gap = Math.max(0, next.startMs - (cur.startMs + cur.durationMs));
      parts.push(gap / total);
    }
  }
  return { total, parts };
}

function rhythm(a: HapticEvent[], b: HapticEvent[]): number {
  if (a.length !== b.length) return 0;
  const sa = sequence(a);
  const sb = sequence(b);
  const totalRatio = ratio(sa.total, sb.total);
  let diff = 0;
  for (let i = 0; i < sa.parts.length; i++) {
    diff += Math.abs((sa.parts[i] as number) - (sb.parts[i] as number));
  }
  const seqSim = Math.max(0, 1 - diff / 2);
  return totalRatio * seqSim;
}

export function similarity(a: Pattern, b: Pattern): number {
  if (a.events.length === 0 || b.events.length === 0) return 0;
  const ca = new Set(a.events.map((e) => e.channel));
  const cb = new Set(b.events.map((e) => e.channel));
  const shared = [...ca].filter((c) => cb.has(c)).length;
  const channels = shared / new Set([...ca, ...cb]).size;
  const count =
    Math.min(a.events.length, b.events.length) / Math.max(a.events.length, b.events.length);
  const score =
    WEIGHTS.channels * channels +
    WEIGHTS.count * count +
    WEIGHTS.rhythm * rhythm(ordered(a), ordered(b));
  return Math.min(1, Math.max(0, score));
}

export interface Ambiguity {
  a: CueId;
  b: CueId;
  score: number;
}

/** Cue pairs whose patterns score above the warning threshold. */
export function findAmbiguities(v: Vocabulary): Ambiguity[] {
  const out: Ambiguity[] = [];
  for (let i = 0; i < CUE_IDS.length; i++) {
    for (let j = i + 1; j < CUE_IDS.length; j++) {
      const a = CUE_IDS[i] as CueId;
      const b = CUE_IDS[j] as CueId;
      const pa = v.patterns[v.assignments[a]];
      const pb = v.patterns[v.assignments[b]];
      if (!pa || !pb) continue;
      const score = similarity(pa, pb);
      if (score > SIMILARITY_WARNING) out.push({ a, b, score });
    }
  }
  return out;
}
