import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createBrowserCompressor } from '../adapters/compression';
import { encodeVocabulary, toHash, vocabularyToJson } from '../core/codec';
import { CUE_LABELS } from '../core/cues';
import { duplicatePattern, emptyPattern } from '../core/editor';
import { PRESETS } from '../core/data/vocabularies';
import type { CueId, Pattern } from '../core/types';
import { usePlaygroundStore } from '../state/store';
import { buildAmbiguityMap, customLabel, getPreset } from '../state/vocabulary';
import { VocabularyList } from './VocabularyList';

const PatternPicker = lazy(() => import('./PatternPicker'));
const PatternEditor = lazy(() => import('./PatternEditor'));
const FirmwareModal = lazy(() => import('./FirmwareModal'));

/** Fixed status chip: lazy chunks must not shift the document while loading. */
function LazyFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      data-testid="lazy-loading"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto w-fit border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] shadow-lg"
    >
      Loading {label}…
    </div>
  );
}

interface EditorState {
  pattern: Pattern;
  mode: 'new' | 'duplicate' | 'edit';
  cue?: CueId;
  opener: HTMLButtonElement | null;
}

export function VocabularySection() {
  const vocabulary = usePlaygroundStore((state) => state.vocabulary);
  const basePresetId = usePlaygroundStore((state) => state.basePresetId);
  const custom = usePlaygroundStore((state) => state.custom);
  const lastPlayed = usePlaygroundStore((state) => state.lastPlayed);
  const selectPreset = usePlaygroundStore((state) => state.selectPreset);
  const resetVocabulary = usePlaygroundStore((state) => state.resetVocabulary);
  const assignPattern = usePlaygroundStore((state) => state.assignPattern);
  const playPattern = usePlaygroundStore((state) => state.playPattern);
  const importVocabulary = usePlaygroundStore((state) => state.importVocabulary);
  const savePattern = usePlaygroundStore((state) => state.savePattern);
  const deletePattern = usePlaygroundStore((state) => state.deletePattern);

  const [pickerCue, setPickerCue] = useState<CueId | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const firmwareOpenerRef = useRef<HTMLButtonElement | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // Playwright-only hook: open the editor with a raw draft so the acceptance
  // suite can exercise validation states the clamped UI cannot create, such as
  // a pattern that runs past the 1500 ms axis. Normal browsers never see it.
  useEffect(() => {
    if (!navigator.webdriver) return;
    const testWindow = window as typeof window & {
      __wayfinderTest?: { openPattern: (pattern: Pattern) => void };
    };
    testWindow.__wayfinderTest = {
      openPattern: (pattern) => {
        setEditor({ pattern, mode: 'edit', opener: null });
        setStatus('');
        setShareUrl('');
      },
    };
    return () => {
      delete testWindow.__wayfinderTest;
    };
  }, []);

  const basePreset = getPreset(basePresetId);
  const ambiguities = useMemo(() => buildAmbiguityMap(vocabulary), [vocabulary]);
  const pickerPatterns = useMemo(
    () =>
      Object.values(vocabulary.patterns).sort(
        (a, b) => Number(b.builtin) - Number(a.builtin) || a.name.localeCompare(b.name),
      ),
    [vocabulary],
  );

  const openPicker = (cue: CueId, opener: HTMLButtonElement) => {
    openerRef.current = opener;
    setPickerCue(cue);
    setStatus('');
    setShareUrl('');
  };

  const closePicker = () => {
    setPickerCue(null);
    window.requestAnimationFrame(() => openerRef.current?.focus());
  };

  const previewPattern = (pattern: Pattern) => {
    playPattern(pattern, pickerCue ?? undefined);
  };

  const assignToPickerCue = (patternId: string) => {
    if (!pickerCue) return;
    assignPattern(pickerCue, patternId);
    setStatus('Pattern assigned.');
    closePicker();
  };

  const openEditorForCue = (cue: CueId, opener: HTMLButtonElement) => {
    const pattern = vocabulary.patterns[vocabulary.assignments[cue]];
    if (!pattern) return;
    setEditor(
      pattern.builtin
        ? {
            pattern: duplicatePattern(pattern, Object.keys(vocabulary.patterns)),
            mode: 'duplicate',
            cue,
            opener,
          }
        : { pattern, mode: 'edit', cue, opener },
    );
    setStatus('');
    setShareUrl('');
  };

  const openNewPattern = (opener: HTMLButtonElement) => {
    setEditor({ pattern: emptyPattern(), mode: 'new', opener });
    setStatus('');
    setShareUrl('');
  };

  const closeEditor = () => {
    const opener = editor?.opener ?? null;
    setEditor(null);
    window.requestAnimationFrame(() => opener?.focus());
  };

  const openFirmware = (opener: HTMLButtonElement) => {
    firmwareOpenerRef.current = opener;
    setFirmwareOpen(true);
    setStatus('');
    setShareUrl('');
  };

  const closeFirmware = () => {
    setFirmwareOpen(false);
    window.requestAnimationFrame(() => firmwareOpenerRef.current?.focus());
  };

  const handleSavePattern = (pattern: Pattern) => {
    const cue = editor?.cue;
    savePattern(pattern, cue);
    setStatus(
      `${editor?.mode === 'edit' ? 'Saved' : 'Created'} ${pattern.name}${
        cue ? ` and assigned it to ${CUE_LABELS[cue]}` : ''
      }.`,
    );
    closeEditor();
  };

  const handleDeletePattern = () => {
    if (!editor) return;
    const reassigned = deletePattern(editor.pattern.id);
    setStatus(
      `Deleted ${editor.pattern.name}. ${
        reassigned.length > 0
          ? `${reassigned.length} cue${reassigned.length === 1 ? '' : 's'} returned to ${basePreset.name}.`
          : 'No cue was using it.'
      }`,
    );
    closeEditor();
  };

  const usedBy = editor
    ? Object.entries(vocabulary.assignments)
        .filter(([, patternId]) => patternId === editor.pattern.id)
        .map(([cue]) => CUE_LABELS[cue as CueId])
    : [];

  const handleShare = async () => {
    setShareUrl('');
    try {
      const { payload, tooLarge } = await encodeVocabulary(vocabulary, createBrowserCompressor());
      if (tooLarge) {
        setStatus('This vocabulary is too large to share as a link. Remove some custom patterns first.');
        return;
      }
      const hash = toHash(payload);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      // Only an explicit share writes the hash; editing never does.
      window.location.hash = hash;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
        await navigator.clipboard.writeText(url);
        setStatus('Share link copied.');
      } catch {
        setShareUrl(url);
        setStatus('Clipboard unavailable. Select the link below.');
      }
    } catch {
      setStatus('Could not build a share link. The vocabulary was not changed.');
    }
  };

  const handleExport = () => {
    try {
      const blob = new Blob([vocabularyToJson(vocabulary)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'wayfinder-vocabulary.json';
      link.click();
      URL.revokeObjectURL(url);
      setStatus('Vocabulary JSON downloaded.');
    } catch {
      setStatus('Could not export the vocabulary.');
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = importVocabulary(text);
      setStatus(result.ok ? 'Vocabulary imported.' : (result.error ?? 'Could not import that file.'));
      if (result.ok) closePicker();
    } catch {
      setStatus('Could not read that file.');
    }
  };

  return (
    <section
      aria-labelledby="vocabulary-title"
      data-testid="vocabulary-section"
      data-vocabulary-id={vocabulary.id}
      className="mx-auto max-w-5xl px-4 pb-10 pt-2 sm:px-6"
    >
      <div className="border-t border-[var(--rule)] pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono-readout text-xs tracking-wider text-[var(--ink-muted)]">
              YOUR VOCABULARY // MIX AND MATCH
            </p>
            <h2 id="vocabulary-title" className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
              Cues and patterns
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="vocabulary-reset"
              onClick={() => {
                resetVocabulary();
                setStatus(`Reset to ${basePreset.name}.`);
              }}
              className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              Reset all
            </button>
            <button
              type="button"
              data-testid="share"
              onClick={() => void handleShare()}
              className="min-h-[44px] border border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-xs font-bold text-[var(--bg)] cursor-pointer"
            >
              Share my vocabulary
            </button>
            <button
              type="button"
              data-testid="export"
              onClick={handleExport}
              className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              Export JSON
            </button>
            <button
              type="button"
              data-testid="import-button"
              onClick={() => importRef.current?.click()}
              className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              Import JSON
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              data-testid="import-input"
              aria-label="Import vocabulary JSON"
              onChange={(event) => void handleImport(event)}
              className="hidden"
            />
            <button
              type="button"
              data-testid="new-pattern"
              onClick={(event) => openNewPattern(event.currentTarget)}
              className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              New pattern
            </button>
            <button
              type="button"
              data-testid="firmware-open"
              onClick={(event) => openFirmware(event.currentTarget)}
              className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              Firmware export
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono-readout text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Preset
          </span>
          {PRESETS.map((preset) => {
            const active = !custom && basePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid="preset-button"
                data-preset-id={preset.id}
                aria-pressed={active}
                onClick={() => {
                  selectPreset(preset.id);
                  setStatus(`${preset.name} applied.`);
                  setShareUrl('');
                }}
                className={`min-h-[44px] border px-3 py-2 text-xs font-medium cursor-pointer ${
                  active
                    ? 'border-[var(--signal)] bg-[var(--signal-fill)] text-[var(--signal-text)]'
                    : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
          {custom && (
            <span
              data-testid="vocabulary-custom-label"
              className="min-h-[44px] border border-[var(--signal)] bg-[var(--signal-fill)] px-3 py-2 text-xs font-medium text-[var(--signal-text)]"
            >
              {customLabel(basePreset)}
            </span>
          )}
        </div>

        {(status || shareUrl) && (
          <div className="mt-3 space-y-2" role="status" aria-live="polite">
            {status && (
              <p data-testid="vocabulary-status" className="text-xs text-[var(--ink-muted)]">
                {status}
              </p>
            )}
            {shareUrl && (
              <input
                data-testid="share-url"
                readOnly
                value={shareUrl}
                aria-label="Share link"
                onFocus={(event) => event.currentTarget.select()}
                className="min-h-[44px] w-full border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-2 font-mono-readout text-xs text-[var(--ink)]"
              />
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        <VocabularyList
          vocabulary={vocabulary}
          basePresetName={basePreset.name}
          ambiguities={ambiguities}
          lastPlayed={lastPlayed}
          onOpenPicker={openPicker}
          onEditPattern={openEditorForCue}
        />
      </div>

      {pickerCue && (
        <Suspense fallback={<LazyFallback label="pattern picker" />}>
          <PatternPicker
            cue={pickerCue}
            currentPatternId={vocabulary.assignments[pickerCue]}
            patterns={pickerPatterns}
            onPreview={previewPattern}
            onAssign={assignToPickerCue}
            onClose={closePicker}
          />
        </Suspense>
      )}

      {editor && (
        <Suspense fallback={<LazyFallback label="pattern editor" />}>
          <PatternEditor
            initial={editor.pattern}
            mode={editor.mode}
            existingIds={Object.keys(vocabulary.patterns)}
            usedBy={usedBy}
            basePresetName={basePreset.name}
            onSave={handleSavePattern}
            onDelete={
              editor.mode === 'edit' && !editor.pattern.builtin
                ? handleDeletePattern
                : undefined
            }
            onClose={closeEditor}
            onPlay={(pattern) => playPattern(pattern, editor.cue)}
          />
        </Suspense>
      )}

      {firmwareOpen && (
        <Suspense fallback={<LazyFallback label="firmware export" />}>
          <FirmwareModal vocabulary={vocabulary} onClose={closeFirmware} />
        </Suspense>
      )}
    </section>
  );
}
