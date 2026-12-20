import type { HapticAdapter } from './bus';
import { CHANNELS } from '../core/channels';
import type { ChannelId, Pattern, Shape } from '../core/types';

export interface ChannelPulse {
  active: boolean;
  intensity: number;
  durationMs: number;
  shape: Shape;
  seq: number;
}

export type VisualChannelState = Record<ChannelId, ChannelPulse>;

function emptyPulse(): ChannelPulse {
  return { active: false, intensity: 0, durationMs: 0, shape: 'flat', seq: 0 };
}

export function initialVisualState(): VisualChannelState {
  return Object.fromEntries(
    CHANNELS.map((channel) => [channel.id, emptyPulse()]),
  ) as VisualChannelState;
}

export function samplePatternAt(pattern: Pattern, elapsedMs: number): Record<ChannelId, number> {
  const out = Object.fromEntries(CHANNELS.map((channel) => [channel.id, 0])) as Record<
    ChannelId,
    number
  >;
  for (const ev of pattern.events) {
    if (elapsedMs < ev.startMs || elapsedMs >= ev.startMs + ev.durationMs) continue;
    const progress = (elapsedMs - ev.startMs) / ev.durationMs;
    const shape = ev.shape ?? 'flat';
    let factor = 1;
    if (shape === 'rampUp') factor = progress;
    else if (shape === 'rampDown') factor = 1 - progress;
    out[ev.channel] = Math.max(out[ev.channel], ev.intensity * factor);
  }
  return out;
}

export function createVisualAdapter(onChange: (state: VisualChannelState) => void): HapticAdapter {
  let state = initialVisualState();
  let timers: ReturnType<typeof setTimeout>[] = [];

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers = [];
  }

  function emit() {
    onChange(
      Object.fromEntries(
        CHANNELS.map((channel) => [channel.id, { ...state[channel.id] }]),
      ) as VisualChannelState,
    );
  }

  function resetState() {
    const next = initialVisualState();
    for (const channel of CHANNELS) next[channel.id].seq = state[channel.id].seq;
    state = next;
  }

  return {
    play(pattern) {
      clearTimers();
      resetState();
      emit();

      for (const ev of pattern.events) {
        const startTimer = setTimeout(() => {
          const nextSeq = state[ev.channel].seq + 1;
          state[ev.channel] = {
            active: true,
            intensity: ev.intensity,
            durationMs: ev.durationMs,
            shape: ev.shape ?? 'flat',
            seq: nextSeq,
          };
          emit();

          const endTimer = setTimeout(() => {
            if (state[ev.channel].seq !== nextSeq) return;
            state[ev.channel] = {
              ...state[ev.channel],
              active: false,
              intensity: 0,
            };
            emit();
          }, ev.durationMs);
          timers.push(endTimer);
        }, ev.startMs);
        timers.push(startTimer);
      }
    },
    stop() {
      clearTimers();
      resetState();
      emit();
    },
  };
}
