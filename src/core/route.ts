import { classifyTurn } from './cues';
import type { CueId, Point } from './types';

export interface RunnerOptions {
  /** Walker speed in units per second of walker time. */
  speed?: number;
  /** A waypoint cue fires once the walker is this close, measured along the path. */
  lookaheadUnits?: number;
  offRouteThreshold?: number;
  returnThreshold?: number;
  /** How far a nudge pushes the walker off the path. */
  wanderOffset?: number;
  /** How fast the walker drifts back, in units per second. */
  returnSpeed?: number;
  /** Minimum walker time between `continue` cues; keeps it sparing. */
  continueCooldownMs?: number;
  /** Path distances at which the walker wanders off by itself (for the demo loop). */
  wanderAt?: readonly number[];
}

export interface StepResult {
  position: Point;
  cues: CueId[];
  done: boolean;
}

export interface RouteRunner {
  step(dtMs: number): StepResult;
  nudgeOffRoute(): void;
  reset(): void;
}

const DEFAULTS = {
  speed: 45,
  lookaheadUnits: 40,
  offRouteThreshold: 28,
  returnThreshold: 12,
  wanderOffset: 45,
  returnSpeed: 30,
  continueCooldownMs: 8000,
} as const;

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/** Shortest distance from a point to a polyline. */
export function distanceToPath(p: Point, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (a && b) best = Math.min(best, distanceToSegment(p, a, b));
  }
  return best;
}

export function createRouteRunner(route: readonly Point[], opts: RunnerOptions = {}): RouteRunner {
  const o = { ...DEFAULTS, ...opts };
  const wanderAt = [...(opts.wanderAt ?? [])].sort((a, b) => a - b);

  // Drop repeated points so every segment has a direction.
  const pts: Point[] = [];
  for (const p of route) {
    const last = pts[pts.length - 1];
    if (!last || dist(last, p) > 0) pts.push({ x: p.x, y: p.y });
  }
  if (pts.length < 2) throw new Error('A route needs at least two distinct points.');

  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push((cum[i - 1] as number) + dist(pts[i - 1] as Point, pts[i] as Point));
  }
  const total = cum[cum.length - 1] as number;

  // Intermediate waypoints only; start and arrive are handled separately.
  const waypointCue = new Map<number, CueId>();
  for (let i = 1; i < pts.length - 1; i++) {
    waypointCue.set(i, classifyTurn(pts[i - 1] as Point, pts[i] as Point, pts[i + 1] as Point));
  }

  let s = fresh();

  function fresh() {
    return {
      started: false,
      done: false,
      along: 0,
      timeMs: 0,
      fired: new Set<number>(),
      offset: { x: 0, y: 0 },
      armed: true,
      lastContinueMs: -Infinity,
      wanderIdx: 0,
    };
  }

  function segmentIndex(along: number): number {
    for (let i = 1; i < cum.length; i++) if (along <= (cum[i] as number)) return i - 1;
    return cum.length - 2;
  }

  function pointAt(along: number): Point {
    const i = segmentIndex(along);
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    const len = (cum[i + 1] as number) - (cum[i] as number);
    const t = len === 0 ? 0 : (along - (cum[i] as number)) / len;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function nudgeOffRoute() {
    const i = segmentIndex(s.along);
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    const len = dist(a, b);
    // Push to the walker's left: perpendicular to the current segment.
    s.offset = {
      x: ((b.y - a.y) / len) * o.wanderOffset,
      y: (-(b.x - a.x) / len) * o.wanderOffset,
    };
  }

  function position(): Point {
    const p = pointAt(s.along);
    return { x: p.x + s.offset.x, y: p.y + s.offset.y };
  }

  function step(dtMs: number): StepResult {
    if (s.done) return { position: position(), cues: [], done: true };
    const cues: CueId[] = [];
    if (!s.started) {
      s.started = true;
      cues.push('start');
    }

    s.timeMs += dtMs;
    s.along = Math.min(total, s.along + (o.speed * dtMs) / 1000);

    const mag = Math.hypot(s.offset.x, s.offset.y);
    if (mag > 0) {
      const next = Math.max(0, mag - (o.returnSpeed * dtMs) / 1000);
      s.offset = { x: (s.offset.x / mag) * next, y: (s.offset.y / mag) * next };
    }

    while (s.wanderIdx < wanderAt.length && s.along >= (wanderAt[s.wanderIdx] as number)) {
      nudgeOffRoute();
      s.wanderIdx++;
    }

    for (const [i, cue] of waypointCue) {
      if (s.fired.has(i) || (cum[i] as number) - s.along > o.lookaheadUnits) continue;
      s.fired.add(i);
      if (cue === 'continue') {
        if (s.timeMs - s.lastContinueMs < o.continueCooldownMs) continue;
        s.lastContinueMs = s.timeMs;
      }
      cues.push(cue);
    }

    const away = distanceToPath(position(), pts);
    if (s.armed && away > o.offRouteThreshold) {
      s.armed = false;
      cues.push('off-route');
    } else if (!s.armed && away <= o.returnThreshold) {
      // Close enough: snap back onto the path and listen for the next departure.
      s.armed = true;
      s.offset = { x: 0, y: 0 };
    }

    if (s.along >= total) {
      s.done = true;
      cues.push('arrive');
    }

    return { position: position(), cues, done: s.done };
  }

  return {
    step,
    nudgeOffRoute,
    reset: () => {
      s = fresh();
    },
  };
}
