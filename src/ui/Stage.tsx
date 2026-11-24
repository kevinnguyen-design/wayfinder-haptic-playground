import { DEFAULT_ROUTE } from '../core/data/routes';
import type { Point } from '../core/types';

export interface StageProps {
  walker: Point;
  headingDeg: number;
  cueCount: number;
  hasActivePulse: boolean;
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

const POLYLINE_POINTS = DEFAULT_ROUTE.points.map((p) => `${p.x},${p.y}`).join(' ');
const START_PT = DEFAULT_ROUTE.points[0] ?? { x: 180, y: 440 };
const END_PT = DEFAULT_ROUTE.points[DEFAULT_ROUTE.points.length - 1] ?? { x: 300, y: 80 };

function padCoord(n: number): string {
  return String(Math.max(0, Math.round(n))).padStart(4, '0');
}

export function Stage({ walker, headingDeg, cueCount, hasActivePulse }: StageProps) {
  return (
    <div data-testid="stage" className="border border-[var(--rule)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--rule)] px-3 py-2 text-xs text-[var(--ink-muted)] font-mono-readout">
        <span>STAGE // 360×480</span>
        <span>
          X {padCoord(walker.x)} · Y {padCoord(walker.y)}
        </span>
      </div>
      <div className="p-2 sm:p-3">
        <svg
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

          <polyline
            points={POLYLINE_POINTS}
            fill="none"
            stroke="var(--ink-muted)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />

          {DEFAULT_ROUTE.points.slice(1, -1).map((pt, idx) => (
            <circle
              key={`wp-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={3.5}
              fill="var(--surface)"
              stroke="var(--ink-muted)"
              strokeWidth="1.5"
            />
          ))}

          <g transform={`translate(${START_PT.x}, ${START_PT.y})`}>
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

          <g transform={`translate(${END_PT.x}, ${END_PT.y})`}>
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
        </svg>
      </div>
    </div>
  );
}
