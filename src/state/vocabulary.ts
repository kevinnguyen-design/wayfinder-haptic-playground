import { findAmbiguities } from '../core/similarity';
import { CUE_IDS, type CueId, type Vocabulary } from '../core/types';
import { DEFAULT_VOCABULARY, PRESETS } from '../core/data/vocabularies';

/**
 * Phase 4 vocabulary helpers. Pure functions so assignment, reset and
 * ambiguity behaviour can be unit tested without React or storage.
 */

export const DEFAULT_PRESET_ID = 'wayfinder-default';

export function getPreset(id: string): Vocabulary {
  return PRESETS.find((preset) => preset.id === id) ?? DEFAULT_VOCABULARY;
}

/** The preset a vocabulary is based on. Custom ids fall back to Default. */
export function basePresetForVocabulary(vocabulary: Vocabulary): Vocabulary {
  return PRESETS.find((preset) => preset.id === vocabulary.id) ?? DEFAULT_VOCABULARY;
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * True only when the vocabulary still has exactly the preset's library and
 * assignments. Any manual swap, import or custom pattern makes it custom.
 */
export function vocabularyMatchesPreset(vocabulary: Vocabulary, preset: Vocabulary): boolean {
  const vocabIds = Object.keys(vocabulary.patterns).sort();
  const presetIds = Object.keys(preset.patterns).sort();
  if (!sameStrings(vocabIds, presetIds)) return false;
  return CUE_IDS.every((cue) => vocabulary.assignments[cue] === preset.assignments[cue]);
}

export function assignPattern(vocabulary: Vocabulary, cue: CueId, patternId: string): Vocabulary {
  if (!vocabulary.patterns[patternId]) return vocabulary;
  return {
    ...vocabulary,
    assignments: { ...vocabulary.assignments, [cue]: patternId },
  };
}

export function resetCueToBase(
  vocabulary: Vocabulary,
  cue: CueId,
  basePreset: Vocabulary,
): Vocabulary {
  return assignPattern(vocabulary, cue, basePreset.assignments[cue]);
}

export function customLabel(basePreset: Vocabulary): string {
  return `Custom, based on ${basePreset.name}`;
}

export type AmbiguityMap = Readonly<Record<CueId, readonly CueId[]>>;

/**
 * Every ambiguous partner per cue. `findAmbiguities` returns unordered pairs;
 * this expands them so both rows can show the warning. Callers memoise the
 * result against the vocabulary object.
 */
export function buildAmbiguityMap(vocabulary: Vocabulary): AmbiguityMap {
  const pairs = findAmbiguities(vocabulary);
  const map = Object.fromEntries(CUE_IDS.map((cue) => [cue, [] as CueId[]])) as Record<
    CueId,
    CueId[]
  >;
  for (const { a, b } of pairs) {
    map[a].push(b);
    map[b].push(a);
  }
  for (const cue of CUE_IDS) map[cue].sort();
  return map;
}
