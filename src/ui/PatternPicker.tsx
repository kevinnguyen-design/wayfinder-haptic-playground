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
      className="pattern-dialog border border-[var(--rule-strong)] bg-[var(--surface)] text-[var(--ink)] p-0"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-[var(--rule)] px-4 py-3">
          <div>
            <h2
              id="pattern-picker-title"
              className="font-display text-[1.375rem] font-bold uppercase leading-none"
            >
              Choose a pattern for {CUE_LABELS[cue]}
            </h2>
          </div>
          <button
            type="button"
            data-testid="pattern-picker-close"
            onClick={onClose}
            aria-label="Close pattern picker"
            className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-sm font-medium cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
          >
            Close
          </button>
        </header>

        <div className="overflow-y-auto px-4 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {patterns.map((pattern) => {
              const current = pattern.id === currentPatternId;
              const previewing = preview?.patternId === pattern.id;
              return (
                <article
                  key={pattern.id}
                  className="flex flex-col border border-[var(--rule)] bg-[var(--surface)] p-3"
                >
                  <button
                    type="button"
                    data-testid="pattern-chip"
                    data-pattern-id={pattern.id}
                    data-previewing={previewing ? 'true' : undefined}
                    aria-current={current ? 'true' : undefined}
                    onClick={() => onPreview(pattern)}
                    className={`min-h-[44px] w-full border px-2.5 py-2.5 text-left cursor-pointer ${
                      current
                        ? 'border-[var(--signal)] bg-[var(--signal-fill)]'
                        : previewing
                          ? 'border-[var(--ink)] bg-[var(--surface-raised)]'
                          : 'border-transparent hover:border-[var(--rule)]'
                    }`}
                  >
                    <span className="block break-words text-[15px] font-semibold leading-snug">
                      {pattern.name}
                    </span>
                    <span className="mt-0.5 block break-words text-xs leading-snug text-[var(--ink-muted)]">
                      {pattern.description}
                    </span>
                    <span className="mt-1.5 block font-mono-readout text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      {formatPatternReadout(pattern)}
                    </span>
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
                    className="mt-2.5 min-h-[44px] w-full border border-[var(--rule-strong)] bg-[var(--ink)] px-3 py-2 text-xs font-bold text-[var(--ink-inverse)] cursor-pointer hover:opacity-90"
                  >
                    Assign
                  </button>
                </article>
              );
            })}
          </div>
          <p className="mt-3.5 text-[13px] leading-snug text-[var(--ink-muted)]">
            Built-in patterns are read-only; your own patterns appear here too. Tap a chip to
            preview it, then Assign.
          </p>
        </div>
      </div>
    </dialog>
  );
}
