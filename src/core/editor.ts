import type { ChannelId, HapticEvent, Pattern, Shape, Vocabulary } from './types';
import { CUE_IDS, type CueId } from './types';

/**
 * Phase 5 editor model. Pure (no DOM, no React) so every gesture the lane
 * timeline performs can be unit tested: add, snap, move, resize, delete,
 * id generation, duplicate, and delete-with-reassign.
 *
 * The timeline axis is fixed at 0..1500 ms and every time value snaps to 10 ms
 * (brief 3.4 / 4.3).
 */
export const EDITOR = {
  axisMs: 1500,
  snapMs: 10,
  defaultDurationMs: 80,
  defaultIntensity: 0.7,
  minDurationMs: 20,
  maxDurationMs: 600,
  minIntensity: 0.1,
  maxIntensity: 1,
  maxEvents: 8,
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function snapMs(ms: number): number {
  return Math.round(ms / EDITOR.snapMs) * EDITOR.snapMs;
}

/** Snap and clamp one event to the axis and the brief 4.3 ranges. */
export function clampEvent(event: HapticEvent): HapticEvent {
  const durationMs = clamp(
    snapMs(event.durationMs),
    EDITOR.minDurationMs,
    EDITOR.maxDurationMs,
  );
  const startMs = clamp(snapMs(event.startMs), 0, EDITOR.axisMs - durationMs);
  const intensity =
    Math.round(clamp(event.intensity, EDITOR.minIntensity, EDITOR.maxIntensity) * 100) / 100;
  const shape: Shape = event.shape ?? 'flat';
  return { channel: event.channel, startMs, durationMs, intensity, shape };
}

export function patternTotalMs(events: readonly HapticEvent[]): number {
  return events.reduce((end, event) => Math.max(end, event.startMs + event.durationMs), 0);
}

/** Tap on empty lane space: 80 ms at 0.7 intensity, snapped. */
export function addEvent(
  events: readonly HapticEvent[],
  channel: ChannelId,
  startMs: number,
): HapticEvent[] {
  return [
    ...events,
    clampEvent({
      channel,
      startMs,
      durationMs: EDITOR.defaultDurationMs,
      intensity: EDITOR.defaultIntensity,
      shape: 'flat',
    }),
  ];
}

export function moveEvent(
  events: readonly HapticEvent[],
  index: number,
  startMs: number,
): HapticEvent[] {
  return events.map((event, i) =>
    i === index ? clampEvent({ ...event, startMs }) : event,
  );
}

export function resizeEvent(
  events: readonly HapticEvent[],
  index: number,
  durationMs: number,
): HapticEvent[] {
  return events.map((event, i) => {
    if (i !== index) return event;
    const startMs = Math.max(0, Math.min(event.startMs, EDITOR.axisMs - EDITOR.minDurationMs));
    const maxForStart = Math.min(EDITOR.maxDurationMs, EDITOR.axisMs - startMs);
    return clampEvent({ ...event, durationMs: Math.min(durationMs, maxForStart) });
  });
}

export function deleteEvent(events: readonly HapticEvent[], index: number): HapticEvent[] {
  return events.filter((_, i) => i !== index);
}

export function setEventIntensity(
  events: readonly HapticEvent[],
  index: number,
  intensity: number,
): HapticEvent[] {
  return events.map((event, i) =>
    i === index ? clampEvent({ ...event, intensity }) : event,
  );
}

export function setEventShape(
  events: readonly HapticEvent[],
  index: number,
  shape: Shape,
): HapticEvent[] {
  return events.map((event, i) => (i === index ? { ...event, shape } : event));
}

export function normalizeEvents(events: readonly HapticEvent[]): HapticEvent[] {
  return events.map(clampEvent);
}

/**
 * Editor-open normalisation: snap and clamp every field, but keep the event's
 * start anywhere on the 0..1500 ms axis instead of forcing start + duration to
 * fit. A pattern that runs past the axis must stay visible so the live
 * validation can report it and block Save; the first move/resize then snaps it
 * back into range via `clampEvent`.
 */
export function normalizeForEditing(events: readonly HapticEvent[]): HapticEvent[] {
  return events.map((event) => {
    const durationMs = clamp(
      snapMs(event.durationMs),
      EDITOR.minDurationMs,
      EDITOR.maxDurationMs,
    );
    const startMs = clamp(snapMs(event.startMs), 0, EDITOR.axisMs);
    const intensity =
      Math.round(clamp(event.intensity, EDITOR.minIntensity, EDITOR.maxIntensity) * 100) / 100;
    return {
      channel: event.channel,
      startMs,
      durationMs,
      intensity,
      shape: event.shape ?? 'flat',
    };
  });
}

/** Lowercase ASCII slug. Non-Latin names fall back to "pattern". */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'pattern';
}

/** Short, stable suffix for generated ids. Injectable for deterministic tests. */
export function shortSuffix(random: () => number = Math.random): string {
  return Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
}

/**
 * Stable id: slug of the name plus a short suffix, kept within the codec's
 * 64-character id rule and unique against the vocabulary's existing ids.
 */
export function createPatternId(
  name: string,
  existingIds: readonly string[],
  suffix: string = shortSuffix(),
): string {
  const base = `${slugify(name)}-${suffix}`.slice(0, 64);
  if (!existingIds.includes(base)) return base;
  for (let n = 2; ; n++) {
    const tail = `-${n}`;
    const candidate = `${base.slice(0, 64 - tail.length)}${tail}`;
    if (!existingIds.includes(candidate)) return candidate;
  }
}

export function emptyPattern(name = 'New pattern'): Pattern {
  return {
    id: 'draft',
    name,
    description: '',
    events: [],
    builtin: false,
  };
}

export function duplicatePattern(
  source: Pattern,
  existingIds: readonly string[],
  suffix?: string,
  name = `${source.name} (copy)`,
): Pattern {
  return {
    id: createPatternId(name, existingIds, suffix),
    name,
    description: source.description,
    events: normalizeEvents(source.events.map((event) => ({ ...event }))),
    builtin: false,
  };
}

export function upsertPattern(vocabulary: Vocabulary, pattern: Pattern): Vocabulary {
  return {
    ...vocabulary,
    patterns: { ...vocabulary.patterns, [pattern.id]: { ...pattern, builtin: false } },
  };
}

export interface DeletePatternResult {
  vocabulary: Vocabulary;
  reassigned: CueId[];
}

/**
 * Delete a custom pattern and point every cue that used it back at the base
 * preset's assignment (brief 3.3: tell the user which cues moved).
 * Built-in patterns are read-only and cannot be deleted.
 */
export function deletePattern(
  vocabulary: Vocabulary,
  patternId: string,
  basePreset: Vocabulary,
): DeletePatternResult {
  const pattern = vocabulary.patterns[patternId];
  if (!pattern || pattern.builtin) return { vocabulary, reassigned: [] };

  const patterns = Object.fromEntries(
    Object.entries(vocabulary.patterns).filter(([id]) => id !== patternId),
  );

  const assignments = { ...vocabulary.assignments };
  const reassigned: CueId[] = [];
  for (const cue of CUE_IDS) {
    if (assignments[cue] !== patternId) continue;
    const fallback = basePreset.assignments[cue];
    if (!fallback) continue;
    assignments[cue] = fallback;
    reassigned.push(cue);
  }

  return { vocabulary: { ...vocabulary, patterns, assignments }, reassigned };
}
