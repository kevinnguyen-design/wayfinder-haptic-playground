import { describe, expect, it } from 'vitest';
import { classifyTurn } from './cues';
import { createRouteRunner, distanceToPath } from './route';
import { clampStagePoint, mulberry32, randomRoute, ROUTE } from './routeBuilder';
import type { CueId, Point } from './types';

const FRAME = 1000 / 60;

function run(runner: ReturnType<typeof createRouteRunner>, maxMs = 120_000): CueId[] {
  const cues: CueId[] = [];
  for (let t = 0; t < maxMs; t += FRAME) {
    const step = runner.step(FRAME);
    cues.push(...step.cues);
    if (step.done) break;
  }
  return cues;
}

describe('random route generation', () => {
  it('is deterministic for a fixed seed', () => {
    expect(randomRoute(1234)).toEqual(randomRoute(1234));
    expect(randomRoute(1234)).not.toEqual(randomRoute(4321));
  });

  it('always yields between 2 and 12 waypoints across many seeds', () => {
    for (let seed = 0; seed < 500; seed++) {
      const points = randomRoute(seed);
      expect(points.length).toBeGreaterThanOrEqual(ROUTE.minPoints);
      expect(points.length).toBeLessThanOrEqual(ROUTE.maxPoints);
    }
  });

  it('keeps every point inside the stage margins', () => {
    for (let seed = 0; seed < 100; seed++) {
      for (const point of randomRoute(seed)) {
        expect(point.x).toBeGreaterThanOrEqual(ROUTE.margin);
        expect(point.x).toBeLessThanOrEqual(ROUTE.width - ROUTE.margin);
        expect(point.y).toBeGreaterThanOrEqual(ROUTE.margin);
        expect(point.y).toBeLessThanOrEqual(ROUTE.height - ROUTE.margin);
      }
    }
  });

  it('keeps consecutive points far enough apart for a heading', () => {
    for (let seed = 0; seed < 100; seed++) {
      const points = randomRoute(seed);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1] as Point;
        const b = points[i] as Point;
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(ROUTE.minSegment);
      }
    }
  });

  it('bookends every generated route with start and arrive', () => {
    for (let seed = 0; seed < 25; seed++) {
      const cues = run(createRouteRunner(randomRoute(seed), { speed: 400 }));
      expect(cues[0]).toBe('start');
      expect(cues[cues.length - 1]).toBe('arrive');
      expect(cues.filter((c) => c === 'start')).toHaveLength(1);
      expect(cues.filter((c) => c === 'arrive')).toHaveLength(1);
    }
  });

  it('clamps placed points into the stage', () => {
    expect(clampStagePoint({ x: -20, y: 999 })).toEqual({
      x: ROUTE.margin,
      y: ROUTE.height - ROUTE.margin,
    });
  });

  it('produces a repeatable PRNG stream', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('classification on hand-built geometry', () => {
  const PREV: Point = { x: 0, y: 100 };
  const AT: Point = { x: 0, y: 0 };
  const bend = (deg: number, side: 1 | -1 = 1): Point => {
    const r = ((deg * Math.PI) / 180) * side;
    return { x: Math.sin(r) * 100, y: -Math.cos(r) * 100 };
  };

  it.each([
    [0, 'continue'],
    [19.9, 'continue'],
    [20, 'slight-right'],
    [49.9, 'slight-right'],
    [50, 'turn-right'],
    [134.9, 'turn-right'],
    [135, 'u-turn'],
    [180, 'u-turn'],
    [-19.9, 'continue'],
    [-20, 'slight-left'],
    [-49.9, 'slight-left'],
    [-50, 'turn-left'],
    [-134.9, 'turn-left'],
    [-135, 'u-turn'],
  ] as const)('%f degrees maps to %s', (deg, cue) => {
    expect(classifyTurn(PREV, AT, bend(deg))).toBe(cue);
  });

  it('runs start, one interior turn, then arrive on a custom route', () => {
    const route: Point[] = [
      { x: 80, y: 400 },
      { x: 80, y: 120 },
      { x: 280, y: 120 },
    ];
    expect(run(createRouteRunner(route, { speed: 200 }))).toEqual([
      'start',
      'turn-right',
      'arrive',
    ]);
  });
});

describe('off-route on a custom route', () => {
  const route: Point[] = [
    { x: 40, y: 400 },
    { x: 40, y: 40 },
  ];

  it('nudge triggers off-route away from the path', () => {
    const runner = createRouteRunner(route, { speed: 10 });
    runner.step(FRAME);
    runner.nudgeOffRoute();
    const step = runner.step(FRAME);
    expect(step.cues).toContain('off-route');
    expect(distanceToPath(step.position, route)).toBeGreaterThan(28);
  });

  it('keeps the demo and custom routes independent', () => {
    const custom = randomRoute(99);
    expect(custom).not.toEqual(route);
    expect(run(createRouteRunner(custom, { speed: 400 })).at(-1)).toBe('arrive');
  });
});
