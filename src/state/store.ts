import { create } from 'zustand';
import { createAudioAdapter } from '../adapters/audio';
import { createHapticBus } from '../adapters/bus';
import { createBrowserCompressor } from '../adapters/compression';
import { createVibrationAdapter } from '../adapters/vibration';
import {
  createVisualAdapter,
  initialVisualState,
  type VisualChannelState,
} from '../adapters/visual';
import { decodeVocabulary, parseVocabularyJson, payloadFromHash } from '../core/codec';
import { resolveCue } from '../core/cues';
import { DEFAULT_ROUTE } from '../core/data/routes';
import { DEFAULT_VOCABULARY } from '../core/data/vocabularies';
import { createRouteRunner } from '../core/route';
import type { CueId, Pattern, Point, Vocabulary } from '../core/types';

const STORAGE_KEY = 'wayfinder:vocabulary';
const LOOP_HOLD_MS = 800;
const INITIAL_WALKER: Point = DEFAULT_ROUTE.points[0] ?? { x: 180, y: 440 };

export interface PlaygroundState {
  vocabulary: Vocabulary;
  activeCue: CueId;
  activePattern: Pattern;
  cueCount: number;
  channels: VisualChannelState;
  muted: boolean;
  running: boolean;
  walker: Point;
  headingDeg: number;
  toggleSound: () => void;
  toggleRunning: () => void;
  setVocabulary: (vocab: Vocabulary, persist?: boolean) => void;
}

let userActivated = false;
const bus = createHapticBus();
const audio = createAudioAdapter();
const vibration = createVibrationAdapter(() => userActivated);

bus.subscribe(
  createVisualAdapter((channels) => {
    usePlaygroundStore.setState({ channels });
  }),
);
bus.subscribe(audio);
bus.subscribe(vibration);

const runner = createRouteRunner(DEFAULT_ROUTE.points, DEFAULT_ROUTE.options);
let holdAfterDoneMs = 0;

export const usePlaygroundStore = create<PlaygroundState>((set, get) => ({
  vocabulary: DEFAULT_VOCABULARY,
  activeCue: 'start',
  activePattern: resolveCue(DEFAULT_VOCABULARY, 'start'),
  cueCount: 0,
  channels: initialVisualState(),
  muted: true,
  running: true,
  walker: INITIAL_WALKER,
  headingDeg: 0,

  toggleSound() {
    userActivated = true;
    audio.unlock();
    const nextMuted = !get().muted;
    audio.setMuted(nextMuted);
    set({ muted: nextMuted });
    if (!nextMuted) {
      bus.play(get().activePattern, { source: 'preview', cue: get().activeCue });
    }
  },

  toggleRunning() {
    const next = !get().running;
    if (!next) bus.stop();
    set({ running: next });
  },

  setVocabulary(vocabulary, persist = true) {
    const cue = get().activeCue;
    set({
      vocabulary,
      activePattern: resolveCue(vocabulary, cue),
    });
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(vocabulary));
      } catch {
        // Ignore unavailable or quota-exceeded storage.
      }
    }
  },
}));

export function stepRunner(dtMs: number): void {
  const state = usePlaygroundStore.getState();
  if (!state.running) return;

  const step = runner.step(dtMs);
  const dx = step.position.x - state.walker.x;
  const dy = step.position.y - state.walker.y;
  const headingDeg =
    dx * dx + dy * dy > 0.001 ? (Math.atan2(dx, -dy) * 180) / Math.PI : state.headingDeg;

  if (step.cues.length > 0) {
    const cue = step.cues[step.cues.length - 1] ?? state.activeCue;
    const pattern = resolveCue(state.vocabulary, cue);
    usePlaygroundStore.setState({
      walker: step.position,
      headingDeg,
      activeCue: cue,
      activePattern: pattern,
      cueCount: state.cueCount + step.cues.length,
    });
    bus.play(pattern, { source: 'runner', cue });
  } else if (dx !== 0 || dy !== 0) {
    usePlaygroundStore.setState({ walker: step.position, headingDeg });
  }

  if (step.done) {
    holdAfterDoneMs += dtMs;
    if (holdAfterDoneMs >= LOOP_HOLD_MS) {
      holdAfterDoneMs = 0;
      runner.reset();
    }
  }
}

export async function hydrateVocabularyFromEnv(): Promise<void> {
  try {
    const payload = payloadFromHash(window.location.hash);
    if (payload) {
      const fromHash = await decodeVocabulary(payload, createBrowserCompressor());
      if (fromHash) {
        usePlaygroundStore.getState().setVocabulary(fromHash, false);
        return;
      }
    }
  } catch {
    // Ignore malformed URL hash.
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const parsed = parseVocabularyJson(saved);
    if (parsed.ok) {
      usePlaygroundStore.getState().setVocabulary(parsed.value, false);
    }
  } catch {
    // Ignore blocked or corrupted localStorage.
  }
}
