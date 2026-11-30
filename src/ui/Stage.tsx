import { DEFAULT_ROUTE } from '../core/data/routes';
import { ROUTE } from '../core/routeBuilder';
import type { Point } from '../core/types';
import { usePlaygroundStore } from '../state/store';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

export interface StageProps {
  cueCount: number;
  hasActivePulse: boolean;
  routePoints: readonly Point[];
  waypointCount: number;
  routeMode: 'demo' | 'custom';
  onPlaceWaypoint: (point: Point) => void;
}

const { width: W, height: H } = DEFAULT_ROUTE.viewBox;
const MINOR_STEP = 30;
const MAJOR_STEP = 90;
/** Coordinate readout refresh rate; the marker itself moves every frame. */
const READOUT_HZ = 5;

const MINOR_X = Array.from(
  { length: Math.floor(W / MINOR_STEP) - 1 },
  (_, i) => (i + 1) * MINOR_STEP,
);
const MINOR_Y = Array.from(
  { length: Math.floor(H / MINOR_STEP) - 1 },
  (_, i) => (i + 1) * MINOR_STEP,
);

function padCoord(n: number): string {
  return String(Math.max(0, Math.round(n))).padStart(4, '0');
}

/**
 * The walker updates every animation frame. Keeping the subscription inside
 * these two small components means the stage chrome, route, body diagram and
 * controls do not re-render with it.
 *
 * The readout is sampled on a timer so a coordinate change does not force a
 * text layout every frame, and flushed immediately on a cue, a pause or a route
 * change so it never shows a position the walker has already left.
 */
function WalkerReadout() {
  const [walker, setWalker] = useState(() => usePlaygroundStore.getState().walker);
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;

    const sync = () => {
      const next = usePlaygroundStore.getState().walker;
      setWalker((prev) =>
        Math.round(prev.x) === Math.round(next.x) && Math.round(prev.y) === Math.round(next.y)
          ? prev
          : next,
      );
    };

    const start = () => {
      if (id !== null || document.hidden) return;
      id = setInterval(sync, 1000 / READOUT_HZ);
    };

    const stop = () => {
      if (id === null) return;
      clearInterval(id);
      id = null;
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        sync();
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    const unsubscribe = usePlaygroundStore.subscribe((state, prev) => {
      if (
        state.cueCount !== prev.cueCount ||
        state.running !== prev.running ||
        state.routePoints !== prev.routePoints
      ) {
        sync();
      }
    });
    return () => {
      stop();
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return (
    <>
      X {padCoord(walker.x)} · Y {padCoord(walker.y)}
    </>
  );
}

/**
 * The walker lives in an HTML overlay, not inside the SVG, and is moved with a
 * compositor transform written straight to the DOM. Moving an SVG node every
 * frame forces the whole grid to re-lay-out and repaint; translating a promoted
 * layer does neither, so the animation costs almost nothing on the main thread.
 */
function WalkerMarker({
  cueCount,
  hasActivePulse,
  scale,
}: {
  cueCount: number;
  hasActivePulse: boolean;
  scale: number;
}) {
  const moverRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mover = moverRef.current;
    const heading = headingRef.current;
    if (!mover || !heading) return;
    const write = (walker: Point, headingDeg: number) => {
      mover.style.transform = `translate3d(${(walker.x * scale).toFixed(2)}px, ${(
        walker.y * scale
      ).toFixed(2)}px, 0)`;
      heading.style.transform = `rotate(${headingDeg.toFixed(1)}deg)`;
    };
    const current = usePlaygroundStore.getState();
    write(current.walker, current.headingDeg);
    return usePlaygroundStore.subscribe((state, prev) => {
      if (state.walker === prev.walker && state.headingDeg === prev.headingDeg) return;
      write(state.walker, state.headingDeg);
    });
  }, [scale]);

  const dot = 15 * scale;
  const ring = 28 * scale;
  const arrowW = 10 * scale;
  const arrowH = 8 * scale;
  const stroke = Math.max(1, 2 * scale);

  return (
    <div ref={moverRef} className="absolute inset-0 will-change-transform">
      {hasActivePulse && (
        <span
          key={`stage-pulse-${cueCount}`}
          data-active="true"
          className="haptic-pulse-ring absolute rounded-full"
          style={{
            left: -ring / 2,
            top: -ring / 2,
            width: ring,
            height: ring,
            border: `${stroke}px solid var(--signal)`,
          }}
        />
      )}
      <div
        ref={headingRef}
        className="absolute left-0 top-0 h-0 w-0 will-change-transform"
        style={{ transformOrigin: '0 0' }}
      >
        <span
          aria-hidden="true"
          className="absolute"
          style={{
            left: -arrowW / 2,
            top: -13 * scale,
            width: 0,
            height: 0,
            borderLeft: `${arrowW / 2}px solid transparent`,
            borderRight: `${arrowW / 2}px solid transparent`,
            borderBottom: `${arrowH}px solid var(--signal)`,
          }}
        />
      </div>
      <span
        className="absolute rounded-full"
        style={{
          left: -dot / 2,
          top: -dot / 2,
          width: dot,
          height: dot,
          background: 'var(--signal)',
          border: `${stroke}px solid var(--surface)`,
        }}
      />
    </div>
  );
}

interface StageBox {
  scale: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

const UNMEASURED: StageBox = { scale: 0, left: 0, top: 0, width: 0, height: 0 };

export function Stage({
  cueCount,
  hasActivePulse,
  routePoints,
  waypointCount,
  routeMode,
  onPlaceWaypoint,
}: StageProps) {
  const polyline = routePoints.map((p) => `${p.x},${p.y}`).join(' ');
  const start = routePoints[0];
  const end = routePoints.length >= 2 ? routePoints[routePoints.length - 1] : undefined;
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<StageBox>(UNMEASURED);

  // The SVG is letterboxed by `max-height`, so the drawn area is not always the
  // element box. Measure it once per resize and place the overlay on it.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const scale = Math.min(rect.width / W, rect.height / H);
      const next: StageBox = {
        scale,
        left: (rect.width - W * scale) / 2,
        top: (rect.height - H * scale) / 2,
        width: W * scale,
        height: H * scale,
      };
      setBox((prev) =>
        prev.scale === next.scale &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const place = (event: MouseEvent<HTMLButtonElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;
    onPlaceWaypoint({ x, y });
  };

  const placeFromKeyboard = () => {
    // Keyboard equivalent: drop a waypoint in the middle of the stage.
    onPlaceWaypoint({ x: W / 2, y: H / 2 });
  };

  return (
    <div
      data-testid="stage"
      data-waypoints={waypointCount}
      data-route-mode={routeMode}
      className="border border-[var(--rule)] bg-[var(--surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--rule)] px-3 py-2 text-xs text-[var(--ink-muted)] font-mono-readout">
        <span>STAGE // 360×480</span>
        <span>
          <WalkerReadout />
        </span>
      </div>
      <div className="p-2 sm:p-3">
        <div className="relative mx-auto w-full">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="Route simulation stage showing a pedestrian dot moving along a grid path"
            className="mx-auto block h-auto w-full max-h-[360px] sm:max-h-[420px]"
          >
            <g stroke="var(--grid-line)" strokeWidth="1">
              {MINOR_X.map((x) => (
                <line
                  key={`vx-${x}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={H}
                  strokeDasharray={x % MAJOR_STEP === 0 ? undefined : '2 4'}
                />
              ))}
              {MINOR_Y.map((y) => (
                <line
                  key={`hy-${y}`}
                  x1={0}
                  y1={y}
                  x2={W}
                  y2={y}
                  strokeDasharray={y % MAJOR_STEP === 0 ? undefined : '2 4'}
                />
              ))}
            </g>

            {routePoints.length >= 2 && (
              <polyline
                points={polyline}
                fill="none"
                stroke="var(--ink-muted)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray="6 6"
              />
            )}

            {routePoints.map((pt, idx) => {
              if (idx === 0 || idx === routePoints.length - 1) return null;
              return (
                <circle
                  key={`wp-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={3.5}
                  fill="var(--surface)"
                  stroke="var(--ink-muted)"
                  strokeWidth="1.5"
                />
              );
            })}

            {start && (
              <g transform={`translate(${start.x}, ${start.y})`}>
                <rect
                  x={-22}
                  y={10}
                  width={44}
                  height={16}
                  fill="var(--surface)"
                  stroke="var(--rule)"
                  strokeWidth="1"
                />
                <text
                  x={0}
                  y={21}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--ink-muted)"
                  className="font-mono-readout"
                >
                  START
                </text>
                <circle r={5} fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
              </g>
            )}

            {end && (
              <g transform={`translate(${end.x}, ${end.y})`}>
                <rect
                  x={-26}
                  y={-28}
                  width={52}
                  height={16}
                  fill="var(--surface)"
                  stroke="var(--rule)"
                  strokeWidth="1"
                />
                <text
                  x={0}
                  y={-17}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--ink-muted)"
                  className="font-mono-readout"
                >
                  ARRIVE
                </text>
                <rect
                  x={-5}
                  y={-5}
                  width={10}
                  height={10}
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
          {box.scale > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute overflow-hidden"
              style={{
                left: box.left,
                top: box.top,
                width: box.width,
                height: box.height,
              }}
            >
              <WalkerMarker
                cueCount={cueCount}
                hasActivePulse={hasActivePulse}
                scale={box.scale}
              />
            </div>
          )}
          <button
            type="button"
            onClick={place}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                placeFromKeyboard();
              }
            }}
            aria-label={`Route stage. Click or press Enter to place a waypoint. ${waypointCount} of ${ROUTE.maxPoints} placed; at least 2 needed.`}
            className="absolute inset-0 h-full w-full touch-manipulation cursor-crosshair border-0 bg-transparent p-0"
          />
        </div>
        {routeMode === 'custom' && routePoints.length < 2 && (
          <p
            data-testid="stage-hint"
            className="mt-2 text-center text-xs text-[var(--ink-muted)]"
          >
            Place at least 2 waypoints to walk your route.
          </p>
        )}
      </div>
    </div>
  );
}
