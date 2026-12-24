import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  addEvent,
  clampEvent,
  createPatternId,
  deleteEvent,
  EDITOR,
  moveEvent,
  normalizeEvents,
  normalizeForEditing,
  patternTotalMs,
  resizeEvent,
  setEventIntensity,
  setEventShape,
} from '../core/editor';
import { CHANNELS } from '../core/channels';
import type { ChannelId, HapticEvent, Issue, Pattern, Shape } from '../core/types';
import { validatePattern } from '../core/validate';

export interface PatternEditorProps {
  initial: Pattern;
  mode: 'new' | 'duplicate' | 'edit';
  existingIds: readonly string[];
  usedBy: readonly string[];
  basePresetName: string;
  onSave: (pattern: Pattern) => void;
  onDelete?: () => void;
  onClose: () => void;
  onPlay: (pattern: Pattern) => void;
}

const SHAPES: readonly { id: Shape; label: string }[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'rampUp', label: 'Ramp up' },
  { id: 'rampDown', label: 'Ramp down' },
];

const pct = (ms: number) => `${(Math.min(EDITOR.axisMs, Math.max(0, ms)) / EDITOR.axisMs) * 100}%`;

const channelLabel = (id: ChannelId) =>
  CHANNELS.find((channel) => channel.id === id)?.label ?? id;

interface DragState {
  index: number;
  mode: 'move' | 'start' | 'end';
  startX: number;
  original: HapticEvent;
  width: number;
}

/**
 * Phase 5 lane-timeline editor. Lazy-loaded by VocabularySection, so the
 * timeline, pointer handling and validation UI stay out of the initial bundle.
 *
 * Pointer and keyboard are both first-class: drag moves/resizes, arrows move by
 * 10 ms, Shift+arrows resize by 10 ms, Delete removes, and Tab walks the events.
 */
export default function PatternEditor({
  initial,
  mode,
  existingIds,
  usedBy,
  basePresetName,
  onSave,
  onDelete,
  onClose,
  onPlay,
}: PatternEditorProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const rafRef = useRef(0);

  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [events, setEvents] = useState<HapticEvent[]>(normalizeForEditing(initial.events));
  const [selected, setSelected] = useState<number | null>(events.length > 0 ? 0 : null);
  const [announcement, setAnnouncement] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [playheadMs, setPlayheadMs] = useState<number | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.focus();
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Escape must close even when focus sits on a non-focusable lane after a tap.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const idForValidation = mode === 'edit' ? initial.id : 'draft';
  const draft: Pattern = {
    id: idForValidation,
    name,
    description,
    events,
    builtin: false,
  };
  const patternIssues = validatePattern(draft);
  const nameIssue =
    name.trim().length === 0
      ? 'Give this pattern a name.'
      : name.length > 120
        ? 'Keep the name under 120 characters.'
        : null;
  const descriptionIssue =
    description.length > 240 ? 'Keep the description under 240 characters.' : null;
  const errors: Issue[] = [
    ...(nameIssue ? [{ severity: 'error' as const, message: nameIssue }] : []),
    ...(descriptionIssue ? [{ severity: 'error' as const, message: descriptionIssue }] : []),
    ...patternIssues.filter((issue) => issue.severity === 'error'),
  ];
  const warnings = patternIssues.filter((issue) => issue.severity === 'warning');

  const updateEvents = (next: HapticEvent[], message?: string) => {
    setEvents(next);
    if (message) setAnnouncement(message);
  };

  const addAt = (event: PointerEvent<HTMLDivElement>, channel: ChannelId) => {
    if ((event.target as HTMLElement).closest('[data-event-interactive]')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const startMs = ((event.clientX - rect.left) / rect.width) * EDITOR.axisMs;
    const next = addEvent(events, channel, startMs);
    const added = next[next.length - 1] as HapticEvent;
    setSelected(next.length - 1);
    updateEvents(
      next,
      `Added ${channelLabel(channel)} event at ${added.startMs} ms, ${added.durationMs} ms long.`,
    );
  };

  const beginDrag = (
    event: PointerEvent<HTMLElement>,
    index: number,
    dragMode: DragState['mode'],
  ) => {
    if (dragRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const lane = event.currentTarget.closest<HTMLElement>('[data-lane]');
    const width = lane?.getBoundingClientRect().width ?? timelineRef.current?.clientWidth ?? 1;
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      index,
      mode: dragMode,
      startX: event.clientX,
      original: events[index] as HapticEvent,
      width,
    };
    setSelected(index);
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaMs = ((event.clientX - drag.startX) / drag.width) * EDITOR.axisMs;
    const { index, original, mode: dragMode } = drag;
    let next: HapticEvent[];
    if (dragMode === 'move') {
      next = moveEvent(events, index, original.startMs + deltaMs);
    } else if (dragMode === 'end') {
      next = resizeEvent(events, index, original.durationMs + deltaMs);
    } else {
      const end = original.startMs + original.durationMs;
      const start = Math.min(
        end - EDITOR.minDurationMs,
        Math.max(0, Math.round((original.startMs + deltaMs) / EDITOR.snapMs) * EDITOR.snapMs),
      );
      next = events.map((item, i) =>
        i === index ? clampEvent({ ...original, startMs: start, durationMs: end - start }) : item,
      );
    }
    setEvents(next);
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    const event = events[drag.index];
    if (!event) return;
    const message =
      drag.mode === 'move'
        ? `Moved ${channelLabel(event.channel)} event to ${event.startMs} ms.`
        : drag.mode === 'end'
          ? `Resized ${channelLabel(event.channel)} event to ${event.durationMs} ms long.`
          : `Resized start of ${channelLabel(event.channel)} event to ${event.startMs} ms, ${event.durationMs} ms long.`;
    setAnnouncement(message);
  };

  const announceEvent = (index: number) => {
    const event = events[index];
    if (!event) return;
    return `${event.startMs}+${event.durationMs} ms: ${channelLabel(event.channel)} event ${index + 1}, starts ${event.startMs} ms, lasts ${event.durationMs} ms, intensity ${event.intensity}.`;
  };

  const onBlockKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const item = events[index];
    if (!item) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (event.shiftKey) {
        const next = resizeEvent(events, index, item.durationMs + direction * EDITOR.snapMs);
        updateEvents(
          next,
          `Resized ${channelLabel(item.channel)} event to ${next[index]?.durationMs} ms.`,
        );
      } else {
        const next = moveEvent(events, index, item.startMs + direction * EDITOR.snapMs);
        updateEvents(
          next,
          `Moved ${channelLabel(item.channel)} event to ${next[index]?.startMs} ms.`,
        );
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      updateEvents(
        deleteEvent(events, index),
        `Deleted ${channelLabel(item.channel)} event at ${item.startMs} ms.`,
      );
      setSelected(null);
    }
  };

  const play = () => {
    if (events.length === 0) return;
    onPlay({ ...draft, events });
    const total = Math.max(1, patternTotalMs(events));
    cancelAnimationFrame(rafRef.current);
    setPlayheadMs(0);
    let started: number | null = null;
    const tick = (now: number) => {
      if (started === null) started = now;
      const elapsed = now - started;
      if (elapsed >= total) {
        setPlayheadMs(null);
        return;
      }
      setPlayheadMs(elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const save = () => {
    if (errors.length > 0) return;
    const id =
      mode === 'edit'
        ? initial.id
        : createPatternId(
            name,
            existingIds.filter((existing) => existing !== initial.id),
          );
    onSave({
      id,
      name: name.trim(),
      description: description.trim() || 'a custom pulse pattern',
      events: normalizeEvents(events),
      builtin: false,
    });
  };

  const title =
    mode === 'edit'
      ? 'Edit pattern'
      : mode === 'duplicate'
        ? 'Duplicate and edit'
        : 'New pattern';
  const selectedEvent = selected === null ? undefined : events[selected];

  return (
    <dialog
      ref={dialogRef}
      data-testid="pattern-editor"
      aria-labelledby="pattern-editor-title"
      tabIndex={-1}
      className="pattern-dialog pattern-editor border border-[var(--rule-strong)] bg-[var(--surface)] p-0 text-[var(--ink)]"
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
              id="pattern-editor-title"
              className="font-display text-[1.375rem] font-bold uppercase leading-none"
            >
              {title}
            </h2>
            {mode === 'duplicate' && (
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Built-in patterns are read-only. This saves as a copy.
              </p>
            )}
          </div>
          <button
            type="button"
            data-testid="editor-close"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-sm font-medium cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
          >
            Close
          </button>
        </header>

        <div className="overflow-y-auto px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[var(--ink)]">
              Name
              <input
                data-testid="editor-name"
                value={name}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 min-h-[44px] w-full border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-2 text-sm text-[var(--ink)]"
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink)]">
              Description (used in captions)
              <input
                data-testid="editor-description"
                value={description}
                maxLength={240}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="a short, plain-language description"
                className="mt-1 min-h-[44px] w-full border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-2 text-sm text-[var(--ink)]"
              />
            </label>
          </div>

          <div className="mt-4">
            <div className="mx-12 flex justify-between font-mono-readout text-[10px] text-[var(--ink-muted)]">
              <span>0 ms</span>
              <span>500</span>
              <span>1000</span>
              <span>1500</span>
            </div>
            <div
              ref={timelineRef}
              className="relative mx-12 mt-1"
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
            >
              {CHANNELS.map((channel) => (
                <div
                  key={channel.id}
                  data-testid={`lane-${channel.id}`}
                  data-lane
                  data-channel={channel.id}
                  onPointerDown={(event) => addAt(event, channel.id)}
                  className="relative mb-2 h-16 touch-none border border-[var(--rule)] bg-[var(--surface-raised)]"
                >
                  <span className="pointer-events-none absolute left-1 top-0.5 font-mono-readout text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                    {channel.label}
                  </span>
                  {events.map((event, index) => {
                    if (event.channel !== channel.id) return null;
                    const isSelected = selected === index;
                    return (
                      <div
                        key={`${channel.id}-${index}`}
                        className="absolute top-5 h-11 min-w-[44px]"
                        style={{ left: pct(event.startMs), width: pct(event.durationMs) }}
                      >
                        <button
                          type="button"
                          data-testid="event-block"
                          data-event-interactive
                          data-index={index}
                          data-channel={event.channel}
                          data-start={event.startMs}
                          data-duration={event.durationMs}
                          aria-label={announceEvent(index)}
                          aria-pressed={isSelected}
                          onPointerDown={(pointer) => beginDrag(pointer, index, 'move')}
                          onKeyDown={(key) => onBlockKeyDown(key, index)}
                          onClick={() => setSelected(index)}
                          className={`relative block h-11 min-h-[44px] min-w-[44px] touch-none border-2 text-left cursor-grab ${
                            isSelected
                              ? 'border-[var(--ink)]'
                              : 'border-[var(--ink-muted)]'
                          }`}
                          style={{
                            backgroundColor: `color-mix(in srgb, var(--signal) ${Math.round(
                              (0.75 + event.intensity * 0.25) * 100,
                            )}%, var(--surface))`,
                          }}
                        >
                          <span className="pointer-events-none absolute inset-x-1 top-1 truncate font-mono-readout text-[9px] font-bold text-[var(--signal-ink)]">
                            {event.startMs}+{event.durationMs}
                          </span>
                        </button>
                        {isSelected && (
                          <>
                            <div
                              data-testid="event-handle"
                              data-handle="start"
                              data-event-interactive
                              aria-hidden="true"
                              onPointerDown={(pointer) => beginDrag(pointer, index, 'start')}
                              className="absolute -left-11 top-0 h-11 min-h-[44px] w-11 min-w-[44px] touch-none cursor-ew-resize"
                            />
                            <div
                              data-testid="event-handle"
                              data-handle="end"
                              data-event-interactive
                              aria-hidden="true"
                              onPointerDown={(pointer) => beginDrag(pointer, index, 'end')}
                              className="absolute -right-11 top-0 h-11 min-h-[44px] w-11 min-w-[44px] touch-none cursor-ew-resize"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              {playheadMs !== null && (
                <div
                  data-testid="playhead"
                  data-playing="true"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--signal)]"
                  style={{ left: pct(playheadMs) }}
                />
              )}
            </div>
            <p className="mx-12 mt-1.5 text-xs leading-snug text-[var(--ink-muted)]">
              Tap a lane to add an 80 ms event. Drag to move, drag the side handles to resize.
            </p>
          </div>

          {selectedEvent && (
            <fieldset className="mt-3 border border-[var(--rule)] p-3">
              <legend className="px-1 text-xs font-bold">
                Event {(selected ?? 0) + 1} · {channelLabel(selectedEvent.channel)}
              </legend>
              <div className="flex flex-wrap items-end gap-4">
                <label className="block text-xs font-medium text-[var(--ink)]">
                  Intensity
                  <input
                    data-testid="event-intensity"
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={selectedEvent.intensity}
                    onChange={(event) => {
                      if (selected === null) return;
                      const value = Number(event.target.value);
                      updateEvents(
                        setEventIntensity(events, selected, value),
                        `Intensity ${value.toFixed(2)}.`,
                      );
                    }}
                    className="mt-1 block h-11 w-40 cursor-pointer"
                  />
                </label>
                <label className="block text-xs font-medium text-[var(--ink)]">
                  Shape
                  <select
                    data-testid="event-shape"
                    value={selectedEvent.shape ?? 'flat'}
                    onChange={(event) => {
                      if (selected === null) return;
                      const shape = event.target.value as Shape;
                      updateEvents(setEventShape(events, selected, shape), `Shape ${shape}.`);
                    }}
                    className="mt-1 min-h-[44px] w-full border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-2 text-sm text-[var(--ink)]"
                  >
                    {SHAPES.map((shape) => (
                      <option key={shape.id} value={shape.id}>
                        {shape.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  data-testid="event-delete"
                  onClick={() => {
                    if (selected === null) return;
                    updateEvents(
                      deleteEvent(events, selected),
                      `Deleted ${channelLabel(selectedEvent.channel)} event.`,
                    );
                    setSelected(null);
                  }}
                  className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
                >
                  Delete event
                </button>
              </div>
            </fieldset>
          )}

          <div className="mt-3" aria-live="polite" data-testid="editor-announcer">
            <span className="sr-only">{announcement}</span>
            <p className="text-[11px] text-[var(--ink-muted)]">{announcement}</p>
          </div>

          {(errors.length > 0 || warnings.length > 0) && (
            <ul data-testid="editor-issues" className="mt-2 space-y-1 text-xs">
              {errors.map((issue, index) => (
                <li
                  key={`error-${index}`}
                  data-severity="error"
                  className="border border-[var(--signal)] bg-[var(--signal-fill)] px-2 py-1 font-medium text-[var(--signal-text)]"
                >
                  {issue.message}
                </li>
              ))}
              {warnings.map((issue, index) => (
                <li
                  key={`warning-${index}`}
                  data-severity="warning"
                  className="border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-1 text-[var(--ink-muted)]"
                >
                  {issue.message}
                </li>
              ))}
            </ul>
          )}

          {confirmingDelete && onDelete && (
            <div
              data-testid="editor-delete-confirm"
              className="mt-3 border border-[var(--signal)] bg-[var(--signal-fill)] p-3 text-xs text-[var(--signal-text)]"
            >
              <p className="font-medium">
                Delete “{initial.name}”?{' '}
                {usedBy.length > 0
                  ? `${usedBy.length} cue${usedBy.length === 1 ? '' : 's'} will go back to ${basePresetName}.`
                  : 'No cue uses it right now.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="editor-delete-confirm-button"
                  onClick={onDelete}
                  className="min-h-[44px] border border-[var(--signal)] bg-[var(--signal)] px-3 py-2 text-xs font-bold text-[var(--signal-ink)] cursor-pointer"
                >
                  Delete pattern
                </button>
                <button
                  type="button"
                  data-testid="editor-delete-cancel"
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] px-4 py-3">
          <button
            type="button"
            data-testid="editor-play"
            onClick={play}
            disabled={events.length === 0}
            className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer enabled:hover:border-[var(--rule-strong)] enabled:hover:bg-[var(--surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Play
          </button>
          {onDelete && mode === 'edit' && (
            <button
              type="button"
              data-testid="editor-delete"
              onClick={() => setConfirmingDelete(true)}
              className="min-h-[44px] border border-[var(--signal)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--signal-text)] cursor-pointer hover:bg-[var(--signal-fill)]"
            >
              Delete
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            data-testid="editor-save"
            onClick={save}
            disabled={errors.length > 0}
            title={errors[0]?.message ?? 'Save pattern'}
            className="min-h-[44px] border border-[var(--rule-strong)] bg-[var(--ink)] px-4 py-2 text-xs font-bold text-[var(--ink-inverse)] cursor-pointer enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mode === 'edit' ? 'Save changes' : 'Save pattern'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
