import { CUE_IDS, type CueId, type Vocabulary } from '../core/types';
import { CUE_LABELS, formatPatternReadout } from '../core/cues';
import { usePlaygroundStore, type LastPlayed } from '../state/store';
import type { AmbiguityMap } from '../state/vocabulary';
import { PulseTape } from './PulseTape';

export interface VocabularyListProps {
  vocabulary: Vocabulary;
  basePresetName: string;
  ambiguities: AmbiguityMap;
  lastPlayed: LastPlayed | null;
  onOpenPicker: (cue: CueId, opener: HTMLButtonElement) => void;
  onEditPattern: (cue: CueId, opener: HTMLButtonElement) => void;
}

export function VocabularyList({
  vocabulary,
  basePresetName,
  ambiguities,
  lastPlayed,
  onOpenPicker,
  onEditPattern,
}: VocabularyListProps) {
  const playCue = usePlaygroundStore((state) => state.playCue);
  const resetCue = usePlaygroundStore((state) => state.resetCue);

  return (
    <ul
      data-testid="vocabulary-list"
      data-last-played={lastPlayed?.cue ?? ''}
      className="flex flex-col gap-3"
    >
      {CUE_IDS.map((cue) => {
        const patternId = vocabulary.assignments[cue];
        const pattern = vocabulary.patterns[patternId];
        if (!pattern) return null;
        const warnings = ambiguities[cue];
        const wasPlayed = lastPlayed?.cue === cue;

        return (
          <li
            key={cue}
            data-testid="cue-row"
            data-cue={cue}
            data-pattern-id={pattern.id}
            data-last-played={wasPlayed ? 'true' : undefined}
            className="clay-card flex flex-col gap-3 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2">
                <span className="text-base font-bold leading-tight text-[var(--ink)]">
                  {CUE_LABELS[cue]}
                </span>
                <span className="rounded-full border-2 border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono-readout text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  {cue}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="cue-play"
                  onClick={() => playCue(cue)}
                  aria-label={`Play ${pattern.name} for ${CUE_LABELS[cue]}`}
                  className="clay-button min-h-[44px] min-w-[44px] border-[var(--accent)] bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--accent-ink)] cursor-pointer"
                >
                  Play
                </button>
                <button
                  type="button"
                  data-testid="cue-change"
                  onClick={(event) => onOpenPicker(cue, event.currentTarget)}
                  aria-label={`Change pattern for ${CUE_LABELS[cue]}`}
                  className="clay-button min-h-[44px] min-w-[44px] bg-[var(--surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-hover)]"
                >
                  Change
                </button>
                <button
                  type="button"
                  data-testid="cue-edit"
                  onClick={(event) => onEditPattern(cue, event.currentTarget)}
                  aria-label={`${pattern.builtin ? 'Copy & edit' : 'Edit'} ${pattern.name}${
                    pattern.builtin ? ' (duplicates the built-in pattern)' : ''
                  }`}
                  className="clay-button min-h-[44px] min-w-[44px] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-raised)]"
                >
                  {pattern.builtin ? 'Copy & edit' : 'Edit'}
                </button>
                <button
                  type="button"
                  data-testid="cue-reset"
                  onClick={() => resetCue(cue)}
                  aria-label={`Reset ${CUE_LABELS[cue]} to ${basePresetName}`}
                  className="clay-button min-h-[44px] min-w-[44px] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--ink-muted)] cursor-pointer hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="break-words text-sm font-semibold leading-snug text-[var(--ink)]">
                  {pattern.name}
                </p>
                <p className="font-mono-readout text-xs text-[var(--ink-muted)]">
                  {formatPatternReadout(pattern)}
                </p>
              </div>
              <PulseTape
                key={wasPlayed ? `played-${lastPlayed?.seq ?? 0}` : 'idle'}
                pattern={pattern}
                active={wasPlayed}
                className="mt-2"
              />
              {warnings.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  {warnings.map((other) => (
                    <p
                      key={other}
                      data-testid="cue-warning"
                      className="rounded-[var(--radius-control)] border-2 border-[var(--signal)] bg-[var(--signal-fill)] px-3 py-1.5 text-xs font-semibold leading-snug text-[var(--signal-text)]"
                    >
                      Similar to {CUE_LABELS[other]}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
