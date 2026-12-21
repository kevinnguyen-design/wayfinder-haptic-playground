import type { CSSProperties } from 'react';
import { CHANNELS } from '../core/channels';
import type { ChannelId, Pattern } from '../core/types';

/** Same 1500 ms axis as the pattern editor, so patterns compare at a glance. */
const AXIS_MS = 1500;

const TAPE_LABELS: Readonly<Record<ChannelId, string>> = {
  'insole-l': 'L',
  'insole-r': 'R',
  armband: 'A',
};

export interface PulseTapeProps {
  pattern: Pattern;
  /** True while this tape's pattern is being played; changing the parent key restarts it. */
  active?: boolean;
  className?: string;
}

/**
 * A small three-lane "pulse tape" for the current pattern. Events sit on the
 * same 1500 ms axis as the editor, with taller blocks for stronger pulses.
 * The sweep and block flashes are CSS-only so playback adds no timers.
 *
 * Purely a visual echo of the caption/readout, so it is hidden from assistive tech.
 */
export function PulseTape({ pattern, active = false, className = '' }: PulseTapeProps) {
  const totalMs = pattern.events.reduce(
    (max, event) => Math.max(max, event.startMs + event.durationMs),
    0,
  );
  const isActive = active && pattern.events.length > 0;
  const sweepMs = Math.max(1, totalMs);

  return (
    <div
      className={`pulse-tape ${className}`}
      data-testid="pulse-tape"
      data-active={isActive ? 'true' : 'false'}
      aria-hidden="true"
    >
      <div className="pulse-tape-labels">
        {CHANNELS.map((channel) => (
          <span key={channel.id}>{TAPE_LABELS[channel.id]}</span>
        ))}
      </div>
      <div className="pulse-tape-track">
        {CHANNELS.map((channel) => (
          <div key={channel.id} className="pulse-tape-lane">
            {pattern.events.map((event, index) => {
              if (event.channel !== channel.id) return null;
              const intensity = Math.max(0, Math.min(1, event.intensity));
              const height = 3 + intensity * 3;
              const leftPct = Math.min(100, Math.max(0, (event.startMs / AXIS_MS) * 100));
              const widthPct = Math.min(
                100 - leftPct,
                Math.max(0, (event.durationMs / AXIS_MS) * 100),
              );
              const style: CSSProperties = {
                left: `${leftPct}%`,
                width: `max(2px, ${widthPct}%)`,
                height: `${height.toFixed(2)}px`,
                marginTop: `${(-height / 2).toFixed(2)}px`,
                animationDelay: `${event.startMs}ms`,
                animationDuration: `${Math.max(20, event.durationMs)}ms`,
              };
              return (
                <span key={`${channel.id}-${index}`} className="pulse-tape-event" style={style} />
              );
            })}
          </div>
        ))}
        <span className="pulse-tape-head" style={{ animationDuration: `${sweepMs}ms` }} />
      </div>
    </div>
  );
}
