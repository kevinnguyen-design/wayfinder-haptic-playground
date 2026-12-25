import { COPY } from '../config';
import { formatCueCaption, formatPatternReadout } from '../core/cues';
import { usePlaygroundStore } from '../state/store';
import { BodyDiagram } from './BodyDiagram';
import { PulseTape } from './PulseTape';
import { RouteBuilder } from './RouteBuilder';
import { Stage } from './Stage';

export function Hero() {
  const activeCue = usePlaygroundStore((s) => s.activeCue);
  const activePattern = usePlaygroundStore((s) => s.activePattern);
  const replaySeq = usePlaygroundStore((s) =>
    s.lastPlayed?.cue === s.activeCue ? s.lastPlayed.seq : 0,
  );
  const cueCount = usePlaygroundStore((s) => s.cueCount);
  const channels = usePlaygroundStore((s) => s.channels);
  const muted = usePlaygroundStore((s) => s.muted);
  const running = usePlaygroundStore((s) => s.running);
  const routePoints = usePlaygroundStore((s) => s.routePoints);
  const routeMode = usePlaygroundStore((s) => s.routeMode);
  const addWaypoint = usePlaygroundStore((s) => s.addWaypoint);
  const toggleSound = usePlaygroundStore((s) => s.toggleSound);
  const toggleRunning = usePlaygroundStore((s) => s.toggleRunning);

  const hasActivePulse =
    channels['insole-l'].active || channels['insole-r'].active || channels.armband.active;
  const pulseSeq = Object.values(channels).reduce((total, channel) => total + channel.seq, 0);

  return (
    <section
      aria-labelledby="hero-title"
      className="mx-auto max-w-[var(--container-max)] px-4 pb-6 pt-8 sm:px-6 sm:pb-8 sm:pt-10"
    >
      <header className="text-center">
        <h1
          id="hero-title"
          className="font-display text-display font-extrabold tracking-tight text-[var(--ink)]"
        >
          {COPY.promise}
        </h1>
        <p className="mx-auto mt-2 max-w-[44ch] text-base leading-relaxed text-[var(--ink-muted)]">
          Screen-free navigation across two insoles and an armband.
        </p>
      </header>

      <div className="mt-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-stretch gap-3">
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={!muted}
            className={`clay-button flex min-h-[48px] flex-1 basis-56 items-center justify-between gap-3 px-5 py-3 text-sm font-bold cursor-pointer ${
              muted
                ? 'border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)]'
                : 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                {muted ? (
                  <>
                    <line x1="22" y1="9" x2="16" y2="15" />
                    <line x1="16" y1="9" x2="22" y2="15" />
                  </>
                ) : (
                  <>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </>
                )}
              </svg>
              <span>{muted ? 'Hear it' : 'Sound on'}</span>
            </span>
            <span className="rounded-full border border-current px-2 py-0.5 text-[11px] font-mono-readout">
              {muted ? 'MUTED' : 'ON'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleRunning}
            className="clay-button min-h-[48px] min-w-[104px] bg-[var(--surface)] px-5 py-3 text-sm font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-raised)]"
          >
            {running ? 'Pause' : 'Resume'}
          </button>
        </div>

        <Stage
          pulseSeq={pulseSeq}
          hasActivePulse={hasActivePulse}
          routePoints={routePoints}
          waypointCount={routeMode === 'custom' ? routePoints.length : 0}
          routeMode={routeMode}
          onPlaceWaypoint={addWaypoint}
        />

        <div
          aria-live="polite"
          aria-atomic="true"
          className="clay-card p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border-2 border-[var(--rule)] bg-[var(--surface-raised)] px-2.5 py-0.5 font-mono-readout text-xs font-bold uppercase text-[var(--ink)]">
              {activeCue}
            </span>
            <span className="font-mono-readout text-xs text-[var(--ink-muted)]">
              {formatPatternReadout(activePattern)}
            </span>
          </div>
          <p
            data-testid="caption"
            data-cue={activeCue}
            className="mt-2.5 text-base font-semibold leading-snug text-[var(--ink)]"
          >
            {formatCueCaption(activeCue, activePattern)}
          </p>
          <PulseTape
            key={`${activeCue}-${cueCount}-${replaySeq}`}
            pattern={activePattern}
            active
            className="mt-3"
          />
        </div>

        <BodyDiagram channels={channels} />

        <RouteBuilder />
      </div>
    </section>
  );
}
