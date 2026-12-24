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
      className="mx-auto max-w-[var(--container-max)] px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-8"
    >
      <header className="border-b-2 border-[var(--rule-strong)] pb-5 sm:pb-6">
        <h1
          id="hero-title"
          className="font-display text-display font-bold uppercase tracking-tight text-[var(--ink)]"
        >
          {COPY.promise}
        </h1>
        <p className="mt-2.5 max-w-[62ch] text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg">
          {COPY.subtitle}
        </p>
      </header>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 lg:grid-cols-12 lg:gap-5">
        <div className="lg:col-span-7">
          <Stage
            pulseSeq={pulseSeq}
            hasActivePulse={hasActivePulse}
            routePoints={routePoints}
            waypointCount={routeMode === 'custom' ? routePoints.length : 0}
            routeMode={routeMode}
            onPlaceWaypoint={addWaypoint}
          />
          <div className="mt-4">
            <RouteBuilder />
          </div>
        </div>
        <div className="flex flex-col gap-4 lg:col-span-5">
          <BodyDiagram channels={channels} />

          <div
            aria-live="polite"
            aria-atomic="true"
            className="border border-[var(--rule)] bg-[var(--surface)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono-readout text-xs font-bold uppercase">
                {activeCue}
              </span>
              <span className="font-mono-readout text-xs text-[var(--ink-muted)]">
                {formatPatternReadout(activePattern)}
              </span>
            </div>
            <p
              data-testid="caption"
              data-cue={activeCue}
              className="mt-2.5 text-base font-medium leading-snug text-[var(--ink)]"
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

          <div className="flex flex-wrap items-stretch gap-3">
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={!muted}
              className={`flex min-h-[48px] flex-1 basis-56 items-center justify-between gap-3 border px-4 py-3 text-sm font-bold cursor-pointer hover:opacity-90 ${
                muted
                  ? 'border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)]'
                  : 'border-[var(--rule-strong)] bg-[var(--ink)] text-[var(--ink-inverse)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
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
              <span className="border border-current px-1.5 py-0.5 text-[11px] font-mono-readout">
                {muted ? 'MUTED' : 'ON'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleRunning}
              className="min-h-[48px] min-w-[96px] border border-[var(--rule)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
            >
              {running ? 'Pause' : 'Resume'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
