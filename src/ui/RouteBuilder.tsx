import { memo } from 'react';
import { ROUTE } from '../core/routeBuilder';
import { usePlaygroundStore } from '../state/store';

const SPEEDS = [0.5, 1, 2] as const;

export const RouteBuilder = memo(function RouteBuilder() {
  const routeMode = usePlaygroundStore((state) => state.routeMode);
  const routePoints = usePlaygroundStore((state) => state.routePoints);
  const speed = usePlaygroundStore((state) => state.speed);
  const running = usePlaygroundStore((state) => state.running);
  const routeNotice = usePlaygroundStore((state) => state.routeNotice);
  const clearRoute = usePlaygroundStore((state) => state.clearRoute);
  const randomRoute = usePlaygroundStore((state) => state.randomRoute);
  const resetRoute = usePlaygroundStore((state) => state.resetRoute);
  const wanderOffRoute = usePlaygroundStore((state) => state.wanderOffRoute);
  const setSpeed = usePlaygroundStore((state) => state.setSpeed);
  const toggleRunning = usePlaygroundStore((state) => state.toggleRunning);

  const placed = routeMode === 'custom' ? routePoints.length : 0;
  const remaining = Math.max(0, ROUTE.maxPoints - placed);
  const canWalk = routeMode === 'custom' ? routePoints.length >= ROUTE.minPoints : true;
  const full = placed >= ROUTE.maxPoints;

  const hint =
    routeMode === 'demo'
      ? 'Demo loop — click the stage to draw your own route.'
      : placed < ROUTE.minPoints
        ? `Place at least ${ROUTE.minPoints} waypoints to walk.`
        : full
          ? `Maximum ${ROUTE.maxPoints} waypoints reached.`
          : 'Click stage to add waypoints.';

  return (
    <section
      aria-labelledby="route-title"
      data-testid="route-builder"
      data-waypoints={placed}
      data-speed={speed}
      data-running={running ? 'true' : 'false'}
      className="clay-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="route-title" className="text-base font-bold text-[var(--ink)]">
          Route
        </h2>
        <p
          data-testid="route-count"
          className="rounded-full border-2 border-[var(--rule)] bg-[var(--surface-raised)] px-2.5 py-0.5 font-mono-readout text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]"
        >
          {placed} / {ROUTE.maxPoints} · {remaining} left
        </p>
      </div>
      <p data-testid="route-hint" className="mt-1.5 text-[13px] leading-snug text-[var(--ink-muted)]">
        {hint}
      </p>
      {routeNotice && (
        <p
          data-testid="route-notice"
          role="status"
          className="mt-2 rounded-[var(--radius-control)] border-2 border-[var(--signal)] bg-[var(--signal-fill)] px-3 py-1.5 text-xs font-semibold text-[var(--signal-text)]"
        >
          {routeNotice}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="route-clear"
          onClick={clearRoute}
          className="clay-button min-h-[44px] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-raised)]"
        >
          Clear
        </button>
        <button
          type="button"
          data-testid="route-random"
          onClick={() => randomRoute()}
          className="clay-button min-h-[44px] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-raised)]"
        >
          Random
        </button>
        <button
          type="button"
          data-testid="route-wander"
          onClick={wanderOffRoute}
          disabled={!canWalk}
          className="clay-button min-h-[44px] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer enabled:hover:bg-[var(--surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Wander
        </button>
        <button
          type="button"
          data-testid="route-play-pause"
          onClick={toggleRunning}
          className="clay-button min-h-[44px] border-[var(--accent)] bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-ink)] cursor-pointer"
        >
          {running ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          data-testid="route-reset"
          onClick={resetRoute}
          className="clay-button min-h-[44px] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-raised)]"
        >
          Reset demo
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="font-mono-readout text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          Speed
        </span>
        {SPEEDS.map((value) => {
          const active = speed === value;
          return (
            <button
              key={value}
              type="button"
              data-testid={`route-speed-${value}`}
              data-speed={value}
              aria-pressed={active}
              onClick={() => setSpeed(value)}
              className={`clay-button min-h-[44px] min-w-[44px] px-3 py-2 text-xs cursor-pointer ${
                active
                  ? 'border-[var(--signal)] bg-[var(--signal-fill)] font-bold text-[var(--signal-text)]'
                  : 'bg-[var(--surface)] font-semibold text-[var(--ink)] hover:bg-[var(--surface-raised)]'
              }`}
            >
              {value}×
            </button>
          );
        })}
      </div>
    </section>
  );
});
