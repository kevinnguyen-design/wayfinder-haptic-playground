import { useEffect, useRef } from 'react';
import { CUE_LABELS, formatPatternReadout } from '../core/cues';
import type { CueId, Pattern } from '../core/types';
import { PulseTape } from './PulseTape';

export interface PatternPickerProps {
  cue: CueId;
  currentPatternId: string;
  patterns: readonly Pattern[];
  preview: { patternId: string; seq: number } | null;
  onPreview: (pattern: Pattern) => void;
  onAssign: (patternId: string) => void;
  onClose: () => void;
}

/**
 * Native modal <dialog>. Lazy-loaded by VocabularySection so the picker and its
 * pattern grid stay out of the initial bundle.
 */
export default function PatternPicker({
  cue,
  currentPatternId,
  patterns,
  preview,
  onPreview,
  onAssign,
  onClose,
}: PatternPickerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const current = dialog.querySelector<HTMLButtonElement>(
      `[data-testid="pattern-chip"][data-pattern-id="${currentPatternId}"]`,
    );
    (
      current ?? dialog.querySelector<HTMLButtonElement>('[data-testid="pattern-picker-close"]')
    )?.focus();
  }, [currentPatternId]);

  return (
    <dialog
      ref={dialogRef}
      data-testid="pattern-picker"
      aria-labelledby="pattern-picker-title"
      className="pattern-dialog border-[3px] border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)] p-0"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b-2 border-[var(--rule)] px-5 py-4">
          <div>
            <h2
              id="pattern-picker-title"
              className="font-display text-[1.375rem] font-extrabold leading-none"
            >
              Pattern for {CUE_LABELS[cue]}
            </h2>
          </div>
          <button
            type="button"
            data-testid="pattern-picker-close"
            onClick={onClose}
            aria-label="Close pattern picker"
            className="clay-button min-h-[44px] min-w-[44px] bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold cursor-pointer hover:bg-[var(--surface-raised)]"
          >
            Close
          </button>
        </header>

        <div className="overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-3">
            {patterns.map((pattern) => {
              const current = pattern.id === currentPatternId;
              const previewing = preview?.patternId === pattern.id;
              return (
                <article
                  key={pattern.id}
                  className="clay-inset flex flex-col p-3"
                >
                  <button
                    type="button"
                    data-testid="pattern-chip"
                    data-pattern-id={pattern.id}
                    data-previewing={previewing ? 'true' : undefined}
                    aria-current={current ? 'true' : undefined}
                    onClick={() => onPreview(pattern)}
                    className={`min-h-[44px] w-full rounded-[12px] border-2 px-3 py-2.5 text-left cursor-pointer ${
                      current
                        ? 'border-[var(--signal)] bg-[var(--signal-fill)]'
                        : previewing
                          ? 'border-[var(--accent)] bg-[var(--surface)]'
                          : 'border-transparent bg-[var(--surface)] hover:border-[var(--rule)]'
                    }`}
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="break-words text-[15px] font-bold leading-snug">
                        {pattern.name}
                      </span>
                      <span className="font-mono-readout text-[11px] text-[var(--ink-muted)]">
                        {formatPatternReadout(pattern)}
                      </span>
                    </span>
                    {pattern.description && (
                      <span className="mt-1 block break-words text-xs leading-snug text-[var(--ink-muted)]">
                        {pattern.description}
                      </span>
                    )}
                    <PulseTape
                      key={previewing ? `preview-${preview?.seq ?? 0}` : 'idle'}
                      pattern={pattern}
                      active={previewing}
                      className="mt-2"
                    />
                  </button>
                  <button
                    type="button"
                    data-testid="pattern-assign"
                    data-pattern-id={pattern.id}
                    onClick={() => onAssign(pattern.id)}
                    className="clay-button mt-2.5 min-h-[44px] w-full border-[var(--accent)] bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-ink)] cursor-pointer"
                  >
                    Assign
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </dialog>
  );
}
