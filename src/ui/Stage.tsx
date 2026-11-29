import { DEFAULT_ROUTE } from '../core/data/routes';
import { ROUTE } from '../core/routeBuilder';
import type { Point } from '../core/types';
import { usePlaygroundStore } from '../state/store';
import { useRef, type MouseEvent } from 'react';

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
 */
function WalkerReadout() {
  const walker = usePlaygroundStore((s) => s.walker);
  return (
    <>
      X {padCoord(walker.x)} · Y {padCoord(walker.y)}
    </>
  );
}

function WalkerMarker({
  cueCount,
  hasActivePulse,
}: {
  cueCount: number;
  hasActivePulse: boolean;
}) {
  const walker = usePlaygroundStore((s) => s.walker);
  const headingDeg = usePlaygroundStore((s) => s.headingDeg);

  return (
    <g transform={`translate(${walker.x.toFixed(1)}, ${walker.y.toFixed(1)})`}>
      {hasActivePulse && (
        <circle
          key={`stage-pulse-${cueCount}`}
          r={14}
          fill="none"
          stroke="var(--signal)"
          strokeWidth="2"
          className="haptic-pulse-ring"
          data-active="true"
        />
      )}
      <g transform={`rotate(${headingDeg.toFixed(1)})`}>
        <polygon points="0,-13 5,-5 -5,-5" fill="var(--signal)" />
      </g>
      <circle r={7.5} fill="var(--signal)" stroke="var(--surface)" strokeWidth="2" />
    </g>
  );
}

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

            <WalkerMarker cueCount={cueCount} hasActivePulse={hasActivePulse} />
          </svg>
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
            className="absolute inset-0 h-full w-full cursor-crosshair border-0 bg-transparent p-0"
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
