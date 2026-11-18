import type { HapticAdapter } from './bus';
import type { ChannelId, HapticEvent, Pattern } from '../core/types';

export interface ChannelAudioSpec {
  wave: OscillatorType;
  freqHz: number;
  pan: number;
}

export interface EnvelopePoints {
  attackEndSec: number;
  holdEndSec: number;
  releaseEndSec: number;
  startGain: number;
  endGain: number;
}

const DEFAULT_MAX_GAIN = 0.28;
const ATTACK_SEC = 0.005;
const RELEASE_SEC = 0.02;

export function channelAudioSpec(channel: ChannelId): ChannelAudioSpec {
  switch (channel) {
    case 'insole-l':
      return { wave: 'triangle', freqHz: 98, pan: -0.5 };
    case 'insole-r':
      return { wave: 'triangle', freqHz: 112, pan: 0.5 };
    case 'armband':
      return { wave: 'sine', freqHz: 310, pan: 0 };
  }
}

export function envelopePoints(event: HapticEvent, maxGain = DEFAULT_MAX_GAIN): EnvelopePoints {
  const durSec = Math.max(0.02, event.durationMs / 1000);
  const attackEndSec = Math.min(ATTACK_SEC, durSec * 0.5);
  const peak = Math.max(0.01, Math.min(1, event.intensity)) * maxGain;
  const shape = event.shape ?? 'flat';
  const startGain = shape === 'rampUp' ? peak * 0.15 : peak;
  const endGain = shape === 'rampDown' ? peak * 0.15 : peak;

  return {
    attackEndSec,
    holdEndSec: durSec,
    releaseEndSec: durSec + RELEASE_SEC,
    startGain,
    endGain,
  };
}

export type AudioAdapter = HapticAdapter & {
  unlock(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
};

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | undefined {
  const g = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

export function createAudioAdapter(): AudioAdapter {
  let ctx: AudioContext | undefined;
  let muted = true;
  const activeOsc = new Set<OscillatorNode>();

  function stopActive() {
    for (const osc of activeOsc) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped or disconnected.
      }
    }
    activeOsc.clear();
  }

  return {
    unlock() {
      try {
        if (!ctx) {
          const Ctor = getAudioContextCtor();
          if (!Ctor) return;
          ctx = new Ctor();
        }
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
      } catch {
        // Blocked or unsupported Web Audio environment.
      }
    },
    setMuted(next) {
      muted = next;
      if (muted) stopActive();
    },
    isMuted() {
      return muted;
    },
    play(pattern: Pattern) {
      if (muted || !ctx) return;
      try {
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const now = ctx.currentTime;
        for (const ev of pattern.events) {
          const spec = channelAudioSpec(ev.channel);
          const env = envelopePoints(ev);
          const start = now + ev.startMs / 1000;

          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = spec.wave;
          osc.frequency.setValueAtTime(spec.freqHz, start);

          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(env.startGain, start + env.attackEndSec);
          gain.gain.linearRampToValueAtTime(env.endGain, start + env.holdEndSec);
          gain.gain.linearRampToValueAtTime(0.0001, start + env.releaseEndSec);

          osc.connect(gain);
          if (typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(spec.pan, start);
            gain.connect(panner);
            panner.connect(ctx.destination);
          } else {
            gain.connect(ctx.destination);
          }

          activeOsc.add(osc);
          osc.onended = () => {
            activeOsc.delete(osc);
            osc.disconnect();
            gain.disconnect();
          };
          osc.start(start);
          osc.stop(start + env.releaseEndSec + 0.005);
        }
      } catch {
        // Ignore audio scheduling errors cleanly.
      }
    },
    stop() {
      stopActive();
    },
  };
}
