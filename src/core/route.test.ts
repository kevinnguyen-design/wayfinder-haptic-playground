import { describe, expect, it } from 'vitest';
import { createRouteRunner, distanceToPath } from './route';
import type { CueId, Point } from './types';

const FRAME = 1000 / 60;

/** Run until done (or maxMs) and return every cue with its walker time. */
function run(
  runner: ReturnType<typeof createRouteRunner>,
  maxMs = 120_000,
  dt = FRAME,
): { cue: CueId; t: number; at: Point }[] {
  const out: { cue: CueId; t: number; at: Point }[] = [];
  for (let t = dt; t <= maxMs; t += dt) {
    const r = runner.step(dt);
    for (const cue of r.cues) out.push({ cue, t, at: r.position });
    if (r.done) break;
  }
  return out;
}

const STRAIGHT: Point[] = [
  { x: 0, y: 200 },
  { x: 0, y: 0 },
];
const RIGHT_TURN: Point[] = [
  { x: 0, y: 200 },
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];

describe('createRouteRunner basics', () => {
  it('rejects routes with fewer than two distinct points', () => {
    expect(() => createRouteRunner([{ x: 1, y: 1 }])).toThrow();
    expect(() =>
      createRouteRunner([
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ]),
    ).toThrow();
  });

  it('fires start on the first frame only', () => {
    const r = createRouteRunner(STRAIGHT);
    expect(r.step(FRAME).cues).toEqual(['start']);
    expect(r.step(FRAME).cues).toEqual([]);
  });

  it('fires arrive at the final waypoint, then reports done with no more cues', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 100 });
    const cues = run(r);
    expect(cues.map((c) => c.cue)).toEqual(['start', 'arrive']);
    expect(cues[1]?.at).toEqual({ x: 0, y: 0 });
    const after = r.step(FRAME);
    expect(after).toMatchObject({ done: true, cues: [] });
  });

  it('moves at the configured speed in walker time', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 50 });
    const p = r.step(1000).position;
    expect(p.y).toBeCloseTo(150);
  });

  it('starts over on reset', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 1000 });
    run(r);
    r.reset();
    expect(r.step(FRAME).cues).toEqual(['start']);
  });
});

describe('waypoint cues', () => {
  it('fires a turn once per waypoint', () => {
    const cues = run(createRouteRunner(RIGHT_TURN, { speed: 60 }));
    expect(cues.filter((c) => c.cue === 'turn-right')).toHaveLength(1);
  });

  it('fires when the walker comes within lookahead of the waypoint, not before', () => {
    const cues = run(
      createRouteRunner(RIGHT_TURN, { speed: 100, lookaheadUnits: 40 }),
      10_000,
      100,
    );
    const turn = cues.find((c) => c.cue === 'turn-right');
    // Waypoint at y=0, walker heading up from y=200, 10 units per step.
    expect(turn?.at.y).toBeCloseTo(40);
  });

  it('fires every waypoint even when two fall inside one step', () => {
    const zig: Point[] = [
      { x: 0, y: 300 },
      { x: 0, y: 100 },
      { x: 10, y: 100 },
      { x: 10, y: 0 },
    ];
    const cues = run(createRouteRunner(zig, { speed: 1000 }), 10_000, 200);
    expect(cues.map((c) => c.cue)).toEqual(['start', 'turn-right', 'turn-left', 'arrive']);
  });

  it('emits continue at most once every 8 seconds of walker time', () => {
    // 20 gentle 10-degree bends, one per second at speed 50.
    const pts: Point[] = [{ x: 0, y: 0 }];
    let heading = 0;
    for (let i = 0; i < 21; i++) {
      const last = pts[pts.length - 1] as Point;
      heading += i % 2 === 0 ? 10 : -10;
      const r = (heading * Math.PI) / 180;
      pts.push({ x: last.x + Math.sin(r) * 50, y: last.y - Math.cos(r) * 50 });
    }
    const times = run(createRouteRunner(pts, { speed: 50 }))
      .filter((c) => c.cue === 'continue')
      .map((c) => c.t);
    expect(times.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < times.length; i++) {
      expect((times[i] as number) - (times[i - 1] as number)).toBeGreaterThanOrEqual(8000);
    }
  });
});

describe('off-route', () => {
  it('fires off-route after a nudge past the threshold', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 10 });
    r.step(FRAME);
    r.nudgeOffRoute();
    const s = r.step(FRAME);
    expect(s.cues).toContain('off-route');
    expect(distanceToPath(s.position, STRAIGHT)).toBeGreaterThan(28);
  });

  it('does not fire again while still away, even if nudged again', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 1, returnSpeed: 0 });
    r.step(FRAME);
    r.nudgeOffRoute();
    const cues = run(r, 3000).map((c) => c.cue);
    r.nudgeOffRoute();
    cues.push(...r.step(FRAME).cues);
    expect(cues.filter((c) => c === 'off-route')).toHaveLength(1);
  });

  it('re-arms once the walker is back within the return threshold', () => {
    const r = createRouteRunner(STRAIGHT, { speed: 1 });
    r.step(FRAME);
    r.nudgeOffRoute();
    expect(r.step(FRAME).cues).toContain('off-route');
    // Drift back toward the path, then snap.
    let back = false;
    for (let i = 0; i < 600 && !back; i++) {
      back = distanceToPath(r.step(FRAME).position, STRAIGHT) === 0;
    }
    expect(back).toBe(true);
    r.nudgeOffRoute();
    expect(r.step(FRAME).cues).toContain('off-route');
  });

  it('does not re-arm between the two thresholds', () => {
    // Offset 20: inside off-route threshold 28 but outside return threshold 12.
    const r = createRouteRunner(STRAIGHT, { speed: 1, returnSpeed: 0, wanderOffset: 40 });
    r.step(FRAME);
    r.nudgeOffRoute();
    expect(r.step(FRAME).cues).toContain('off-route');
    const r2 = createRouteRunner(STRAIGHT, { speed: 1, returnSpeed: 0, wanderOffset: 20 });
    r2.step(FRAME);
    r2.nudgeOffRoute();
    expect(r2.step(FRAME).cues).not.toContain('off-route');
  });

  it('wanders automatically at the configured distances', () => {
    const cues = run(createRouteRunner(STRAIGHT, { speed: 100, wanderAt: [50] }));
    const off = cues.find((c) => c.cue === 'off-route');
    expect(off?.t).toBeCloseTo(500, -2);
  });
});

describe('distanceToPath', () => {
  it('measures perpendicular distance to the nearest segment', () => {
    expect(distanceToPath({ x: 30, y: 100 }, STRAIGHT)).toBeCloseTo(30);
    expect(distanceToPath({ x: 0, y: 250 }, STRAIGHT)).toBeCloseTo(50);
  });
});
