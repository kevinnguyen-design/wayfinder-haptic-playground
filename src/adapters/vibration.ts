import type { HapticAdapter } from './bus';
import type { Pattern } from '../core/types';

export function toVibrationSchedule(pattern: Pattern): number[] {
  if (pattern.events.length === 0) return [];
  const intervals = pattern.events
    .map((e) => ({ start: Math.max(0, e.startMs), end: Math.max(0, e.startMs + e.durationMs) }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: { start: number; end: number }[] = [];
  for (const cur of intervals) {
    const prev = merged[merged.length - 1];
    if (prev && cur.start <= prev.end) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }

  const out: number[] = [];
  let cursor = 0;
  for (const seg of merged) {
    const gap = Math.round(seg.start - cursor);
    const dur = Math.round(seg.end - seg.start);
    if (dur <= 0) continue;
    if (out.length === 0) {
      if (gap > 0) out.push(0, gap, dur);
      else out.push(dur);
    } else {
      out.push(Math.max(0, gap), dur);
    }
    cursor = seg.end;
  }
  return out;
}

export function createVibrationAdapter(getActivated: () => boolean = () => false): HapticAdapter {
  const canVibrate = () =>
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  return {
    play(pattern) {
      if (!canVibrate() || !getActivated()) return;
      const schedule = toVibrationSchedule(pattern);
      if (schedule.length === 0) return;
      try {
        navigator.vibrate(schedule);
      } catch {
        // Silent no-op when blocked by browser policy.
      }
    },
    stop() {
      if (!canVibrate() || !getActivated()) return;
      try {
        navigator.vibrate(0);
      } catch {
        // Silent no-op.
      }
    },
  };
}
