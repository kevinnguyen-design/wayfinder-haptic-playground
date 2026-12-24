import { ROUTE } from '../core/routeBuilder';
import { usePlaygroundStore } from '../state/store';

const SPEEDS = [0.5, 1, 2] as const;

export function RouteBuilder() {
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
      ? 'Demo loop is running. Click the stage to take over with your own route.'
      : placed < ROUTE.minPoints
        ? `Place at least ${ROUTE.minPoints} waypoints to start walking.`
        : full
          ? 'Maximum 12 waypoints reached. Clear to start again.'
          : 'Click the stage to add another waypoint.';

  return (
    <section
      aria-labelledby="route-title"
      data-testid="route-builder"
      data-waypoints={placed}
      data-speed={speed}
      data-running={running ? 'true' : 'false'}
      className="border border-[var(--rule)] bg-[var(--surface)] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="route-title" className="text-base font-semibold">
          Try your own route
        </h2>
        <p
          data-testid="route-count"
          className="font-mono-readout text-[11px] uppercase tracking-wider text-[var(--ink-muted)]"
        >
          {placed} / {ROUTE.maxPoints} waypoints · {remaining} left
        </p>
      </div>
      <p data-testid="route-hint" className="mt-1.5 text-[13px] leading-snug text-[var(--ink-muted)]">
        {hint}
      </p>
      {routeNotice && (
        <p
          data-testid="route-notice"
          role="status"
          className="mt-2 border border-[var(--signal)] bg-[var(--signal-fill)] px-2 py-1 text-xs font-medium text-[var(--signal-text)]"
        >
          {routeNotice}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="route-clear"
          onClick={clearRoute}
          className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
        >
          Clear
        </button>
        <button
          type="button"
          data-testid="route-random"
          onClick={() => randomRoute()}
          className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
        >
          Random route
        </button>
        <button
          type="button"
          data-testid="route-wander"
          onClick={wanderOffRoute}
          disabled={!canWalk}
          className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer enabled:hover:border-[var(--rule-strong)] enabled:hover:bg-[var(--surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Wander off route
        </button>
        <button
          type="button"
          data-testid="route-play-pause"
          onClick={toggleRunning}
          className="min-h-[44px] border border-[var(--rule-strong)] bg-[var(--ink)] px-3 py-2 text-xs font-bold text-[var(--ink-inverse)] cursor-pointer hover:opacity-90"
        >
          {running ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          data-testid="route-reset"
          onClick={resetRoute}
          className="min-h-[44px] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]"
        >
          Reset to demo loop
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="font-mono-readout text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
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
              className={`min-h-[44px] min-w-[44px] border px-3 py-2 text-xs cursor-pointer ${
                active
                  ? 'border-[var(--signal)] bg-[var(--signal-fill)] font-bold text-[var(--signal-text)]'
                  : 'border-[var(--rule)] bg-[var(--surface)] font-medium text-[var(--ink)] hover:border-[var(--rule-strong)] hover:bg-[var(--surface-raised)]'
              }`}
            >
              {value}×
            </button>
          );
        })}
      </div>
    </section>
  );
}
