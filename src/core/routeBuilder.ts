import type { Point } from './types';

/**
 * Phase 5 route builder model. Pure, seedable, and framework-free so tests can
 * ask for the same random route twice.
 *
 * A route is just an ordered list of points: the runner fires `start` on the
 * first frame and `arrive` at the final point (brief 3.5 / 6).
 */
export const ROUTE = {
  minPoints: 2,
  maxPoints: 12,
  width: 360,
  height: 480,
  margin: 24,
  minSegment: 40,
} as const;

export function clampStagePoint(point: Point): Point {
  return {
    x: Math.min(ROUTE.width - ROUTE.margin, Math.max(ROUTE.margin, point.x)),
    y: Math.min(ROUTE.height - ROUTE.margin, Math.max(ROUTE.margin, point.y)),
  };
}

/** Small deterministic PRNG (mulberry32) so `randomRoute(seed)` is repeatable. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic random route: 5 to 8 waypoints inside the stage margins.
 * Consecutive points are kept apart so every segment has a usable heading;
 * the retry loop is bounded, with a fixed fallback nudge for pathological seeds.
 */
export function randomRoute(seed: number = Date.now()): Point[] {
  const random = mulberry32(seed);
  const count = 5 + Math.floor(random() * 4);
  const points: Point[] = [];

  for (let i = 0; i < count; i++) {
    let point = clampStagePoint({
      x: ROUTE.margin + random() * (ROUTE.width - ROUTE.margin * 2),
      y: ROUTE.margin + random() * (ROUTE.height - ROUTE.margin * 2),
    });
    const previous = points[points.length - 1];
    if (previous) {
      let attempts = 0;
      while (Math.hypot(point.x - previous.x, point.y - previous.y) < ROUTE.minSegment) {
        if (attempts++ > 12) {
          point = clampStagePoint({
            x: previous.x + (i % 2 === 0 ? ROUTE.minSegment : -ROUTE.minSegment),
            y: previous.y + (i % 3 === 0 ? ROUTE.minSegment : -ROUTE.minSegment),
          });
          break;
        }
        point = clampStagePoint({
          x: ROUTE.margin + random() * (ROUTE.width - ROUTE.margin * 2),
          y: ROUTE.margin + random() * (ROUTE.height - ROUTE.margin * 2),
        });
      }
    }
    points.push(point);
  }

  return points;
}
