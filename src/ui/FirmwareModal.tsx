import { useEffect, useMemo, useRef, useState } from 'react';
import { toFirmware, type FirmwareMode, type FirmwareMotor } from '../core/firmware';
import type { Vocabulary } from '../core/types';

export interface FirmwareModalProps {
  vocabulary: Vocabulary;
  onClose: () => void;
}

const MODES: readonly { id: FirmwareMode; label: string; hint: string }[] = [
  { id: 'realtime', label: 'Realtime', hint: 'exact timing and intensity' },
  { id: 'effects', label: 'Effects', hint: 'conservative ROM library' },
];

const MOTORS: readonly { id: FirmwareMotor; label: string }[] = [
  { id: 'LRA', label: 'LRA' },
  { id: 'ERM', label: 'ERM' },
];

/**
 * Lazy-loaded firmware export. Pure generation lives in core/firmware.ts; this
 * dialog only chooses options, shows plain <pre> code and handles clipboard
 * success or a selectable fallback.
 */
export default function FirmwareModal({ vocabulary, onClose }: FirmwareModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<FirmwareMode>('realtime');
  const [motor, setMotor] = useState<FirmwareMotor>('LRA');
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState('');

  const generated = useMemo(() => {
    try {
      return { code: toFirmware(vocabulary, { mode, motor }), error: '' };
    } catch (err) {
      return {
        code: '',
        error: String((err as Error)?.message ?? err),
      };
    }
  }, [vocabulary, mode, motor]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-testid="firmware-close"]')?.focus();
  }, []);

  useEffect(() => {
    if (!fallback) return;
    fallbackRef.current?.focus();
    fallbackRef.current?.select();
  }, [fallback]);

  const chooseMode = (next: FirmwareMode) => {
    setMode(next);
    setStatus('');
    setFallback('');
  };

  const chooseMotor = (next: FirmwareMotor) => {
    setMotor(next);
    setStatus('');
    setFallback('');
  };

  const copy = async () => {
    if (!generated.code) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(generated.code);
      setStatus('Firmware copied.');
      setFallback('');
    } catch {
      setFallback(generated.code);
      setStatus('Clipboard unavailable. Select the code below.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="firmware-modal"
      aria-labelledby="firmware-title"
      className="pattern-dialog border border-[var(--rule-strong)] bg-[var(--surface)] p-0 text-[var(--ink)]"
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
              id="firmware-title"
              className="font-display text-[1.375rem] font-bold uppercase leading-none"
            >
              Copy as firmware
            </h2>
          </div>
          <button
            type="button"
            data-testid="firmware-close"
            onClick={onClose}
            aria-label="Close firmware export"
            className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-sm font-medium cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
          >
            Close
          </button>
        </header>

        <div className="overflow-y-auto px-4 py-4">
          <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
            Arduino C++ for a XIAO nRF52840 with a DRV2605L, generated from this vocabulary.
            Review before flashing; the generator cannot test hardware.
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <fieldset className="border border-[var(--rule)] p-3">
              <legend className="px-1 text-xs font-bold">Mode</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {MODES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`firmware-mode-${option.id}`}
                    aria-pressed={mode === option.id}
                    onClick={() => chooseMode(option.id)}
                    className={`min-h-[44px] border px-3 py-2 text-left text-xs cursor-pointer ${
                      mode === option.id
                        ? 'border-[var(--signal)] bg-[var(--signal-fill)] text-[var(--signal-text)]'
                        : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]'
                    }`}
                  >
                    <span className="block font-bold">{option.label}</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--ink-muted)]">
                      {option.hint}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="border border-[var(--rule)] p-3">
              <legend className="px-1 text-xs font-bold">Motor</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {MOTORS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`firmware-motor-${option.id}`}
                    aria-pressed={motor === option.id}
                    onClick={() => chooseMotor(option.id)}
                    className={`min-h-[44px] min-w-[44px] border px-3 py-2 text-xs font-medium cursor-pointer ${
                      motor === option.id
                        ? 'border-[var(--signal)] bg-[var(--signal-fill)] text-[var(--signal-text)]'
                        : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {generated.error ? (
            <p
              role="alert"
              data-testid="firmware-error"
              className="mt-3 border border-[var(--signal)] bg-[var(--signal-fill)] px-2 py-1 text-xs font-medium text-[var(--signal-text)]"
            >
              {generated.error}
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="firmware-copy"
                  onClick={() => void copy()}
                  className="min-h-[44px] border border-[var(--rule-strong)] bg-[var(--ink)] px-4 py-2 text-xs font-bold text-[var(--ink-inverse)] cursor-pointer hover:opacity-90"
                >
                  Copy code
                </button>
                <p
                  data-testid="firmware-status"
                  role="status"
                  aria-live="polite"
                  className="min-h-[1.25rem] text-xs text-[var(--ink-muted)]"
                >
                  {status}
                </p>
              </div>

              {fallback && (
                <textarea
                  ref={fallbackRef}
                  data-testid="firmware-fallback"
                  readOnly
                  value={fallback}
                  aria-label="Selectable firmware code"
                  onFocus={(event) => event.currentTarget.select()}
                  className="mt-3 min-h-[44px] w-full border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-2 font-mono-readout text-xs text-[var(--ink)]"
                />
              )}

              <pre
                data-testid="firmware-code"
                tabIndex={0}
                aria-label="Generated Arduino firmware"
                className="mt-3 max-h-[45dvh] overflow-auto border border-[var(--rule)] bg-[var(--surface-raised)] p-3 font-mono-readout text-[11px] leading-relaxed text-[var(--ink)]"
              >
                {generated.code}
              </pre>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
