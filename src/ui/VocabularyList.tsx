import { CUE_IDS, type CueId, type Vocabulary } from '../core/types';
import { CUE_LABELS, CUE_MEANINGS, formatPatternReadout } from '../core/cues';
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
      className="border border-[var(--rule)] bg-[var(--surface)]"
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
            className="grid gap-3 border-b border-[var(--rule)] px-3 py-4 last:border-b-0 sm:grid-cols-[10.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:px-4"
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-mono-readout text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  {cue}
                </span>
                <span className="text-base font-bold leading-tight text-[var(--ink)]">
                  {CUE_LABELS[cue]}
                </span>
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[var(--ink-muted)]">
                {CUE_MEANINGS[cue]}
              </p>
            </div>

            <div className="min-w-0">
              <p className="break-words text-[15px] font-semibold leading-snug text-[var(--ink)]">
                {pattern.name}
              </p>
              <p className="mt-0.5 break-words text-[13px] leading-snug text-[var(--ink-muted)]">
                {pattern.description}
              </p>
              <p className="mt-1.5 font-mono-readout text-xs text-[var(--ink-muted)]">
                {formatPatternReadout(pattern)}
              </p>
              <PulseTape
                key={wasPlayed ? `played-${lastPlayed?.seq ?? 0}` : 'idle'}
                pattern={pattern}
                active={wasPlayed}
                className="mt-2 max-w-[22rem]"
              />
              {warnings.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  {warnings.map((other) => (
                    <p
                      key={other}
                      data-testid="cue-warning"
                      className="border border-[var(--signal)] bg-[var(--signal-fill)] px-2 py-1 text-xs font-medium leading-snug text-[var(--signal-text)]"
                    >
                      Hard to tell apart from {CUE_LABELS[other]}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                data-testid="cue-play"
                onClick={() => playCue(cue)}
                aria-label={`Play ${pattern.name} for ${CUE_LABELS[cue]}`}
                className="min-h-[44px] min-w-[44px] border border-[var(--rule-strong)] bg-[var(--ink)] px-3 py-2 text-xs font-bold text-[var(--ink-inverse)] cursor-pointer hover:opacity-90"
              >
                Play
              </button>
              <button
                type="button"
                data-testid="cue-change"
                onClick={(event) => onOpenPicker(cue, event.currentTarget)}
                aria-label={`Change pattern for ${CUE_LABELS[cue]}`}
                className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-hover)]"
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
                className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
              >
                {pattern.builtin ? 'Copy & edit' : 'Edit'}
              </button>
              <button
                type="button"
                data-testid="cue-reset"
                onClick={() => resetCue(cue)}
                aria-label={`Reset ${CUE_LABELS[cue]} to ${basePresetName}`}
                className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink-muted)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]"
              >
                Reset
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
