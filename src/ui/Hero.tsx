import { COPY } from '../config';
import { formatCueCaption, formatPatternReadout } from '../core/cues';
import { usePlaygroundStore } from '../state/store';
import { BodyDiagram } from './BodyDiagram';
import { RouteBuilder } from './RouteBuilder';
import { Stage } from './Stage';

export function Hero() {
  const activeCue = usePlaygroundStore((s) => s.activeCue);
  const activePattern = usePlaygroundStore((s) => s.activePattern);
  const cueCount = usePlaygroundStore((s) => s.cueCount);
  const channels = usePlaygroundStore((s) => s.channels);
  const muted = usePlaygroundStore((s) => s.muted);
  const running = usePlaygroundStore((s) => s.running);
  const walker = usePlaygroundStore((s) => s.walker);
  const headingDeg = usePlaygroundStore((s) => s.headingDeg);
  const routePoints = usePlaygroundStore((s) => s.routePoints);
  const routeMode = usePlaygroundStore((s) => s.routeMode);
  const addWaypoint = usePlaygroundStore((s) => s.addWaypoint);
  const toggleSound = usePlaygroundStore((s) => s.toggleSound);
  const toggleRunning = usePlaygroundStore((s) => s.toggleRunning);

  const hasActivePulse =
    channels['insole-l'].active || channels['insole-r'].active || channels.armband.active;

  return (
    <section aria-labelledby="hero-title" className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="border-b border-[var(--rule)] pb-4">
        <p className="text-xs tracking-wider text-[var(--ink-muted)] font-mono-readout">
          WAYFINDER // HAPTIC NAVIGATION THESIS
        </p>
        <h1 id="hero-title" className="mt-1.5 text-2xl font-bold tracking-tight sm:text-4xl">
          {COPY.promise}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-muted)] sm:text-base">
          {COPY.subtitle}
        </p>
      </header>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Stage
            walker={walker}
            headingDeg={headingDeg}
            cueCount={cueCount}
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
        <div className="lg:col-span-5 flex flex-col gap-4">
          <BodyDiagram channels={channels} />

          <div
            aria-live="polite"
            aria-atomic="true"
            className="border border-[var(--rule)] bg-[var(--surface)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="border border-[var(--rule)] bg-[var(--surface-raised)] px-2 py-0.5 text-xs font-bold uppercase font-mono-readout">
                {activeCue}
              </span>
              <span className="text-xs text-[var(--ink-muted)] font-mono-readout">
                {formatPatternReadout(activePattern)}
              </span>
            </div>
            <p
              data-testid="caption"
              data-cue={activeCue}
              className="mt-2 text-sm font-medium text-[var(--ink)]"
            >
              {formatCueCaption(activeCue, activePattern)}
            </p>
          </div>

          <div className="flex flex-wrap items-stretch gap-3">
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={!muted}
              className="flex min-h-[44px] flex-1 items-center justify-between gap-3 border border-[var(--ink)] px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer"
              style={{
                backgroundColor: muted ? 'var(--signal)' : 'var(--ink)',
                color: muted ? 'var(--signal-ink)' : 'var(--bg)',
              }}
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
              className="min-h-[44px] min-w-[96px] border border-[var(--rule)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] cursor-pointer"
            >
              {running ? 'Pause' : 'Resume'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
