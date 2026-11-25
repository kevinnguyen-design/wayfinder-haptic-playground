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
import {
  decodeVocabulary,
  parseVocabulary,
  parseVocabularyJson,
  payloadFromHash,
} from '../core/codec';
import { resolveCue } from '../core/cues';
import { DEFAULT_ROUTE } from '../core/data/routes';
import { DEFAULT_VOCABULARY } from '../core/data/vocabularies';
import { createRouteRunner } from '../core/route';
import type { CueId, Pattern, Point, Vocabulary } from '../core/types';
import {
  DEFAULT_PRESET_ID,
  assignPattern as withAssignment,
  basePresetForVocabulary,
  getPreset,
  resetCueToBase,
  vocabularyMatchesPreset,
} from './vocabulary';

const STORAGE_KEY = 'wayfinder:vocabulary';
const LOOP_HOLD_MS = 800;
const INITIAL_WALKER: Point = DEFAULT_ROUTE.points[0] ?? { x: 180, y: 440 };

export interface LastPlayed {
  cue: CueId;
  patternId: string;
  seq: number;
}

export interface VocabularyMeta {
  basePresetId?: string;
  custom?: boolean;
}

export interface ImportResult {
  ok: boolean;
  error?: string;
}

export interface PlaygroundState {
  vocabulary: Vocabulary;
  basePresetId: string;
  custom: boolean;
  lastPlayed: LastPlayed | null;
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
  setVocabulary: (vocabulary: Vocabulary, persist?: boolean, meta?: VocabularyMeta) => void;
  assignPattern: (cue: CueId, patternId: string) => void;
  resetCue: (cue: CueId) => void;
  resetVocabulary: () => void;
  selectPreset: (presetId: string) => void;
  playPattern: (pattern: Pattern, cue?: CueId) => void;
  playCue: (cue: CueId) => void;
  importVocabulary: (text: string) => ImportResult;
}

interface StoredVocabulary {
  version: 1;
  vocabulary: Vocabulary;
  basePresetId: string;
  custom: boolean;
}

function persistVocabulary(vocabulary: Vocabulary, basePresetId: string, custom: boolean): void {
  try {
    const stored: StoredVocabulary = { version: 1, vocabulary, basePresetId, custom };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Ignore unavailable or quota-exceeded storage.
  }
}

function parseStoredVocabulary(raw: string): StoredVocabulary | null {
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;

  const envelope = value as Record<string, unknown>;
  const candidate = 'vocabulary' in envelope ? envelope.vocabulary : value;
  const parsed = parseVocabulary(candidate);
  if (!parsed.ok) return null;

  const requestedBase = typeof envelope.basePresetId === 'string' ? envelope.basePresetId : null;
  const base = requestedBase
    ? getPreset(requestedBase)
    : basePresetForVocabulary(parsed.value);
  const custom =
    typeof envelope.custom === 'boolean'
      ? envelope.custom
      : !vocabularyMatchesPreset(parsed.value, base);

  return { version: 1, vocabulary: parsed.value, basePresetId: base.id, custom };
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
  basePresetId: DEFAULT_PRESET_ID,
  custom: false,
  lastPlayed: null,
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

  setVocabulary(vocabulary, persist = true, meta = {}) {
    const base = getPreset(meta.basePresetId ?? basePresetForVocabulary(vocabulary).id);
    const custom = meta.custom ?? !vocabularyMatchesPreset(vocabulary, base);
    const cue = get().activeCue;
    set({
      vocabulary,
      basePresetId: base.id,
      custom,
      activePattern: resolveCue(vocabulary, cue),
    });
    if (persist) persistVocabulary(vocabulary, base.id, custom);
  },

  assignPattern(cue, patternId) {
    const state = get();
    const next = withAssignment(state.vocabulary, cue, patternId);
    if (next === state.vocabulary) return;
    const base = getPreset(state.basePresetId);
    state.setVocabulary(next, true, {
      basePresetId: base.id,
      custom: !vocabularyMatchesPreset(next, base),
    });
  },

  resetCue(cue) {
    const state = get();
    const base = getPreset(state.basePresetId);
    const next = resetCueToBase(state.vocabulary, cue, base);
    state.setVocabulary(next, true, {
      basePresetId: base.id,
      custom: !vocabularyMatchesPreset(next, base),
    });
  },

  resetVocabulary() {
    const base = getPreset(get().basePresetId);
    get().setVocabulary(base, true, { basePresetId: base.id, custom: false });
  },

  selectPreset(presetId) {
    const preset = getPreset(presetId);
    get().setVocabulary(preset, true, { basePresetId: preset.id, custom: false });
  },

  playPattern(pattern, cue) {
    const seq = (get().lastPlayed?.seq ?? 0) + 1;
    if (cue) set({ lastPlayed: { cue, patternId: pattern.id, seq } });
    bus.play(pattern, { source: 'preview', cue });
  },

  playCue(cue) {
    const state = get();
    state.playPattern(resolveCue(state.vocabulary, cue), cue);
  },

  importVocabulary(text) {
    const parsed = parseVocabularyJson(text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const base = basePresetForVocabulary(parsed.value);
    get().setVocabulary(parsed.value, true, {
      basePresetId: base.id,
      custom: !vocabularyMatchesPreset(parsed.value, base),
    });
    return { ok: true };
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
  const store = usePlaygroundStore.getState();
  let payload: string | null = null;
  try {
    payload = payloadFromHash(window.location.hash);
  } catch {
    // Ignore an unreadable location.
  }

  if (payload) {
    try {
      const fromHash = await decodeVocabulary(payload, createBrowserCompressor());
      if (fromHash) {
        const base = basePresetForVocabulary(fromHash);
        store.setVocabulary(fromHash, false, {
          basePresetId: base.id,
          custom: !vocabularyMatchesPreset(fromHash, base),
        });
        return;
      }
    } catch {
      // Malformed URLs are untrusted input and must never surface an error.
    }
    // A present but invalid hash wins over storage, and falls back to Default.
    store.setVocabulary(DEFAULT_VOCABULARY, false, {
      basePresetId: DEFAULT_PRESET_ID,
      custom: false,
    });
    return;
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const parsed = parseStoredVocabulary(saved);
    if (parsed) {
      store.setVocabulary(parsed.vocabulary, false, {
        basePresetId: parsed.basePresetId,
        custom: parsed.custom,
      });
    }
  } catch {
    // Blocked or corrupted storage must not break startup.
  }
}
